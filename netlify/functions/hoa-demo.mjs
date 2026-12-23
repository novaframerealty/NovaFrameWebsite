// API for the public HOA demo at /demo/. Made-up data only, kept in Netlify Blobs.
import { getStore } from "@netlify/blobs";
import { settingsFrom } from "../../hoa-suite/lib/settings.mjs";
import demoSettings from "../../hoa-suite/clients/demo/settings.json" with { type: "json" };
import { createApp, fileHeaders } from "../../hoa-suite/server/app.mjs";
import { demoSeed } from "../../hoa-suite/clients/demo/seed.mjs";

let app = null;
function getApp() {
  if (app) return app;
  const settings = settingsFrom(demoSettings);
  const data = getStore({ name: "hoa-demo-data", consistency: "strong" });
  const votes = getStore({ name: "hoa-demo-votes", consistency: "strong" });
  const voteStore = {
    get: (k) => votes.get(k, { type: "json" }),
    async put(k, v, o = {}) { const r = await votes.setJSON(k, v, o.onlyIfNew ? { onlyIfNew: true } : {}); return o.onlyIfNew ? !!r.modified : true; },
    del: (k) => votes.delete(k),
    async list(prefix) { const { blobs } = await votes.list({ prefix }); return blobs.map((b) => b.key); },
  };
  // The demo never sends email or texts and never uses a client's data file.
  const env = { DATA_ADAPTER: "blobs", SEND_MODE: "outbox" };
  app = createApp({ settings, env, blobStore: data, voteStore, mockSeed: demoSeed() });
  return app;
}

export default async (req) => {
  const a = getApp();
  const url = new URL(req.url);
  let body = {};
  if (req.method === "POST") { try { body = await req.json(); } catch { body = {}; } }
  const headers = { "x-staff-key": req.headers.get("x-staff-key") || "", "x-admin-pin": req.headers.get("x-admin-pin") || "" };
  const out = await a.handle(req.method, url.pathname, body, headers);
  if (out.file) return new Response(out.file.bytes, { status: 200, headers: fileHeaders(out.file) });
  const { status, json } = out;
  return new Response(JSON.stringify(json), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
};

export const config = { path: "/demo/api/*" };
