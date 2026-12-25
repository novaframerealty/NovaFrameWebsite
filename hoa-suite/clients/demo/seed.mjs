// Made-up data for the demo community. Every name, email and phone here is fake:
// emails use example.com and phones use the 555-01xx range set aside for fiction.
import { SCHEMA, toCells, headersOf } from "../../lib/data/schema.mjs";
import { DEMO_DOCUMENTS } from "./documents.mjs";

const FIRST = ["Avery", "Jordan", "Morgan", "Riley", "Casey", "Taylor", "Quinn", "Parker", "Reese", "Rowan", "Skyler", "Emerson", "Hayden", "Logan", "Sage", "Dakota"];
const LAST = ["Sample", "Testwell", "Demo", "Placeholder", "Mockford", "Fakely", "Trial", "Example"];

export function demoRows() {
  let seed = 42;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const units = [];
  for (const floor of [1, 2, 3, 4]) for (let n = 1; n <= 12; n++) units.push(String(floor * 100 + n));
  const weights = units.map((_, i) => [1.8, 2.1, 2.4][i % 3]);
  const total = weights.reduce((a, b) => a + b, 0);
  const shares = weights.map((w) => Math.round((w / total) * 100 * 1000) / 1000);
  shares[shares.length - 1] = Math.round((100 - shares.slice(0, -1).reduce((a, b) => a + b, 0)) * 1000) / 1000;
  const Owners = units.map((unit, i) => ({
    unit, owner_name: `${FIRST[Math.floor(rnd() * FIRST.length)]} ${LAST[Math.floor(rnd() * LAST.length)]}`,
    share_pct: shares[i], occupancy: i % 7 === 3 ? "leased" : "owner_occupied", mailing_address: "", notes: "Demo owner (made up)",
  }));
  const Contacts = units.map((unit, i) => ({
    unit, email: i % 11 === 5 ? "" : `owner${unit}@example.com`, email_verified_at: i % 5 === 0 ? "" : "2026-12-01T16:00:00.000Z",
    phone: i % 9 === 4 ? "" : `214-555-01${String(i).padStart(2, "0")}`, phone_verified_at: i % 3 === 0 ? "" : "2026-12-01T16:00:00.000Z",
    electronic_notice_consent: i % 6 !== 2, preferred_channel: i % 4 === 0 ? "text" : "email", notes: "",
  }));
  const Vendors = [
    { id: "tow-1", name: "Quick Tow Demo Co.", trade: "towing", email: "dispatch@example.com", phone: "214-555-0181", active: true },
    { id: "plumb-1", name: "Sample Plumbing", trade: "plumbing", email: "jobs@example.org", phone: "214-555-0182", active: true },
    { id: "land-1", name: "Green Demo Landscaping", trade: "landscaping", email: "crew@example.net", phone: "214-555-0183", active: true },
    { id: "elec-1", name: "Old Spark Electric (inactive)", trade: "electrical", email: "old@example.com", phone: "214-555-0184", active: false },
  ];
  const Documents = DEMO_DOCUMENTS.map((d) => ({ ...d, file_ref: "", file_name: "", added_at: "2026-12-23T00:00:00.000Z", added_by: "Nova Frame Realty demo" }));
  // Two made-up addresses, one in each county, for the County records tab (demo county data, also made up).
  const Properties = [
    { id: "north", name: "North building (demo)", county: "collin", street_number: "100", street_name: "Example Street", city: "Sample City", zip: "75000", unit_prefix: "", paused: false, notes: "Made up" },
    { id: "south", name: "South building (demo)", county: "dallas", street_number: "200", street_name: "Example Street", city: "Sample City", zip: "75000", unit_prefix: "", paused: false, notes: "Made up" },
  ];
  return { Owners, Contacts, Vendors, Documents, Properties };
}

// Mock adapter seed: every tab with its header row, plus the demo rows.
export function demoSeed() {
  const rows = demoRows();
  const db = {};
  for (const t of Object.keys(SCHEMA)) db[t] = { headers: headersOf(t), rows: (rows[t] || []).map((o) => toCells(t, o)) };
  return db;
}
