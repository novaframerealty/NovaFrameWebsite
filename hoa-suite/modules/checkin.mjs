// Election check-in board: every unit on one grid, marked as its ballot or proxy comes in,
// with a live quorum bar by ownership share or by number of units. Writes to the Ballots and
// Proxies tabs (who turned something in, never how they voted).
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

  return {
    state,
    async mark(body) {
      const election = cleanElection(body.election);
      const o = await owners.find(body.unit);
      if (!o) fail(400, `Unit "${clean(body.unit, 20)}" isn't on the owner list.`, { field: "unit" });
      const as = oneOf(body.as, ["ballot", "proxy", "clear"], "as");
      const id = key(election, o.unit);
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
