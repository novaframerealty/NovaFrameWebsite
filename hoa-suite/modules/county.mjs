// County appraisal records sync (Collin CAD and Dallas CAD).
// For each address on the Properties tab it finds the county accounts, links them to units on the Owners tab,
// writes the latest county record per unit to CountyRecords, and lists owner changes on OwnerChanges for
// staff to review. It never changes the Owners or Contacts tabs by itself.
import { createCountySources, COUNTIES } from "../lib/county/index.mjs";
import { sameOwner, isWithheld } from "../lib/county/names.mjs";
import { newId, nowIso, normUnit, clean, fail } from "../lib/util.mjs";

const WITHHELD = "(withheld by the county)";
const LAST_RUN = "county:lastRun";
const RUNS = "county:runs";

export function createCounty(tables, { settings, outbox, env = process.env, fetch, clock, sources: given, dallasArchive } = {}) {
  const cfg = settings.county || {};
  async function getStore(k) { const r = await tables.get("Store", k); try { return r && r.value ? JSON.parse(r.value) : null; } catch { return null; } }
  const putStore = (k, v) => tables.upsert("Store", { key: k, value: JSON.stringify(v) });

  async function sync({ counties = COUNTIES, dryRun = false, by = "staff" } = {}) {
    const started = nowIso(clock);
    const runs = Number((await getStore(RUNS)) || 0) + 1;
    const sources = given || createCountySources(settings, env, { fetch, listOwners: () => tables.list("Owners"), demoRound: () => runs, dallasArchive });
    const [props, owners, links, records, changes] = await Promise.all([
      tables.list("Properties"), tables.list("Owners"), tables.list("CountyLinks"), tables.list("CountyRecords"), tables.list("OwnerChanges"),
    ]);
    const ownerOf = new Map(owners.map((o) => [normUnit(o.unit), o]));
    const linkOf = new Map(links.map((l) => [normUnit(l.unit), l]));
    const recordOf = new Map(records.map((r) => [normUnit(r.unit), r]));
    const report = { at: started, by, dryRun, counties: {}, newChanges: [], unlinkedUnits: [] };
    const linkWrites = [], recordWrites = [], changeWrites = [];

    for (const county of counties) {
      const src = sources[county];
      const mine = props.filter((p) => p.county === county && !p.paused);
      const r = (report.counties[county] = { source: src ? src.label : "", properties: mine.length, accounts: 0, linked: 0, records: 0, changes: 0, unmatchedAccounts: [], error: "" });
      if (!src || (!mine.length && !links.some((l) => l.county === county))) continue;
      try {
        const manual = links.filter((l) => l.county === county && l.match === "manual").map((l) => l.account_id);
        if (src.prepare) await src.prepare(mine, manual);
        // 1. Link units to county accounts from each address. Manual links are never changed.
        for (const p of mine) {
          const found = await src.discover(p);
          r.accounts += found.length;
          for (const d of found) {
            const unit = normUnit((p.unit_prefix || "") + d.unit);
            const owner = d.unit ? ownerOf.get(unit) : null;
            if (!owner) { r.unmatchedAccounts.push({ property: p.id, account_id: d.account_id, county_unit: d.unit }); continue; }
            const cur = linkOf.get(unit);
            if (cur && cur.match === "manual") continue;
            if (cur && cur.account_id === d.account_id && cur.county === county) continue;
            const l = { unit: owner.unit, property_id: p.id, county, account_id: d.account_id, match: "auto", situs: d.situs, linked_at: started };
            linkOf.set(unit, l); linkWrites.push(l);
          }
        }
        // 2. Read the county record for every linked unit in this county.
        const mineLinks = [...linkOf.values()].filter((l) => l.county === county && l.account_id);
        r.linked = mineLinks.length;
        const unitsOf = new Map();
        for (const l of mineLinks) unitsOf.set(l.account_id, [...(unitsOf.get(l.account_id) || []), l.unit]);
        const fetched = await src.fetch([...unitsOf.keys()]);
        r.records = fetched.length;
        // 3. Compare with last time and with the roster.
        for (const rec of fetched) {
          for (const unit of unitsOf.get(rec.account_id) || []) {
            const nu = normUnit(unit);
            const prev = recordOf.get(nu);
            const roster = (ownerOf.get(nu) || {}).owner_name || "";
            const withheld = isWithheld(rec.owner_name);
            const row = { unit, ...rec, owner_name: withheld ? WITHHELD : rec.owner_name, roster_match: !withheld && sameOwner(roster, rec.owner_name) };
            delete row.county_unit;
            const before = prev ? { ...prev } : null;
            const differs = !before || Object.keys(row).some((k) => k !== "changed_at" && String(before[k] ?? "") !== String(row[k] ?? ""));
            if (differs) recordWrites.push({ ...row, changed_at: started });
            if (withheld) continue;
            const known = changes.concat(changeWrites).some((c) => normUnit(c.unit) === nu && sameOwner(c.county_owner, rec.owner_name));
            let kind = "";
            if (prev && !isWithheld(prev.owner_name) && prev.owner_name !== WITHHELD && !sameOwner(prev.owner_name, rec.owner_name)) kind = "county_owner_changed";
            else if (roster && !row.roster_match && !known) kind = "roster_differs";
            if (!kind || (kind === "county_owner_changed" && known)) continue;
            const ch = {
              id: newId("own"), detected_at: started, unit, county, account_id: rec.account_id, kind, roster_owner: roster,
              previous_county_owner: prev && prev.owner_name !== WITHHELD ? prev.owner_name : "", county_owner: rec.owner_name, county_mailing: rec.owner_mailing,
              deed_date: rec.deed_date, status: "new", reviewed_at: "", reviewed_by: "", roster_updated: false, notes: "",
            };
            changeWrites.push(ch); r.changes++;
            report.newChanges.push({ unit, county, kind, deed_date: rec.deed_date });
          }
        }
      } catch (e) {
        r.error = String(e.message || e).slice(0, 400);
      } finally {
        if (src.close) { try { await src.close(); } catch {} }
      }
    }
    const linkedUnits = new Set([...linkOf.values()].map((l) => normUnit(l.unit)));
    if (props.some((p) => !p.paused)) report.unlinkedUnits = owners.filter((o) => !linkedUnits.has(normUnit(o.unit))).map((o) => o.unit);
    report.finished = nowIso(clock);
    if (dryRun) return { ...report, preview: { links: linkWrites, records: recordWrites, changes: changeWrites } };

    report.writes = {
      links: (await tables.upsertMany("CountyLinks", linkWrites)),
      records: (await tables.upsertMany("CountyRecords", recordWrites)),
      changes: changeWrites.length ? (await tables.insertMany("OwnerChanges", changeWrites)) : 0,
    };
    await putStore(LAST_RUN, report);
    await putStore(RUNS, runs);
    if (report.newChanges.length && outbox) {
      const to = (cfg.alertRecipients && cfg.alertRecipients.length ? cfg.alertRecipients : settings.notifications.incidentRecipients.length ? settings.notifications.incidentRecipients : [settings.management.email]).filter(Boolean);
      const units = [...new Set(report.newChanges.map((c) => c.unit))];
      const name = settings.shortName || settings.name;
      for (const addr of to) {
        await outbox.send({
          channel: "email", to: addr, related: "county-sync",
          subject: `${name}: ${units.length} owner ${units.length === 1 ? "change" : "changes"} to review`,
          body: `The county records sync found ${units.length === 1 ? "an owner change" : "owner changes"} for unit${units.length === 1 ? "" : "s"} ${units.join(", ")}.\n\nNothing on the owner roster or contacts was changed. Review them on the County records tab of the staff dashboard.`,
          reason: "County records showed a different owner: alert to staff",
        });
      }
    }
    return report;
  }

  async function review(id, { action, update_roster = false, note = "" } = {}, by = "staff") {
    const ch = await tables.get("OwnerChanges", id);
    if (!ch) fail(404, "No owner change with that id.");
    if (ch.status !== "new") fail(409, `That change was already ${ch.status}.`);
    if (!["confirm", "dismiss"].includes(action)) fail(400, "action must be confirm or dismiss.", { field: "action" });
    const at = nowIso(clock);
    const patch = { status: action === "confirm" ? "confirmed" : "dismissed", reviewed_at: at, reviewed_by: clean(by, 80), notes: clean(note, 500) };
    let reminder = "";
    if (action === "confirm" && update_roster) {
      const owner = (await tables.list("Owners")).find((o) => normUnit(o.unit) === normUnit(ch.unit));
      if (!owner) fail(404, `Unit ${ch.unit} isn't on the Owners tab.`);
      const line = `Owner changed from "${owner.owner_name}" to "${ch.county_owner}" on ${at.slice(0, 10)} from ${ch.county} county records.`;
      await tables.update("Owners", owner.unit, { owner_name: ch.county_owner, mailing_address: ch.county_mailing || owner.mailing_address, notes: [owner.notes, line].filter(Boolean).join(" ") });
      patch.roster_updated = true;
      reminder = "The owner roster now shows the county owner. The unit's email and phone on the Contacts tab still belong to the previous owner, so ask the new owner for theirs.";
    }
    const out = await tables.update("OwnerChanges", ch.id, patch);
    return { ...out, reminder };
  }

  async function state() {
    const [props, links, records, changes, lastRun] = await Promise.all([
      tables.list("Properties"), tables.list("CountyLinks"), tables.list("CountyRecords"), tables.list("OwnerChanges"), getStore(LAST_RUN),
    ]);
    const order = { new: 0, confirmed: 1, dismissed: 2 };
    return {
      enabled: !!cfg.enabled, demo: !!cfg.demo, lastRun,
      properties: props, links: links.length, records: records.sort((a, b) => String(a.unit).localeCompare(String(b.unit), undefined, { numeric: true })),
      changes: changes.sort((a, b) => (order[a.status] - order[b.status]) || String(b.detected_at).localeCompare(String(a.detected_at))),
      newChanges: changes.filter((c) => c.status === "new").length,
    };
  }

  return { sync, review, state };
}
