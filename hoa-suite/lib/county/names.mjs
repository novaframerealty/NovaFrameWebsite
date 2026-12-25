// Comparing owner names and addresses the way the counties and an HOA roster write them.
// "Chu, Addison" on a roster and "CHU ADDISON" at the county are the same owner.

const NOISE = new Set(["THE", "AND", "OF", "ETAL", "ET", "AL", "ETUX", "ETVIR", "UX", "C", "O", "CO", "ATTN", "MR", "MRS", "MS", "DR"]);
const ENTITY = new Set(["LLC", "L", "P", "LP", "LLP", "INC", "CORP", "CORPORATION", "COMPANY", "LTD", "PLLC", "PC", "TR", "TRS", "TRUST", "TRUSTEE", "TRUSTEES", "REVOCABLE", "LIVING", "FAMILY", "SERIES"]);

export function nameTokens(v) {
  return String(v || "")
    .toUpperCase()
    .replace(/&/g, " AND ")
    .replace(/[^A-Z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((t) => t && !NOISE.has(t));
}

// Same owner if the meaningful words match, in any order. Entity words (LLC, TRUST) are ignored
// unless they're the only words. A county record that is withheld never counts as a change.
export function sameOwner(a, b) {
  const ta = nameTokens(a), tb = nameTokens(b);
  if (!ta.length || !tb.length) return false;
  const core = (t) => { const c = t.filter((x) => !ENTITY.has(x)); return (c.length ? c : t).sort().join(" "); };
  const ca = core(ta), cb = core(tb);
  if (ca === cb) return true;
  // One side may carry a second owner the other leaves out: every word of the shorter must be in the longer.
  const [short, long] = ca.length <= cb.length ? [ca.split(" "), new Set(cb.split(" "))] : [cb.split(" "), new Set(ca.split(" "))];
  return short.length >= 2 && short.every((t) => long.has(t));
}

// Texas lets some people (peace officers, judges, family violence survivors and others) keep their
// name off the public record. Those rows show no owner or a "confidential" word.
export const isWithheld = (name) => !String(name || "").trim() || /\b(CONFIDENTIAL|WITHHELD|PROTECTED)\b/i.test(String(name));

const SUFFIX = new Set(["ST", "STREET", "LN", "LANE", "DR", "DRIVE", "RD", "ROAD", "BLVD", "BOULEVARD", "PKWY", "PKY", "CT", "COURT", "CIR", "CIRCLE", "TRL", "TRAIL", "WAY", "AVE", "AVENUE", "PL", "PLACE", "HWY", "FWY", "TER", "TERRACE", "LOOP", "PATH", "XING"]);
const DIR = new Set(["N", "S", "E", "W", "NE", "NW", "SE", "SW", "NORTH", "SOUTH", "EAST", "WEST"]);

// The core of a street name for a search: "N Old Example Ln" -> "OLD EXAMPLE".
export function streetCore(v) {
  const t = String(v || "").toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);
  while (t.length > 1 && SUFFIX.has(t[t.length - 1])) t.pop();
  while (t.length > 1 && DIR.has(t[0])) t.shift();
  return t.join(" ");
}

// "#101", "UNIT 101", "APT 0101" -> "101". Keeps letters: "B-12" -> "B12".
export function countyUnit(v) {
  let u = String(v || "").toUpperCase().replace(/^\s*(#|UNIT|APT|APARTMENT|STE|SUITE|NO\.?)\s*/, "").replace(/[^A-Z0-9]/g, "");
  if (/^\d+$/.test(u)) u = String(Number(u));
  return u;
}

export const joinAddr = (...parts) => parts.map((p) => String(p || "").trim()).filter(Boolean).join(", ").replace(/\s+/g, " ");
export const money = (v) => { const n = Number(String(v ?? "").replace(/[$,\s]/g, "")); return Number.isFinite(n) && String(v ?? "").trim() !== "" ? n : null; };
export const dateOnly = (v) => { const s = String(v || "").trim(); if (!s) return ""; const m = s.match(/^(\d{4}-\d{2}-\d{2})/); if (m) return m[1]; const d = Date.parse(s); return Number.isFinite(d) ? new Date(d).toISOString().slice(0, 10) : s; };
