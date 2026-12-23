// The owner roster (Owners tab) and contacts (Contacts tab).
import { normUnit } from "../lib/util.mjs";

export function createOwners(tables) {
  return {
    async all() { return (await tables.list("Owners")).sort((a, b) => a.unit.localeCompare(b.unit, undefined, { numeric: true })); },
    async find(unit) {
      const u = normUnit(unit);
      return (await tables.list("Owners")).find((o) => normUnit(o.unit) === u) || null;
    },
    async contact(unit) {
      const u = normUnit(unit);
      return (await tables.list("Contacts")).find((c) => normUnit(c.unit) === u) || null;
    },
    async contacts() { return tables.list("Contacts"); },
    // Checks the roster: shares add up to about 100 and units are unique
    async check() {
      const all = await this.all();
      const seen = new Set(), dupes = [];
      for (const o of all) { const u = normUnit(o.unit); if (seen.has(u)) dupes.push(o.unit); seen.add(u); }
      const total = Math.round(all.reduce((a, o) => a + (Number(o.share_pct) || 0), 0) * 1000) / 1000;
      const missingShare = all.filter((o) => !(Number(o.share_pct) > 0)).map((o) => o.unit);
      return { units: all.length, shareTotal: total, sharesOk: Math.abs(total - 100) < 0.05, duplicates: dupes, missingShare };
    },
  };
}
