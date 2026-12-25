// API for the public HOA demo at /demo/. Made-up data only, kept in Netlify Blobs.
import { getStore } from "@netlify/blobs";
import { settingsFrom } from "../../hoa-suite/lib/settings.mjs";
import demoSettings from "../../hoa-suite/clients/demo/settings.json" with { type: "json" };
import { createApp, fileHeaders } from "../../hoa-suite/server/app.mjs";
import { demoSeed } from "../../hoa-suite/clients/demo/seed.mjs";
import { readRequest, toResponse } from "../../hoa-suite/lib/http.mjs";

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
  // The demo never uses a client's data file. It sends real texts and emails only when SEND_MODE=live is set
  // in Netlify, and then only to the test contact (TEST_CONTACT_EMAIL, TEST_CONTACT_PHONE), at most SEND_DAILY_LIMIT a day.
  const p = process.env;
  const live = p.SEND_MODE === "live" && !!(p.TEST_CONTACT_EMAIL || p.TEST_CONTACT_PHONE);
  const env = {
    DATA_ADAPTER: "blobs", SEND_MODE: live ? "live" : "outbox", TEST_CONTACT_ONLY: "yes",
    TEST_CONTACT_EMAIL: p.TEST_CONTACT_EMAIL || "", TEST_CONTACT_PHONE: p.TEST_CONTACT_PHONE || "", SEND_DAILY_LIMIT: p.SEND_DAILY_LIMIT || "30",
    RESEND_API_KEY: p.RESEND_API_KEY || "", EMAIL_FROM: p.EMAIL_FROM || "", EMAIL_REPLY_TO: p.EMAIL_REPLY_TO || "", RESEND_WEBHOOK_SECRET: p.RESEND_WEBHOOK_SECRET || "",
    TWILIO_ACCOUNT_SID: p.TWILIO_ACCOUNT_SID || "", TWILIO_AUTH_TOKEN: p.TWILIO_AUTH_TOKEN || "", TWILIO_FROM: p.TWILIO_FROM || "",
    PUBLIC_URL: p.PUBLIC_URL || "",
  };
  app = createApp({ settings, env, blobStore: data, voteStore, mockSeed: demoSeed() });
  return app;
}

export default async (req) => {
  const a = getApp();
  const r = await readRequest(req, { publicUrl: process.env.PUBLIC_URL });
  return toResponse(await a.handle(r.method, r.path, r.body, r.headers, r.raw), fileHeaders);
};

export const config = { path: "/demo/api/*" };
