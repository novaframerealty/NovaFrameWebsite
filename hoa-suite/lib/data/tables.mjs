// The table layer every module uses. It works the same on any adapter.
// An adapter only has to implement five plain operations on a named table:
//   ensureTable(name, headers)
//   readTable(name)            -> { headers: [..], rows: [{ i, cells: [..] }] }   (i = 0-based data row position)
//   appendRows(name, rows)     -> rows is [[cells]]
//   updateRow(name, i, cells)
//   deleteRow(name, i)
// Rows are found by the table's key column (see schema.mjs).

import { SCHEMA, TABLES, headersOf, toCells, fromCells, isExampleKey } from "./schema.mjs";

export class DataError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function createTables(adapter, { cacheMs = 0 } = {}) {
  // One lock per table so a read-check-write (like "only one ballot per unit") can't interleave inside this process.
  const locks = new Map();
  const cache = new Map();
  async function withLock(table, fn) {
    const prev = locks.get(table) || Promise.resolve();
    let release;
    const next = new Promise((r) => (release = r));
    locks.set(table, prev.then(() => next));
    await prev;
    try { return await fn(); } finally { release(); }
  }
  const check = (t) => { if (!SCHEMA[t]) throw new DataError(500, `Unknown table "${t}"`); };

  async function load(table) {
    check(table);
    const hit = cache.get(table);
    if (cacheMs && hit && Date.now() - hit.at < cacheMs) return hit.data;
    const raw = await adapter.readTable(table);
    const headers = raw.headers && raw.headers.length ? raw.headers : headersOf(table);
    const keyCol = SCHEMA[table].key;
    const rows = raw.rows
      .filter((r) => r.cells.some((c) => String(c ?? "").trim() !== ""))
      .map((r) => ({ i: r.i, obj: fromCells(table, headers, r.cells) }))
      .filter((r) => String(r.obj[keyCol] ?? "").trim() !== "" && !isExampleKey(r.obj[keyCol]));
    const data = { headers, rows };
    if (cacheMs) cache.set(table, { at: Date.now(), data });
    return data;
  }
  const forget = (t) => cache.delete(t);

  // Write cells in the client's own column order, so a client can reorder or add columns.
  function cellsFor(table, headers, obj) {
    const std = headersOf(table);
    const byName = Object.fromEntries(std.map((h, idx) => [h, toCells(table, obj)[idx]]));
    return headers.map((h) => (String(h).trim() in byName ? byName[String(h).trim()] : ""));
  }

  return {
    adapter,
    async setup() { for (const t of TABLES) await adapter.ensureTable(t, headersOf(t)); },
    async list(table, filter) {
      const { rows } = await load(table);
      const all = rows.map((r) => r.obj);
      return filter ? all.filter(filter) : all;
    },
    async get(table, id) {
      const keyCol = SCHEMA[table].key;
      const { rows } = await load(table);
      const r = rows.find((x) => String(x.obj[keyCol]) === String(id));
      return r ? r.obj : null;
    },
    // insert fails with 409 if the key is already there (used for "one per unit" rules)
    async insert(table, obj) {
      return withLock(table, async () => {
        forget(table);
        const keyCol = SCHEMA[table].key;
        if (!obj[keyCol]) throw new DataError(400, `Missing ${keyCol} for ${table}`);
        const { headers, rows } = await load(table);
        if (rows.some((r) => String(r.obj[keyCol]) === String(obj[keyCol]))) throw new DataError(409, `${table} already has ${obj[keyCol]}`);
        await adapter.appendRows(table, [cellsFor(table, headers, obj)]);
        forget(table);
        return obj;
      });
    },
    async insertMany(table, objs) {
      return withLock(table, async () => {
        forget(table);
        const { headers } = await load(table);
        if (objs.length) await adapter.appendRows(table, objs.map((o) => cellsFor(table, headers, o)));
        forget(table);
        return objs.length;
      });
    },
    async update(table, id, patch) {
      return withLock(table, async () => {
        forget(table);
        const keyCol = SCHEMA[table].key;
        const { headers, rows } = await load(table);
        const r = rows.find((x) => String(x.obj[keyCol]) === String(id));
        if (!r) throw new DataError(404, `${table} has no ${id}`);
        const next = { ...r.obj, ...patch, [keyCol]: r.obj[keyCol] };
        await adapter.updateRow(table, r.i, cellsFor(table, headers, next));
        forget(table);
        return next;
      });
    },
    async upsert(table, obj) {
      const keyCol = SCHEMA[table].key;
      return (await this.get(table, obj[keyCol])) ? this.update(table, obj[keyCol], obj) : this.insert(table, obj);
    },
    // Many rows at once with one read: changed rows are rewritten, unchanged rows are left alone,
    // new rows go in with one append. Used by the county sync so a daily run stays inside API limits.
    async upsertMany(table, objs) {
      return withLock(table, async () => {
        forget(table);
        const keyCol = SCHEMA[table].key;
        const { headers, rows } = await load(table);
        const byKey = new Map(rows.map((r) => [String(r.obj[keyCol]), r]));
        const add = [];
        let updated = 0, unchanged = 0;
        for (const o of objs) {
          const r = byKey.get(String(o[keyCol]));
          if (!r) { add.push(cellsFor(table, headers, o)); continue; }
          const next = { ...r.obj, ...o };
          const a = cellsFor(table, headers, r.obj), b = cellsFor(table, headers, next);
          if (a.every((x, i) => String(x) === String(b[i]))) { unchanged++; continue; }
          await adapter.updateRow(table, r.i, b);
          updated++;
        }
        if (add.length) await adapter.appendRows(table, add);
        forget(table);
        return { added: add.length, updated, unchanged };
      });
    },
    async remove(table, id) {
      return withLock(table, async () => {
        forget(table);
        const keyCol = SCHEMA[table].key;
        const { rows } = await load(table);
        const r = rows.find((x) => String(x.obj[keyCol]) === String(id));
        if (!r) return false;
        await adapter.deleteRow(table, r.i);
        forget(table);
        return true;
      });
    },
  };
}
