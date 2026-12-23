// Netlify Blobs adapter, for the public demo. Each tab is kept as one JSON blob.
// Good for a demo with light traffic; real clients use their own Google or Microsoft 365 data file.
export function createBlobsAdapter(store, { seed = null, prefix = "table/" } = {}) {
  const key = (name) => prefix + name;
  async function load(name) {
    let t = await store.get(key(name), { type: "json" });
    if (!t && seed && seed[name]) { t = structuredClone(seed[name]); await store.setJSON(key(name), t); }
    return t || { headers: [], rows: [] };
  }
  const save = (name, t) => store.setJSON(key(name), t);
  return {
    kind: "blobs",
    async ensureTable(name, headers) {
      const t = await load(name);
      const next = [...t.headers, ...headers.filter((h) => !t.headers.includes(h))];
      if (next.length !== t.headers.length) { t.headers = next; await save(name, t); }
    },
    async readTable(name) { const t = await load(name); return { headers: t.headers, rows: t.rows.map((cells, i) => ({ i, cells })) }; },
    async appendRows(name, rows) { const t = await load(name); t.rows.push(...rows); await save(name, t); },
    async updateRow(name, i, cells) { const t = await load(name); t.rows[i] = cells; await save(name, t); },
    async deleteRow(name, i) { const t = await load(name); t.rows.splice(i, 1); await save(name, t); },
    async reset() {
      const { blobs } = await store.list({ prefix });
      for (const b of blobs) await store.delete(b.key);
    },
  };
}
