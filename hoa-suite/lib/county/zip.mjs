// Reads files out of a .zip on disk without loading the whole archive into memory.
// Dallas CAD ships its data as large zips of CSV files; we only read the two or three files we need.
import { open } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createInflateRaw } from "node:zlib";
import { Readable } from "node:stream";

export async function openZip(path) {
  const fh = await open(path, "r");
  const { size } = await fh.stat();
  const tailLen = Math.min(size, 65557);
  const tail = Buffer.alloc(tailLen);
  await fh.read(tail, 0, tailLen, size - tailLen);
  let eocd = -1;
  for (let i = tailLen - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) { await fh.close(); throw new Error("That file isn't a zip archive (no end record)."); }
  let count = tail.readUInt16LE(eocd + 10);
  let cdSize = tail.readUInt32LE(eocd + 12);
  let cdOff = tail.readUInt32LE(eocd + 16);
  // Zip64: archives over 4 GB or with more than 65,535 files.
  if (cdOff === 0xffffffff || count === 0xffff) {
    const loc = eocd - 20;
    if (loc < 0 || tail.readUInt32LE(loc) !== 0x07064b50) { await fh.close(); throw new Error("Zip64 archive without a locator."); }
    const z64Off = Number(tail.readBigUInt64LE(loc + 8));
    const z = Buffer.alloc(56);
    await fh.read(z, 0, 56, z64Off);
    count = Number(z.readBigUInt64LE(32)); cdSize = Number(z.readBigUInt64LE(40)); cdOff = Number(z.readBigUInt64LE(48));
  }
  const cd = Buffer.alloc(cdSize);
  await fh.read(cd, 0, cdSize, cdOff);
  const entries = [];
  let p = 0;
  for (let n = 0; n < count && p < cd.length; n++) {
    if (cd.readUInt32LE(p) !== 0x02014b50) break;
    const method = cd.readUInt16LE(p + 10);
    let csize = cd.readUInt32LE(p + 20), usize = cd.readUInt32LE(p + 24);
    const nameLen = cd.readUInt16LE(p + 28), extraLen = cd.readUInt16LE(p + 30), commentLen = cd.readUInt16LE(p + 32);
    let localOff = cd.readUInt32LE(p + 42);
    const name = cd.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    const extra = cd.subarray(p + 46 + nameLen, p + 46 + nameLen + extraLen);
    for (let q = 0; q + 4 <= extra.length;) {
      const id = extra.readUInt16LE(q), len = extra.readUInt16LE(q + 2);
      if (id === 0x0001) {
        let r = q + 4;
        if (usize === 0xffffffff) { usize = Number(extra.readBigUInt64LE(r)); r += 8; }
        if (csize === 0xffffffff) { csize = Number(extra.readBigUInt64LE(r)); r += 8; }
        if (localOff === 0xffffffff) { localOff = Number(extra.readBigUInt64LE(r)); r += 8; }
      }
      q += 4 + len;
    }
    entries.push({ name, method, csize, usize, localOff });
    p += 46 + nameLen + extraLen + commentLen;
  }

  // Find a file by its name, ignoring folders and upper or lower case.
  const find = (name) => entries.find((e) => e.name.split("/").pop().toUpperCase() === String(name).toUpperCase()) || null;

  async function stream(entryOrName) {
    const e = typeof entryOrName === "string" ? find(entryOrName) : entryOrName;
    if (!e) throw new Error(`The zip has no file named ${entryOrName}.`);
    const lh = Buffer.alloc(30);
    await fh.read(lh, 0, 30, e.localOff);
    if (lh.readUInt32LE(0) !== 0x04034b50) throw new Error(`Bad local header for ${e.name}.`);
    const start = e.localOff + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
    if (e.csize === 0) return Readable.from([]);
    const raw = createReadStream(path, { start, end: start + e.csize - 1 });
    if (e.method === 0) return raw;
    if (e.method === 8) return raw.pipe(createInflateRaw());
    throw new Error(`${e.name} uses zip compression method ${e.method}, which this reader doesn't handle.`);
  }
  return { entries, find, stream, close: () => fh.close() };
}
