// A small streaming CSV reader: quoted fields, doubled quotes, commas and line breaks inside quotes.
// rows(stream) yields objects keyed by the header row (header names trimmed and upper-cased).

export const csvRecords = async function* (stream) {
  let field = "", rec = [], inQ = false, pendingQuote = false;
  const dec = new TextDecoder("utf-8");
  for await (const chunk of stream) {
    const text = typeof chunk === "string" ? chunk : dec.decode(chunk, { stream: true });
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (pendingQuote) {
        pendingQuote = false;
        if (ch === '"') { field += '"'; continue; }
        inQ = false;
      }
      if (inQ) { if (ch === '"') pendingQuote = true; else field += ch; continue; }
      if (ch === '"' && field === "") { inQ = true; continue; }
      if (ch === ",") { rec.push(field); field = ""; continue; }
      if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        rec.push(field); field = "";
        if (!(rec.length === 1 && rec[0] === "")) yield rec;
        rec = [];
        continue;
      }
      field += ch;
    }
  }
  if (field !== "" || rec.length) { rec.push(field); yield rec; }
};

export const csvRows = async function* (stream) {
  let headers = null;
  for await (const rec of csvRecords(stream)) {
    if (!headers) { headers = rec.map((h, i) => (i === 0 ? h.replace(/^\uFEFF/, "") : h).trim().toUpperCase()); continue; }
    const o = {};
    headers.forEach((h, i) => { o[h] = (rec[i] ?? "").trim(); });
    yield o;
  }
};

// Headers only, for checking a file has the columns we expect.
export async function csvHeaders(stream) {
  for await (const rec of csvRecords(stream)) return rec.map((h, i) => (i === 0 ? h.replace(/^\uFEFF/, "") : h).trim().toUpperCase());
  return [];
}
