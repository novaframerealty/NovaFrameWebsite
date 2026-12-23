// In-memory adapter for tests and the local demo. Optionally saves to a JSON file between runs.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function createMockAdapter({ file = null, seed = null } = {}) {
  let db = {};
  if (file && existsSync(file)) db = JSON.parse(readFileSync(file, "utf8"));
  else if (seed) db = structuredClone(seed);
  const save = () => {
    if (!file) return;
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(db));
  };
  const t = (name) => (db[name] ||= { headers: [], rows: [] });
  return {
    kind: "mock",
    async ensureTable(name, headers) {
      const x = t(name);
      if (!x.headers.length) x.headers = [...headers];
      else for (const h of headers) if (!x.headers.includes(h)) x.headers.push(h);
      save();
    },
    async readTable(name) {
      const x = t(name);
      return { headers: [...x.headers], rows: x.rows.map((cells, i) => ({ i, cells: [...cells] })) };
    },
    async appendRows(name, rows) { t(name).rows.push(...rows.map((r) => [...r])); save(); },
    async updateRow(name, i, cells) { t(name).rows[i] = [...cells]; save(); },
    async deleteRow(name, i) { t(name).rows.splice(i, 1); save(); },
    async reset() { db = seed ? structuredClone(seed) : {}; save(); },
    dump: () => structuredClone(db),
  };
}
