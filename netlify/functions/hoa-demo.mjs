// API for the public HOA demo at /demo/. Made-up data only, kept in Netlify Blobs.
import { getStore } from "@netlify/blobs";
import { settingsFrom } from "../../hoa-suite/lib/settings.mjs";
import demoSettings from "../../hoa-suite/clients/demo/settings.json" with { type: "json" };
import { createApp, fileHeaders } from "../../hoa-suite/server/app.mjs";
import { demoSeed } from "../../hoa-suite/clients/demo/seed.mjs";
import { readRequest, toResponse } from "../../hoa-suite/lib/http.mjs";

let app = null;
let voteStore = null;

// NovaBallot makes a few hundred small reads and writes when it first creates the sample elections.
// One at a time that can pass Netlify's 10-second limit, so during a request reads are remembered and
// other writes are held, then all written together at the end of the request. A write that must be the
// first (one ballot or proxy per home) goes straight to the store.
function bufferedStore(votes) {
  let cache = new Map(), pending = new Map(), gone = new Set();
  const s = {
    begin() { cache = new Map(); pending = new Map(); gone = new Set(); },
    async get(k) {
      if (pending.has(k)) return pending.get(k).v;
      if (gone.has(k)) return null;
      if (!cache.has(k)) cache.set(k, await votes.get(k, { type: "json" }));
      return cache.get(k);
    },
    async put(k, v, o = {}) {
      if (o.onlyIfNew) {
        // Written at once, so two ballots for one home arriving together can't both count.
        if (pending.has(k)) return false;
        if (gone.has(k)) { await votes.delete(k); gone.delete(k); cache.set(k, null); }
        else if (cache.has(k) && cache.get(k) != null) return false;
        const r = await votes.setJSON(k, v, { onlyIfNew: true });
        if (r && r.modified) { cache.set(k, v); gone.delete(k); return true; }
        return false;
      }
      pending.set(k, { v }); gone.delete(k);
      return true;
    },
    async del(k) { pending.delete(k); gone.add(k); },
    async list(prefix) {
      const { blobs } = await votes.list({ prefix });
      const keys = new Set(blobs.map((b) => b.key));
      for (const k of pending.keys()) if (k.startsWith(prefix)) keys.add(k);
      for (const k of gone) keys.delete(k);
      return [...keys];
    },
    async flush() {
      const jobs = [...[...gone].map((k) => () => votes.delete(k)), ...[...pending].map(([k, p]) => () => votes.setJSON(k, p.v))];
      for (let i = 0; i < jobs.length; i += 25) await Promise.all(jobs.slice(i, i + 25).map((j) => j()));
      s.begin();
    },
  };
  return s;
}
function getApp() {
  if (app) return app;
  const settings = settingsFrom(demoSettings);
  const data = getStore({ name: "hoa-demo-data", consistency: "strong" });
  const votes = getStore({ name: "hoa-demo-votes", consistency: "strong" });
  voteStore = bufferedStore(votes);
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
  voteStore.begin();
  const r = await readRequest(req, { publicUrl: process.env.PUBLIC_URL });
  const out = await a.handle(r.method, r.path, r.body, r.headers, r.raw);
  await voteStore.flush();
  return toResponse(out, fileHeaders);
};

export const config = { path: "/demo/api/*" };
