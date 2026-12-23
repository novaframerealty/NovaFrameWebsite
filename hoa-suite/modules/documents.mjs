// HOA Documents: declaration, bylaws, rules and regulations, policies.
// The Documents tab lists them; the files live in the client's documents folder (lib/files).
// Residents see current documents marked "residents". Staff add documents or replace a version.
// The chatbot searches the text of resident documents and names the document and section it used.
import { fail, clean, newId, nowIso, oneOf, HttpError } from "../lib/util.mjs";
import { MAX_FILE_BYTES } from "../lib/files/index.mjs";

export const DOC_TYPES = ["declaration", "bylaws", "rules", "policy", "architectural", "budget", "minutes", "form", "other"];
const ALLOWED_MIME = { "application/pdf": "pdf", "text/plain": "txt", "text/markdown": "md", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx", "image/png": "png", "image/jpeg": "jpg" };
const STOP = new Set("a an and are can do does for from have how i if in is it may my of on or our the to what when where which who will with you your about any there this that be not".split(" "));
const words = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
const stem = (w) => w.replace(/(ings|ing|ies|es|s)$/, "").slice(0, 6);

// Splits a document's text into sections at headings like "## Pets", "Section 3. Pets" or "Article IV".
export function sections(text) {
  const out = [];
  let cur = { heading: "", lines: [] };
  for (const line of String(text || "").split(/\r?\n/)) {
    const m = line.match(/^\s*(#{1,4}\s+.+|(section|article|rule)\s+[\divxlc.]+.*)$/i);
    if (m) { if (cur.lines.join("").trim() || cur.heading) out.push(cur); cur = { heading: line.replace(/^#+\s*/, "").trim(), lines: [] }; }
    else cur.lines.push(line);
  }
  if (cur.lines.join("").trim() || cur.heading) out.push(cur);
  return out.map((s) => ({ heading: s.heading, body: s.lines.join("\n").trim() })).filter((s) => s.body);
}

// Everyday words residents use, mapped to words the documents use.
const SYN = {
  dog: ["pet"], dogs: ["pet"], cat: ["pet"], cats: ["pet"], puppy: ["pet", "dog"], kitten: ["pet"], animal: ["pet"],
  car: ["vehicle", "parking"], cars: ["vehicle", "parking"], truck: ["vehicle", "parking"], visitor: ["parking", "guest"], tow: ["parking"], towed: ["parking"], park: ["parking"],
  heavy: ["weigh"], weight: ["weigh"], big: ["weigh"], lease: ["leasing", "tenant"], rent: ["leasing", "tenant"], renting: ["leasing"], tenant: ["leasing"], airbnb: ["short", "rental"],
  quiet: ["noise"], loud: ["noise"], party: ["noise"], paint: ["architectural", "change"], door: ["architectural"], patio: ["architectural"], fence: ["architectural"],
  vote: ["voting", "quorum"], election: ["voting", "meeting"], quorum: ["voting", "members"], proxy: ["voting", "proxies"], ballot: ["voting"], trash: ["recycling"], garbage: ["trash"], fine: ["fines", "violation"], dues: ["assessments"], fee: ["assessments"], fees: ["assessments"],
  swim: ["pool"], swimming: ["pool"], board: ["directors"],
};
export function searchDocs(docs, query, { limit = 2 } = {}) {
  const base = words(query);
  const q = [...new Set([...base, ...base.flatMap((w) => SYN[w] || [])].map(stem))];
  if (!q.length) return [];
  const secs = [];
  for (const d of docs) for (const sec of sections(d.text)) {
    const hw = new Set(words(sec.heading).map(stem));
    const bw = words(sec.body).map(stem);
    secs.push({ doc: d, section: sec, hw, bset: new Set(bw), all: new Set([...hw, ...bw]) });
  }
  // Rare words count more than common ones (a word in every section tells us little).
  const idf = (w) => Math.log(1 + secs.length / (1 + secs.filter((x) => x.all.has(w)).length));
  const hits = [];
  for (const x of secs) {
    let score = 0;
    for (const w of q) { const k = idf(w); if (x.hw.has(w)) score += 2 * k; if (x.bset.has(w)) score += k; }
    if (score >= 2.2) hits.push({ score, doc: x.doc, section: x.section });
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, limit);
}

// First sentence or two of a section, for the chatbot's answer.
export const excerpt = (body, max = 320) => {
  const t = body.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("; "));
  return (end > 80 ? cut.slice(0, end + 1) : cut + "…");
};

export function createDocuments(tables, { files, clock }) {
  const all = () => tables.list("Documents");
  const residentDocs = async () => (await all()).filter((d) => d.visibility === "residents" && d.status === "current");
  const publicView = (d) => ({ id: d.id, title: d.title, type: d.type, effective_date: d.effective_date, version: d.version, summary: d.summary, file_name: d.file_name || `${d.title}.txt`, hasFile: !!(d.file_ref || d.text) });

  async function storeFile(file) {
    if (!file || !file.base64) return { file_ref: "", file_name: "" };
    const mime = clean(file.mime, 120);
    if (!ALLOWED_MIME[mime]) fail(400, "Upload a PDF, Word, text or image file.", { field: "file" });
    const bytes = Buffer.from(String(file.base64), "base64");
    if (!bytes.length) fail(400, "The file is empty.", { field: "file" });
    if (bytes.length > MAX_FILE_BYTES) fail(400, "Files can be up to 4 MB.", { field: "file" });
    if (mime === "application/pdf" && bytes.subarray(0, 4).toString() !== "%PDF") fail(400, "That file isn't a PDF.", { field: "file" });
    const name = clean(file.name, 120) || "document." + ALLOWED_MIME[mime];
    let saved;
    try { saved = await files.put(name, bytes, mime); }
    catch (e) { throw new HttpError(503, "The documents folder isn't set up yet: " + e.message); }
    return { file_ref: saved.ref, file_name: name };
  }
  function fields(body) {
    const title = clean(body.title, 160);
    if (!title) fail(400, "Give the document a title.", { field: "title" });
    const eff = clean(body.effective_date, 10);
    if (eff && !/^\d{4}-\d{2}-\d{2}$/.test(eff)) fail(400, "Effective date must look like 2027-01-01.", { field: "effective_date" });
    const text = clean(body.text, 30000);
    return {
      title, type: oneOf(body.type || "rules", DOC_TYPES, "type"), effective_date: eff, version: clean(body.version, 40) || "1",
      visibility: oneOf(body.visibility || "residents", ["residents", "staff"], "visibility"), summary: clean(body.summary, 400), text,
    };
  }

  return {
    residentDocs,
    async listPublic() { return (await residentDocs()).map(publicView); },
    listAll: all,
    // Resident download: only current documents marked for residents.
    async download(id, { staff = false } = {}) {
      const d = await tables.get("Documents", id);
      if (!d || (!staff && (d.visibility !== "residents" || d.status !== "current"))) fail(404, "Document not found.");
      if (d.file_ref) {
        let f = null;
        try { f = await files.get(d.file_ref); } catch { f = null; }
        if (f) return { name: d.file_name || d.title, mime: f.mime, bytes: f.bytes };
      }
      if (d.text) return { name: (d.title || "document") + ".txt", mime: "text/plain; charset=utf-8", bytes: Buffer.from(d.text) };
      fail(404, "This document has no file yet.");
    },
    async add(body, by = "staff") {
      const f = fields(body);
      const stored = await storeFile(body.file);
      if (!stored.file_ref && !f.text) fail(400, "Add a file or paste the document's text.", { field: "file" });
      const d = { id: newId("doc"), ...f, status: "current", ...stored, added_at: nowIso(clock), added_by: clean(by, 60) };
      await tables.insert("Documents", d);
      return d;
    },
    // A new version replaces the old one: the old row is kept as superseded.
    async replace(id, body, by = "staff") {
      const old = await tables.get("Documents", id);
      if (!old) fail(404, "Document not found.");
      if (old.status === "superseded") fail(409, "That version was already replaced.");
      const merged = { title: old.title, type: old.type, visibility: old.visibility, summary: old.summary, ...Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined && v !== "")) };
      if (!merged.text && !(body.file && body.file.base64)) merged.text = old.text;
      const d = await this.add({ ...merged, file: body.file }, by);
      await tables.update("Documents", old.id, { status: "superseded" });
      return d;
    },
    async setVisibility(id, visibility) { return tables.update("Documents", id, { visibility: oneOf(visibility, ["residents", "staff"], "visibility") }); },
    async search(query) { return searchDocs(await residentDocs(), query); },
  };
}
