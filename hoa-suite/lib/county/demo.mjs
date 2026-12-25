// A made-up county for the demo community, so the County records tab can be shown without real data.
// It mirrors the demo roster, with a few units sold to a new (made-up) owner and one withheld record.
import { countyUnit } from "./names.mjs";

export function createDemoCountySource(county, { listOwners, round = () => 1 }) {
  const NEW = { "104": "Sample Holdings LLC (made up)", "207": "Rowan Newbuyer (made up)", "311": "Quinn Fakely" };
  const account = (unit) => `DEMO-${county.toUpperCase()}-${unit}`;
  return {
    county, label: `Demo ${county} records (made up)`,
    async discover(prop) {
      const owners = await listOwners();
      const prefix = String(prop.unit_prefix || "");
      return owners.filter((o) => (Number(o.unit) % 2 === 0) === (county === "dallas")).map((o) => ({ account_id: account(o.unit), unit: countyUnit(prefix ? String(o.unit).slice(prefix.length) : o.unit), situs: `${prop.street_number} ${prop.street_name} #${o.unit}, Sample City, TX 75000` }));
    },
    async fetch(ids) {
      const owners = new Map((await listOwners()).map((o) => [account(o.unit), o]));
      const r = round();
      return ids.filter((id) => owners.has(id)).map((id, i) => {
        const o = owners.get(id), u = String(o.unit);
        const sold = r >= 2 && NEW[u];
        return {
          county, account_id: id,
          owner_name: u === "409" ? "" : sold ? NEW[u] : String(o.owner_name).toUpperCase(),
          owner_name_2: "", owner_mailing: `${u} Example Street, Sample City, TX 75000`, situs: `100 Example Street #${u}, Sample City, TX 75000`,
          value_year: "2026", market_value: 210000 + (Number(u) % 50) * 1500, appraised_value: 205000 + (Number(u) % 50) * 1400, assessed_value: 200000 + (Number(u) % 50) * 1300,
          homestead: i % 3 !== 0, exemptions: i % 3 !== 0 ? "HS" : "", deed_date: sold ? "2026-12-15" : "2019-06-01", owner_since: sold ? "2026-12-15" : "", county_data_date: "2026-12-22",
        };
      });
    },
  };
}
