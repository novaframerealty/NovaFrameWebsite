// Runs the county sync for one client outside a browser request: from the scheduled Netlify Function,
// the background function, or the command line. Real runs need COUNTY_SYNC=on and county.enabled in settings.
import { loadSettings } from "../settings.mjs";
import { createDataSource } from "../data/index.mjs";
import { createOutbox } from "../../modules/outbox.mjs";
import { createCounty } from "../../modules/county.mjs";
import { demoSeed } from "../../clients/demo/seed.mjs";

export function countySyncAllowed(settings, env = process.env) {
  if (env.COUNTY_SYNC !== "on") return "COUNTY_SYNC is not on in the environment.";
  if (!settings.county || !settings.county.enabled) return `county.enabled is false in clients/${settings.id}/settings.json.`;
  return "";
}

// Collin every day; Dallas on its weekday (0 = Sunday, 1 = Monday), in the community's time zone.
export function countiesDue(settings, now = new Date()) {
  const day = new Intl.DateTimeFormat("en-US", { timeZone: settings.timeZone || "America/Chicago", weekday: "short" }).format(now);
  const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(day);
  const out = ["collin"];
  if (wd === Number(settings.county.dallas.weekday ?? 1)) out.push("dallas");
  return out;
}

export async function runCountySync({ clientId = process.env.CLIENT_ID || "demo", counties, dryRun = false, env = process.env, settings: given, blobStore } = {}) {
  const settings = given || loadSettings(clientId);
  if (!dryRun) { const why = countySyncAllowed(settings, env); if (why) return { skipped: why }; }
  const tables = createDataSource(settings, env, { blobStore, mockSeed: settings.id === "demo" ? demoSeed() : undefined });
  const outbox = createOutbox(tables, settings, env);
  return createCounty(tables, { settings, outbox, env }).sync({ counties, dryRun, by: "schedule" });
}

// A short summary for logs: counts and unit numbers, never owner names.
export function summarize(r) {
  if (r.skipped) return `County sync skipped: ${r.skipped}`;
  const lines = Object.entries(r.counties).map(([c, x]) => `${c}: ${x.error ? "FAILED " + x.error : `${x.properties} addresses, ${x.accounts} accounts found, ${x.linked} units linked, ${x.records} records, ${x.changes} changes, ${x.unmatchedAccounts.length} accounts with no roster unit`}`);
  if (r.newChanges.length) lines.push("To review: units " + [...new Set(r.newChanges.map((c) => c.unit))].join(", "));
  if (r.unlinkedUnits.length) lines.push(`${r.unlinkedUnits.length} roster units have no county account yet`);
  if (r.dryRun) lines.push(`Dry run, nothing saved. Would write ${r.preview.links.length} links, ${r.preview.records.length} records, ${r.preview.changes.length} changes.`);
  return lines.join("\n");
}
