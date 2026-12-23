// Microsoft 365 adapter: an Excel workbook in OneDrive or SharePoint, one Excel table per tab,
// read and written through Microsoft Graph with an app registration (client credentials).
// Setup per client (done by the client's Microsoft 365 admin, or with them):
//   1. Upload "HOA data template.xlsx" to the client's SharePoint or OneDrive. Each tab already holds
//      an Excel table with the tab's name (Owners, Contacts, ...).
//   2. Register an app in Microsoft Entra ID. Give it the Microsoft Graph application permission
//      Sites.Selected (preferred, then grant it write access to that one site) or Files.ReadWrite.All,
//      and have the admin grant consent.
//   3. Put MS_TENANT_ID, MS_CLIENT_ID and MS_CLIENT_SECRET in environment variables (never in code or chat).
//   4. Put the workbook's driveId and itemId in clients/<client>/settings.json under data.microsoft.

const GRAPH = "https://graph.microsoft.com/v1.0";

export function createMicrosoftGraphAdapter({ driveId, itemId, tenantId, clientId, clientSecret, fetch: f = globalThis.fetch, now = () => Date.now() }) {
  if (!driveId || !itemId) throw new Error("Microsoft adapter: settings.data.microsoft.driveId and itemId are required");
  if (!tenantId || !clientId || !clientSecret) throw new Error("Microsoft adapter: MS_TENANT_ID, MS_CLIENT_ID and MS_CLIENT_SECRET are required");
  let token = null, tokenExp = 0;
  const base = `${GRAPH}/drives/${encodeURIComponent(driveId)}/items/${encodeURIComponent(itemId)}/workbook`;

  async function getToken() {
    if (token && now() < tokenExp - 60_000) return token;
    const r = await f(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }).toString(),
    });
    const j = await r.json();
    if (!r.ok) throw new Error("Microsoft sign-in failed: " + (j.error_description || j.error || r.status));
    token = j.access_token; tokenExp = now() + (j.expires_in || 3600) * 1000;
    return token;
  }
  async function call(method, path, body, { allow404 = false } = {}) {
    const r = await f(base + path, {
      method,
      headers: { authorization: "Bearer " + (await getToken()), "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (allow404 && r.status === 404) return null;
    if (r.status === 204) return {};
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error("Microsoft Graph error: " + ((j.error && j.error.message) || r.status)); e.status = r.status; throw e; }
    return j;
  }
  const t = (name) => `/tables/${encodeURIComponent(name)}`;
  const colLetter = (n) => { let s = ""; n += 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const toStr = (v) => (v === null || v === undefined ? "" : typeof v === "boolean" ? (v ? "TRUE" : "FALSE") : v);

  return {
    kind: "microsoft",
    async ensureTable(name, headers) {
      const have = await call("GET", t(name) + "/headerRowRange?$select=values", null, { allow404: true });
      if (have) {
        const cur = (have.values && have.values[0]) || [];
        for (const h of headers.filter((x) => !cur.includes(x))) await call("POST", t(name) + "/columns", { name: h });
        return;
      }
      const ws = await call("GET", `/worksheets/${encodeURIComponent(name)}`, null, { allow404: true });
      if (!ws) await call("POST", "/worksheets/add", { name });
      const address = `A1:${colLetter(headers.length - 1)}1`;
      await call("PATCH", `/worksheets/${encodeURIComponent(name)}/range(address='${address}')`, { values: [headers] });
      const tab = await call("POST", `/worksheets/${encodeURIComponent(name)}/tables/add`, { address, hasHeaders: true });
      await call("PATCH", `/tables/${encodeURIComponent(tab.id)}`, { name });
    },
    async readTable(name) {
      const h = await call("GET", t(name) + "/headerRowRange?$select=values");
      const rows = await call("GET", t(name) + "/rows?$select=index,values");
      return {
        headers: ((h.values && h.values[0]) || []).map(String),
        rows: (rows.value || []).map((r) => ({ i: r.index, cells: (r.values[0] || []).map(toStr) })),
      };
    },
    async appendRows(name, rows) {
      await call("POST", t(name) + "/rows", { index: null, values: rows });
    },
    async updateRow(name, i, cells) {
      await call("PATCH", t(name) + `/rows/itemAt(index=${Number(i)})`, { values: [cells] });
    },
    async deleteRow(name, i) {
      await call("DELETE", t(name) + `/rows/itemAt(index=${Number(i)})`);
    },
  };
}
