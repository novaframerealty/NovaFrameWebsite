// Google Sheets adapter. Uses a Google Cloud service account (no packages needed).
// Setup per client:
//   1. In the client's Google Cloud project, create a service account and a JSON key.
//      Put the whole key in the env var GOOGLE_SERVICE_ACCOUNT_JSON (never in code or chat).
//   2. Share the client's data Sheet with the service account's email as Editor.
//   3. Put the Sheet's id in clients/<client>/settings.json under data.google.spreadsheetId.
// Values are written RAW, so anything a resident types (even text starting with =) is stored as plain text.

import { createSign } from "node:crypto";

const SCOPE = "https://www.googleapis.com/auth/spreadsheets";
const API = "https://sheets.googleapis.com/v4/spreadsheets";

const b64url = (b) => Buffer.from(b).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
export const colLetter = (n) => { let s = ""; n += 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const q = (tab) => `'${String(tab).replace(/'/g, "''")}'`;

export function createGoogleSheetsAdapter({ spreadsheetId, serviceAccount, fetch: f = globalThis.fetch, now = () => Date.now() }) {
  if (!spreadsheetId) throw new Error("Google adapter: settings.data.google.spreadsheetId is missing");
  const sa = typeof serviceAccount === "string" ? JSON.parse(serviceAccount) : serviceAccount;
  if (!sa || !sa.client_email || !sa.private_key) throw new Error("Google adapter: GOOGLE_SERVICE_ACCOUNT_JSON is missing or incomplete");
  let token = null, tokenExp = 0, sheetIds = null;

  async function getToken() {
    if (token && now() < tokenExp - 60_000) return token;
    const iat = Math.floor(now() / 1000);
    const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claim = b64url(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: "https://oauth2.googleapis.com/token", iat, exp: iat + 3600 }));
    const signer = createSign("RSA-SHA256");
    signer.update(`${header}.${claim}`);
    const jwt = `${header}.${claim}.${b64url(signer.sign(sa.private_key))}`;
    const r = await f("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }).toString(),
    });
    const j = await r.json();
    if (!r.ok) throw new Error("Google sign-in failed: " + (j.error_description || j.error || r.status));
    token = j.access_token; tokenExp = now() + (j.expires_in || 3600) * 1000;
    return token;
  }
  async function call(method, path, body) {
    const r = await f(API + "/" + spreadsheetId + path, {
      method,
      headers: { authorization: "Bearer " + (await getToken()), "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error("Google Sheets error: " + ((j.error && j.error.message) || r.status)); e.status = r.status; throw e; }
    return j;
  }
  async function tabs(force = false) {
    if (sheetIds && !force) return sheetIds;
    const j = await call("GET", "?fields=sheets.properties(sheetId,title)");
    sheetIds = Object.fromEntries((j.sheets || []).map((s) => [s.properties.title, s.properties.sheetId]));
    return sheetIds;
  }

  return {
    kind: "google",
    async ensureTable(name, headers) {
      if (!((await tabs()) [name] !== undefined)) {
        await call("POST", ":batchUpdate", { requests: [{ addSheet: { properties: { title: name, gridProperties: { frozenRowCount: 1 } } } }] });
        await tabs(true);
      }
      const cur = await call("GET", `/values/${encodeURIComponent(q(name) + "!1:1")}`);
      const have = (cur.values && cur.values[0]) || [];
      const next = [...have, ...headers.filter((h) => !have.includes(h))];
      if (next.length !== have.length)
        await call("PUT", `/values/${encodeURIComponent(q(name) + "!A1")}?valueInputOption=RAW`, { values: [next] });
    },
    async readTable(name) {
      const j = await call("GET", `/values/${encodeURIComponent(q(name))}?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING`);
      const vals = j.values || [];
      return { headers: (vals[0] || []).map(String), rows: vals.slice(1).map((cells, i) => ({ i, cells })) };
    },
    async appendRows(name, rows) {
      await call("POST", `/values/${encodeURIComponent(q(name) + "!A1")}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: rows });
    },
    async updateRow(name, i, cells) {
      const row = i + 2; // header is row 1
      await call("PUT", `/values/${encodeURIComponent(`${q(name)}!A${row}:${colLetter(cells.length - 1)}${row}`)}?valueInputOption=RAW`, { values: [cells] });
    },
    async deleteRow(name, i) {
      const id = (await tabs())[name];
      await call("POST", ":batchUpdate", { requests: [{ deleteDimension: { range: { sheetId: id, dimension: "ROWS", startIndex: i + 1, endIndex: i + 2 } } }] });
    },
  };
}
