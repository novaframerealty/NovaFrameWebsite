// Dallas Central Appraisal District. DCAD has no query API: it posts large zip files of CSV data on its
// Data Products page, including one with the most current ownership. We read two files from that zip:
//   ACCOUNT_INFO.CSV       one row per account: owner, mailing address, property address with unit, deed date
//   ACCOUNT_APPRL_YEAR.CSV one row per account: values for the tax year
// The column names below are DCAD's usual layout. Each zip has a readme with the layout; if DCAD renames
// a column, set county.dallas.columns in the client's settings instead of changing code.
import { createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { openZip } from "./zip.mjs";
import { csvRows } from "./csv.mjs";
import { streetCore, countyUnit, joinAddr, money, dateOnly } from "./names.mjs";

export const DALLAS_DEFAULTS = {
  // The "Most Current Ownership" file. DCAD names it by year (DCAD2027_CURRENT.zip), so check the
  // Data Products page each January and update this in the client's settings.
  fileUrl: "https://www.dallascad.org/ViewPDFs.aspx?type=3&id=%5C%5CDCAD.ORG%5CWEB%5CWEBDATA%5CWEBFORMS%5CDATA%20PRODUCTS%5CDCAD2027_CURRENT.zip",
  infoFile: "ACCOUNT_INFO.CSV",
  valuesFile: "ACCOUNT_APPRL_YEAR.CSV",
  columns: {
    account: "ACCOUNT_NUM", year: "APPRAISAL_YR",
    owner1: "OWNER_NAME1", owner2: "OWNER_NAME2",
    mail1: "OWNER_ADDRESS_LINE1", mail2: "OWNER_ADDRESS_LINE2", mail3: "OWNER_ADDRESS_LINE3", mail4: "OWNER_ADDRESS_LINE4",
    mailCity: "OWNER_CITY", mailState: "OWNER_STATE", mailZip: "OWNER_ZIPCODE",
    streetNum: "STREET_NUM", streetName: "FULL_STREET_NAME", unit: "UNIT_ID", city: "PROPERTY_CITY", zip: "PROPERTY_ZIPCODE",
    deedDate: "DEED_TXFR_DATE",
    totalValue: "TOT_VAL", homesteadValue: "HMSTD_VAL",
  },
};
const REQUIRED_INFO = ["account", "owner1", "streetNum", "streetName", "unit"];
const REQUIRED_VALUES = ["account", "totalValue"];

const clean = (v) => String(v ?? "").trim();
const acct = (v) => clean(v).replace(/\s+/g, "").toUpperCase();

export function createDallasSource(cfg = {}, env = process.env, { fetch: f = globalThis.fetch, openArchive } = {}) {
  const set = Object.fromEntries(Object.entries(cfg).filter(([, v]) => v !== "" && v != null));
  const c = { ...DALLAS_DEFAULTS, ...set, columns: { ...DALLAS_DEFAULTS.columns, ...(cfg.columns || {}) } };
  const col = c.columns;
  let archive = null, tmp = null;

  // The zip comes from a file already on disk (DALLAS_ZIP_PATH), a test, or a download to a temp folder.
  async function zip() {
    if (archive) return archive;
    if (openArchive) return (archive = await openArchive());
    let path = env.DALLAS_ZIP_PATH;
    if (!path) {
      tmp = await mkdtemp(join(tmpdir(), "dcad-"));
      path = join(tmp, "dcad.zip");
      const r = await f(c.fileUrl, { headers: { "user-agent": "HOA records sync" } });
      if (!r.ok || !r.body) throw new Error(`Dallas CAD download answered ${r.status}.`);
      await pipeline(Readable.fromWeb(r.body), createWriteStream(path));
    }
    return (archive = await openZip(path));
  }
  function need(row, keys, file) {
    const missing = keys.filter((k) => !(col[k] in row));
    if (missing.length) throw new Error(`${file} has no ${missing.map((k) => col[k]).join(", ")} column. Its columns are: ${Object.keys(row).join(", ")}. Set county.dallas.columns to the new names.`);
  }

  // One pass over ACCOUNT_INFO finds every account at every Dallas property, and any accounts asked for by id.
  let infoCache = null;
  async function scanInfo(props, ids) {
    const want = new Set(ids.map(acct));
    const keys = props.map((p) => ({ id: p.id, num: clean(p.street_number).toUpperCase(), street: streetCore(p.street_name), zip: clean(p.zip).slice(0, 5) }));
    const byProp = new Map(keys.map((k) => [k.id, []]));
    const byAcct = new Map();
    const z = await zip();
    let first = true;
    for await (const row of csvRows(await z.stream(c.infoFile))) {
      if (first) { need(row, REQUIRED_INFO, c.infoFile); first = false; }
      const a = acct(row[col.account]);
      const num = clean(row[col.streetNum]).toUpperCase().replace(/^0+(?=\d)/, "");
      const street = clean(row[col.streetName]).toUpperCase();
      let hit = want.has(a);
      for (const k of keys) {
        if (num === k.num.replace(/^0+(?=\d)/, "") && streetCore(street).includes(k.street) && (!k.zip || clean(row[col.zip]).startsWith(k.zip))) {
          byProp.get(k.id).push(a); hit = true;
        }
      }
      if (hit) byAcct.set(a, row);
    }
    return { byProp, byAcct };
  }
  async function scanValues(accounts) {
    const want = new Set(accounts);
    const out = new Map();
    const z = await zip();
    if (!z.find(c.valuesFile)) return out;
    let first = true;
    for await (const row of csvRows(await z.stream(c.valuesFile))) {
      if (first) { need(row, REQUIRED_VALUES, c.valuesFile); first = false; }
      const a = acct(row[col.account]);
      if (!want.has(a)) continue;
      const prev = out.get(a);
      if (!prev || Number(row[col.year] || 0) >= Number(prev[col.year] || 0)) out.set(a, row);
    }
    return out;
  }
  const situsOf = (r) => joinAddr([r[col.streetNum], r[col.streetName], r[col.unit] ? "#" + clean(r[col.unit]) : ""].filter((x) => clean(x)).join(" "), r[col.city], r[col.zip]);

  return {
    county: "dallas",
    label: "Dallas CAD (Data Products file)",
    // Reads the file once for every Dallas property and account, so a run with many properties is one pass.
    async prepare(props, ids = []) {
      infoCache = await scanInfo(props, ids);
      return infoCache;
    },
    async discover(prop) {
      const info = infoCache || (await this.prepare([prop]));
      return (info.byProp.get(prop.id) || []).map((a) => { const r = info.byAcct.get(a); return { account_id: a, unit: countyUnit(r[col.unit]), situs: situsOf(r) }; });
    },
    async fetch(accountIds) {
      const ids = [...new Set(accountIds.map(acct))];
      if (!infoCache || ids.some((a) => !infoCache.byAcct.has(a))) {
        const extra = await scanInfo([], ids);
        infoCache = infoCache || { byProp: new Map(), byAcct: new Map() };
        for (const [k, v] of extra.byAcct) infoCache.byAcct.set(k, v);
      }
      const vals = await scanValues(ids);
      return ids.filter((a) => infoCache.byAcct.has(a)).map((a) => {
        const r = infoCache.byAcct.get(a), v = vals.get(a) || {};
        const hv = money(v[col.homesteadValue]);
        return {
          county: "dallas", account_id: a,
          owner_name: clean(r[col.owner1]), owner_name_2: clean(r[col.owner2]),
          owner_mailing: joinAddr(r[col.mail1], r[col.mail2], r[col.mail3], r[col.mail4], r[col.mailCity], [clean(r[col.mailState]), clean(r[col.mailZip])].filter(Boolean).join(" ")),
          situs: situsOf(r),
          value_year: clean(v[col.year] || r[col.year]), market_value: money(v[col.totalValue]), appraised_value: null, assessed_value: null,
          homestead: hv != null && hv > 0, exemptions: hv != null && hv > 0 ? "homestead" : "",
          deed_date: dateOnly(r[col.deedDate]), owner_since: "", county_data_date: "",
        };
      });
    },
    async close() {
      if (archive && !openArchive) await archive.close();
      archive = null; infoCache = null;
      if (tmp) { await rm(tmp, { recursive: true, force: true }); tmp = null; }
    },
  };
}
