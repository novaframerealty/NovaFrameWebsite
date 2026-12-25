// Election check-in board: every unit on one grid, marked as its ballot or proxy comes in,
// with a live quorum bar by ownership share or by number of units. Online ballots and proxies from
// NovaBallot show up by themselves. Writes to the Ballots and Proxies tabs (who turned something in, never how they voted).
import { fail, clean, nowIso, oneOf } from "../lib/util.mjs";

export function createCheckin(tables, { settings, owners, clock }) {
  const key = (election, unit) => `${election}:${unit}`;
  const cleanElection = (e) => { const x = clean(e, 40).toLowerCase(); if (!/^[a-z0-9-]+$/.test(x)) fail(400, "Election id must be letters, numbers and dashes, like 2027-annual.", { field: "election" }); return x; };

  async function state(election) {
    election = cleanElection(election);
    const units = await owners.all();
    const ballots = (await tables.list("Ballots", (b) => b.election === election));
    const proxies = (await tables.list("Proxies", (p) => p.election === election && p.status !== "rejected"));
    const status = {};
    for (const p of proxies) status[p.unit] = { s: "proxy", at: p.received_at, holder: p.holder_name };
    for (const b of ballots) status[b.unit] = { s: "ballot", at: b.received_at, method: b.method }; // a ballot outranks a proxy
    const basis = settings.election.quorumBasis;
    const weight = (u) => (basis === "share" ? Number(u.share_pct) || 0 : 1);
    const total = units.reduce((a, u) => a + weight(u), 0);
    const counted = units.filter((u) => status[u.unit]).reduce((a, u) => a + weight(u), 0);
    const pct = total ? Math.round((counted / total) * 10000) / 100 : 0;
    return {
      election, basis, quorumPct: settings.election.quorumPct,
      counts: { units: units.length, ballots: ballots.length, proxies: Object.values(status).filter((x) => x.s === "proxy").length, none: units.filter((u) => !status[u.unit]).length },
      inPct: pct, quorumReached: pct >= settings.election.quorumPct,
      units: units.map((u) => ({ unit: u.unit, share: Number(u.share_pct) || 0, status: status[u.unit] ? status[u.unit].s : "none" })),
    };
  }

  // Brings the board in line with NovaBallot: online ballots and proxies show up, and ones taken back
  // or rejected come off. Paper marks made by hand on the board are never changed.
  async function reconcile(election, inList) {
    election = cleanElection(election);
    const [allB, allP, roster] = await Promise.all([tables.list("Ballots", (b) => b.election === election), tables.list("Proxies", (p) => p.election === election), owners.all()]);
    const ballots = new Map(allB.map((b) => [b.id, b])), proxies = new Map(allP.map((p) => [p.id, p]));
    const known = new Set(roster.map((o) => String(o.unit)));
    const want = new Map(inList.filter((x) => known.has(String(x.unit))).map((x) => [key(election, x.unit), x]));
    const once = async (f) => { try { await f(); } catch (e) { if (e.status !== 409) throw e; } }; // another request got there first
    let changed = 0;
    for (const [id, x] of want) {
      if (ballots.has(id)) continue;
      if (x.as === "ballot") {
        if (proxies.has(id)) await tables.remove("Proxies", id);
        await once(() => tables.insert("Ballots", { id, election, unit: x.unit, method: x.method, received_at: x.at })); changed++;
      } else if (!proxies.has(id)) {
        await once(() => tables.insert("Proxies", { id, election, unit: x.unit, holder_type: x.holder_type || "board", holder_name: x.holder_name || "Board", via: x.via, received_at: x.at, status: "received" })); changed++;
      }
    }
    for (const [id, b] of ballots) if (b.method === "online" && (!want.has(id) || want.get(id).as !== "ballot")) { await tables.remove("Ballots", id); changed++; }
    for (const [id, p] of proxies) if (p.via === "online" && !want.has(id)) { await tables.remove("Proxies", id); changed++; }
    return changed;
  }

  return {
    state,
    reconcile,
    // The paper ballot already marked by hand for a unit, if there is one.
    async paperBallot(election, unit) {
      const b = await tables.get("Ballots", key(cleanElection(election), unit));
      return b && b.method !== "online" ? b : null;
    },
    async mark(body) {
      const election = cleanElection(body.election);
      const o = await owners.find(body.unit);
      if (!o) fail(400, `Unit "${clean(body.unit, 20)}" isn't on the owner list.`, { field: "unit" });
      const as = oneOf(body.as, ["ballot", "proxy", "clear"], "as");
      const id = key(election, o.unit);
      const [b0, p0] = await Promise.all([tables.get("Ballots", id), tables.get("Proxies", id)]);
      if (b0 && b0.method === "online") fail(409, `Unit ${o.unit} voted online, so its mark can't be changed here.`);
      if (p0 && p0.via === "online" && as !== "ballot") fail(409, `Unit ${o.unit} gave its proxy online. To remove it, reject it on the voting site under Proxies received.`);
      await tables.remove("Ballots", id);
      await tables.remove("Proxies", id);
      if (as === "ballot") await tables.insert("Ballots", { id, election, unit: o.unit, method: oneOf(body.method || "paper", ["paper", "online", "in_person"], "method"), received_at: nowIso(clock) });
      if (as === "proxy") {
        if (!settings.election.proxiesAllowed) fail(400, "This community doesn't allow proxies.");
        await tables.insert("Proxies", { id, election, unit: o.unit, holder_type: oneOf(body.holder_type || "board", ["board", "unit", "person"], "holder_type"), holder_name: clean(body.holder_name, 120) || "Board", via: oneOf(body.via || "paper", ["paper", "online", "in_person"], "via"), received_at: nowIso(clock), status: "received" });
      }
      return state(election);
    },
  };
}
