// Collin Central Appraisal District, through its datasets on the Texas Open Data Portal (data.texas.gov).
// Collin CAD is retiring its old Access download and points people to these datasets.
//   ownersDataset  "Collin CAD Owner Prop List": most current owners, updated daily. No values.
//   valuesDataset  "Collin CAD Appraisal Data": address with unit, deed dates and values for one tax year.
// The portal's API is public. An app token (SOCRATA_APP_TOKEN) is optional and only raises the rate limit.
import { streetCore, countyUnit, joinAddr, money, dateOnly } from "./names.mjs";

export const COLLIN_DEFAULTS = {
  domain: "data.texas.gov",
  ownersDataset: "ahis-pci3",
  valuesDataset: "nne4-8riu",
};

const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const truthy = (v) => v === true || /^(true|t|y|yes|1)$/i.test(String(v ?? "").trim());

export function createCollinSource(cfg = {}, env = process.env, { fetch: f = globalThis.fetch } = {}) {
  const c = { ...COLLIN_DEFAULTS, ...Object.fromEntries(Object.entries(cfg).filter(([, v]) => v !== "" && v != null)) };
  let idsQuoted = true; // propid may be stored as text or as a number; we learn which on the first query.

  async function soql(dataset, params) {
    const u = new URL(`https://${c.domain}/resource/${dataset}.json`);
    for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
    const headers = { accept: "application/json" };
    if (env.SOCRATA_APP_TOKEN) headers["x-app-token"] = env.SOCRATA_APP_TOKEN;
    const r = await f(u.toString(), { headers });
    if (!r.ok) {
      let msg = ""; try { const j = await r.json(); msg = j.message || j.error || ""; } catch {}
      const e = new Error(`Texas Open Data Portal answered ${r.status} for dataset ${dataset}${msg ? ": " + msg : ""}`);
      e.status = r.status; throw e;
    }
    return r.json();
  }
  async function byIds(dataset, ids, select) {
    const out = [];
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const where = (quoted) => `propid in (${chunk.map((x) => (quoted ? q(x) : String(Number(x)))).join(",")})`;
      const params = (quoted) => ({ $where: where(quoted), $limit: "5000", ...(select ? { $select: select } : {}) });
      const tryFirst = idsQuoted;
      let rows;
      try { rows = await soql(dataset, params(tryFirst)); }
      catch (e) {
        if (e.status !== 400 || !chunk.every((x) => /^\d+$/.test(x))) throw e;
        rows = await soql(dataset, params(!tryFirst));
        idsQuoted = !tryFirst;
      }
      out.push(...rows);
    }
    return out;
  }

  return {
    county: "collin",
    label: "Collin CAD (Texas Open Data Portal)",
    // Every county account at one street address, with its unit, so units can be linked to accounts.
    async discover(prop) {
      const parts = [`situsbldgnum=${q(String(prop.street_number).trim())}`, `upper(situsstreetname) like ${q("%" + streetCore(prop.street_name) + "%")}`];
      if (prop.zip) parts.push(`situszip like ${q(String(prop.zip).trim().slice(0, 5) + "%")}`);
      const rows = await soql(c.valuesDataset, { $select: "propid,situsunit,situsconcat", $where: parts.join(" AND "), $limit: "5000" });
      const seen = new Map();
      for (const r of rows) if (r.propid != null && !seen.has(String(r.propid))) seen.set(String(r.propid), { account_id: String(r.propid), unit: countyUnit(r.situsunit), situs: r.situsconcat || "" });
      return [...seen.values()];
    },
    // Current owner (daily list) merged with the latest values and deed date (appraisal data).
    async fetch(accountIds) {
      const ids = [...new Set(accountIds.map(String))];
      if (!ids.length) return [];
      const [owners, values] = await Promise.all([
        byIds(c.ownersDataset, ids),
        byIds(c.valuesDataset, ids, "propid,situsconcat,deedeffdate,currvalyear,currvalmarket,currvalappraised,currvalassessed,exemptcodes,exempthmstdflag,ownername,ownernameaddtl,owneraddrline1,owneraddrline2,owneraddrcity,owneraddrstate,owneraddrzip,datadate"),
      ]);
      const byOwner = new Map(owners.map((r) => [String(r.propid), r]));
      const byValue = new Map(values.map((r) => [String(r.propid), r]));
      return ids.filter((id) => byOwner.has(id) || byValue.has(id)).map((id) => {
        const o = byOwner.get(id) || byValue.get(id); // the daily owner list wins when it has the account
        const v = byValue.get(id) || {};
        return {
          county: "collin", account_id: id,
          owner_name: o.ownername || "", owner_name_2: o.ownernameaddtl || "",
          owner_mailing: joinAddr(o.owneraddrline1, o.owneraddrline2, o.owneraddrcity, [o.owneraddrstate, o.owneraddrzip].filter(Boolean).join(" ")),
          situs: o.situsconcat || v.situsconcat || "",
          value_year: String(v.currvalyear || ""), market_value: money(v.currvalmarket), appraised_value: money(v.currvalappraised), assessed_value: money(v.currvalassessed),
          homestead: truthy(o.exempthmstdflag ?? v.exempthmstdflag), exemptions: String(o.exemptcodes ?? v.exemptcodes ?? ""),
          deed_date: dateOnly(v.deedeffdate), owner_since: dateOnly(o.ownereffdate), county_data_date: dateOnly(o.datadate || v.datadate),
        };
      });
    },
  };
}
