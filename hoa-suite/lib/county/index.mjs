// Picks the county data source for a property's county.
import { createCollinSource } from "./collin.mjs";
import { createDallasSource } from "./dallas.mjs";
import { createDemoCountySource } from "./demo.mjs";

export const COUNTIES = ["collin", "dallas"];

export function createCountySources(settings, env = process.env, { fetch, listOwners, demoRound, dallasArchive } = {}) {
  const cfg = settings.county || {};
  const out = {};
  for (const county of COUNTIES) {
    if (cfg.demo) out[county] = createDemoCountySource(county, { listOwners, round: demoRound });
    else if (county === "collin") out.collin = createCollinSource(cfg.collin || {}, env, { fetch });
    else out.dallas = createDallasSource(cfg.dallas || {}, env, { fetch, openArchive: dallasArchive });
  }
  return out;
}
