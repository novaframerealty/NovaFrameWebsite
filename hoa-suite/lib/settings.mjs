// Loads a client's settings file (clients/<id>/settings.json), fills defaults, checks it,
// and merges any values the client typed on the Settings tab of their data file.

import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

export const DEFAULTS = {
  id: "",
  name: "",
  shortName: "",
  tagline: "",
  domain: "",
  timeZone: "America/Chicago",
  logo: { text: "HOA", image: "" },
  colors: { primary: "#0b1f3a", accent: "#c9a227", background: "#f4f6fa", text: "#0b1a2e" },
  font: "Outfit",
  management: { company: "", phone: "", email: "", address: "", officeHours: "", emergencyNote: "For fire, gas smell, or anyone in danger, call 911 first." },
  data: { adapter: "mock", google: { spreadsheetId: "", documentsFolderId: "" }, microsoft: { driveId: "", itemId: "", documentsFolderId: "" } },
  rules: {
    petsPerUnit: 2, dogMaxLb: 50, restrictedBreeds: [], vehiclesPerUnit: 2, visitorParkingHours: 48,
    leasingNoticeDays: 15, maxAdults: 10, maxChildren: 10, rulesConfirmed: false,
  },
  election: { quorumBasis: "share", quorumPct: 50, noticeDays: 30, proxiesAllowed: true, onlineVoting: false, managerAlerts: "each" },
  requests: {
    categories: ["maintenance", "move_in_out", "parking_vehicle", "general"],
    emergencyWords: ["fire", "smoke", "gas", "flood", "sparking", "carbon monoxide"],
    urgentWords: ["leak", "water", "no heat", "no ac", "broken lock", "sewage", "power out"],
  },
  chatbot: { name: "Ask the HOA", greeting: "Hi! I can answer questions and help you send a request.", faq: [], ai: { enabled: false, model: "claude-haiku-5-5" } },
  notifications: { mode: "outbox", from: "", incidentRecipients: [], electionRecipients: [], workOrderCc: [] },
  vote: { samples: false, demoElection: false },
  // County appraisal records (Collin CAD, Dallas CAD). Off until Nova Frame Realty turns it on for a client.
  county: {
    enabled: false, demo: false, alertRecipients: [],
    collin: { domain: "data.texas.gov", ownersDataset: "ahis-pci3", valuesDataset: "nne4-8riu" },
    dallas: { fileUrl: "", columns: {}, weekday: 1 },
  },
  demo: null,
  credit: { text: "Website by Nova Frame Realty", url: "https://novaframerealty.com" },
  portfolio: { show: false },
};

function merge(a, b) {
  if (Array.isArray(b)) return [...b];
  if (b && typeof b === "object") {
    const out = { ...(a && typeof a === "object" && !Array.isArray(a) ? a : {}) };
    for (const [k, v] of Object.entries(b)) out[k] = merge(out[k], v);
    return out;
  }
  return b === undefined ? a : b;
}

const HEX = /^#[0-9a-f]{6}$/i;
export function validateSettings(s) {
  const errors = [];
  if (!/^[a-z0-9-]+$/.test(s.id || "")) errors.push("id must be lowercase letters, numbers and dashes");
  if (!s.name) errors.push("name is required");
  for (const [k, v] of Object.entries(s.colors || {})) if (!HEX.test(v)) errors.push(`colors.${k} must look like #0b1f3a`);
  if (!["mock", "blobs", "google", "microsoft"].includes(s.data.adapter)) errors.push("data.adapter must be mock, blobs, google or microsoft");
  if (s.data.adapter === "google" && !s.data.google.spreadsheetId) errors.push("data.google.spreadsheetId is required for the google adapter");
  if (s.data.adapter === "microsoft" && (!s.data.microsoft.driveId || !s.data.microsoft.itemId)) errors.push("data.microsoft.driveId and itemId are required for the microsoft adapter");
  if (!["share", "units"].includes(s.election.quorumBasis)) errors.push("election.quorumBasis must be share or units");
  if (!["each", "off"].includes(s.election.managerAlerts)) errors.push("election.managerAlerts must be each or off");
  if (!(s.election.quorumPct > 0 && s.election.quorumPct <= 100)) errors.push("election.quorumPct must be between 1 and 100");
  for (const k of ["petsPerUnit", "dogMaxLb", "vehiclesPerUnit", "visitorParkingHours"]) if (!(Number(s.rules[k]) >= 0)) errors.push(`rules.${k} must be a number`);
  if (s.domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(s.domain)) errors.push("domain must be like requests.example.com");
  for (const [k, v] of Object.entries((s.county && s.county.collin) || {})) if (/Dataset$/.test(k) && v && !/^[a-z0-9]{4}-[a-z0-9]{4}$/.test(v)) errors.push(`county.collin.${k} must be a dataset id like ahis-pci3`);
  if (s.county && s.county.dallas && s.county.dallas.fileUrl && !/^https:\/\/(www\.)?dallascad\.org\//i.test(s.county.dallas.fileUrl)) errors.push("county.dallas.fileUrl must be a dallascad.org address");
  return errors;
}

// Fills defaults into a settings object and checks it (use this where files can't be read, like a bundled function).
export function settingsFrom(raw) {
  const s = merge(DEFAULTS, raw);
  const errors = validateSettings(s);
  if (errors.length) throw new Error(`Settings for "${raw.id}" have problems:\n- ` + errors.join("\n- "));
  return s;
}

export function loadSettings(clientId, { root = ROOT } = {}) {
  const file = join(root, "clients", clientId, "settings.json");
  if (!existsSync(file)) throw new Error(`No settings file for client "${clientId}" (${file})`);
  return settingsFrom(JSON.parse(readFileSync(file, "utf8")));
}

// The Settings tab: setting / value rows. Blank values keep the settings file's value.
const TAB_MAP = {
  community_name: ["name", "s"],
  pets_per_unit: ["rules.petsPerUnit", "n"],
  dog_max_lb: ["rules.dogMaxLb", "n"],
  restricted_breeds: ["rules.restrictedBreeds", "list"],
  vehicles_per_unit: ["rules.vehiclesPerUnit", "n"],
  visitor_parking_hours: ["rules.visitorParkingHours", "n"],
  leasing_notice_days: ["rules.leasingNoticeDays", "n"],
  quorum_basis: ["election.quorumBasis", "s"],
  quorum_pct: ["election.quorumPct", "n"],
  notice_days: ["election.noticeDays", "n"],
  proxies_allowed: ["election.proxiesAllowed", "b"],
  online_voting: ["election.onlineVoting", "b"],
  incident_recipients: ["notifications.incidentRecipients", "list"],
  election_recipients: ["notifications.electionRecipients", "list"],
};

export function applySettingsTab(settings, rows) {
  const s = structuredClone(settings);
  const applied = [];
  for (const r of rows || []) {
    const m = TAB_MAP[String(r.setting || "").trim()];
    const raw = String(r.value ?? "").trim();
    if (!m || raw === "") continue;
    let v = raw;
    if (m[1] === "n") { v = Number(raw); if (!Number.isFinite(v)) continue; }
    if (m[1] === "b") v = /^(true|yes|1|y)$/i.test(raw);
    if (m[1] === "list") v = raw.split(",").map((x) => x.trim()).filter(Boolean);
    const path = m[0].split(".");
    let o = s;
    for (const p of path.slice(0, -1)) o = o[p];
    o[path.at(-1)] = v;
    applied.push(r.setting);
  }
  if (applied.length && validateSettings(s).length) return { settings, applied: [], errors: validateSettings(s) };
  return { settings: s, applied, errors: [] };
}

// What the browser may see: branding, contacts, rules. Never data ids or anything secret.
export function publicSettings(s) {
  return {
    id: s.id, name: s.name, shortName: s.shortName, tagline: s.tagline, domain: s.domain,
    logo: s.logo, colors: s.colors, font: s.font, management: s.management, rules: s.rules,
    election: s.election, requests: { categories: s.requests.categories },
    chatbot: { name: s.chatbot.name, greeting: s.chatbot.greeting }, credit: s.credit, demo: s.demo || null,
  };
}
