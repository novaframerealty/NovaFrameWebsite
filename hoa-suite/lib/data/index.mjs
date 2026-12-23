// Picks the data adapter for a client from its settings and the environment.
//   settings.data.adapter: "mock" | "google" | "microsoft"   (env DATA_ADAPTER overrides)
// Secrets come only from environment variables.

import { createTables } from "./tables.mjs";
import { createMockAdapter } from "./mock.mjs";
import { createGoogleSheetsAdapter } from "./google-sheets.mjs";
import { createMicrosoftGraphAdapter } from "./microsoft-graph.mjs";
import { createBlobsAdapter } from "./netlify-blobs.mjs";

export function createDataSource(settings, env = process.env, { fetch, mockFile, mockSeed, blobStore } = {}) {
  const kind = (env.DATA_ADAPTER || (settings.data && settings.data.adapter) || "mock").toLowerCase();
  let adapter;
  if (kind === "google") {
    adapter = createGoogleSheetsAdapter({
      spreadsheetId: settings.data.google && settings.data.google.spreadsheetId,
      serviceAccount: env.GOOGLE_SERVICE_ACCOUNT_JSON,
      fetch,
    });
  } else if (kind === "microsoft") {
    const m = settings.data.microsoft || {};
    adapter = createMicrosoftGraphAdapter({
      driveId: m.driveId, itemId: m.itemId,
      tenantId: env.MS_TENANT_ID, clientId: env.MS_CLIENT_ID, clientSecret: env.MS_CLIENT_SECRET,
      fetch,
    });
  } else if (kind === "blobs") {
    if (!blobStore) throw new Error("The blobs adapter needs a Netlify Blobs store (it only runs on Netlify).");
    adapter = createBlobsAdapter(blobStore, { seed: mockSeed || null });
  } else if (kind === "mock") {
    adapter = createMockAdapter({ file: mockFile || null, seed: mockSeed || null });
  } else {
    throw new Error(`Unknown data adapter "${kind}". Use mock, blobs, google or microsoft.`);
  }
  // Short read cache for the live adapters so one page load doesn't read a tab many times.
  return createTables(adapter, { cacheMs: kind === "google" || kind === "microsoft" ? 3000 : 0 });
}

// A key-value store on the Store tab, in the shape the NovaBallot core expects.
// For a live election prefer VOTE_STORE=blobs (Netlify Blobs), which makes "one vote per unit" atomic
// across servers. The table store is atomic only inside one server process.
export function tableKvStore(tables) {
  return {
    async get(k) { const r = await tables.get("Store", k); return r && r.value ? JSON.parse(r.value) : null; },
    async put(k, v, opts = {}) {
      const value = JSON.stringify(v);
      if (opts.onlyIfNew) {
        try { await tables.insert("Store", { key: k, value }); return true; }
        catch (e) { if (e.status === 409) return false; throw e; }
      }
      await tables.upsert("Store", { key: k, value });
      return true;
    },
    async del(k) { await tables.remove("Store", k); },
    async list(prefix) { return (await tables.list("Store")).map((r) => r.key).filter((k) => k.startsWith(prefix)); },
    async entries(prefix) {
      return (await tables.list("Store")).filter((r) => r.key.startsWith(prefix)).map((r) => ({ k: r.key, v: JSON.parse(r.value) }));
    },
  };
}

// Plain in-memory key-value store (tests, local demo).
export function memoryKvStore() {
  const m = new Map();
  return {
    get: async (k) => (m.has(k) ? JSON.parse(m.get(k)) : null),
    put: async (k, v, o = {}) => { if (o.onlyIfNew && m.has(k)) return false; m.set(k, JSON.stringify(v)); return true; },
    del: async (k) => { m.delete(k); },
    list: async (p) => [...m.keys()].filter((k) => k.startsWith(p)),
  };
}
