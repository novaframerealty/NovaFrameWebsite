// Where document files (declaration, bylaws, rules, policies) are kept for each client:
//   google:    a folder in the client's Google Drive, shared with the service account as Editor
//              (settings.data.google.documentsFolderId)
//   microsoft: a folder in the client's SharePoint or OneDrive (settings.data.microsoft.documentsFolderId,
//              in the same drive as the data workbook)
//   blobs / memory: the public demo and tests
// Every store: put(name, bytes, mime) -> { ref, url }, get(ref) -> { bytes, mime } | null
import { googleTokenSource, microsoftTokenSource } from "../auth.mjs";
import { randomBytes } from "node:crypto";

export const MAX_FILE_BYTES = 4 * 1024 * 1024;
const safeName = (n) => String(n || "document").replace(/[^\w.\- ]+/g, "_").slice(0, 120);

export function memoryFileStore() {
  const m = new Map();
  return {
    kind: "memory",
    async put(name, bytes, mime) { const ref = "mem:" + randomBytes(6).toString("hex") + ":" + safeName(name); m.set(ref, { bytes: Buffer.from(bytes), mime }); return { ref, url: "" }; },
    async get(ref) { return m.get(ref) || null; },
  };
}

export function blobsFileStore(store) {
  return {
    kind: "blobs",
    async put(name, bytes, mime) {
      const ref = "file/" + randomBytes(6).toString("hex") + "/" + safeName(name);
      const buf = Buffer.from(bytes);
      await store.set(ref, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { metadata: { mime } });
      return { ref, url: "" };
    },
    async get(ref) {
      const r = await store.getWithMetadata(ref, { type: "arrayBuffer" });
      return r ? { bytes: Buffer.from(r.data), mime: (r.metadata && r.metadata.mime) || "application/octet-stream" } : null;
    },
  };
}

export function googleDriveFileStore({ folderId, serviceAccount, fetch: f = globalThis.fetch }) {
  if (!folderId) throw new Error("settings.data.google.documentsFolderId is missing");
  const token = googleTokenSource({ serviceAccount, scopes: ["https://www.googleapis.com/auth/drive"], fetch: f });
  return {
    kind: "google",
    async put(name, bytes, mime) {
      const boundary = "nf" + randomBytes(8).toString("hex");
      const meta = JSON.stringify({ name: safeName(name), parents: [folderId] });
      const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`),
        Buffer.from(bytes), Buffer.from(`\r\n--${boundary}--`),
      ]);
      const r = await f("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,webViewLink", {
        method: "POST", headers: { authorization: "Bearer " + (await token()), "content-type": `multipart/related; boundary=${boundary}` }, body,
      });
      const j = await r.json();
      if (!r.ok) throw new Error("Google Drive upload failed: " + ((j.error && j.error.message) || r.status));
      return { ref: "gdrive:" + j.id, url: j.webViewLink || "" };
    },
    async get(ref) {
      const id = String(ref).replace(/^gdrive:/, "");
      if (!/^[\w-]+$/.test(id)) return null;
      const r = await f(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`, { headers: { authorization: "Bearer " + (await token()) } });
      if (!r.ok) return null;
      return { bytes: Buffer.from(await r.arrayBuffer()), mime: r.headers.get("content-type") || "application/octet-stream" };
    },
  };
}

export function graphFileStore({ driveId, folderId, tenantId, clientId, clientSecret, fetch: f = globalThis.fetch }) {
  if (!driveId || !folderId) throw new Error("settings.data.microsoft.driveId and documentsFolderId are required");
  const token = microsoftTokenSource({ tenantId, clientId, clientSecret, fetch: f });
  const base = `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(driveId)}/items`;
  return {
    kind: "microsoft",
    async put(name, bytes, mime) {
      const fname = Date.now().toString(36) + "-" + safeName(name);
      const r = await f(`${base}/${encodeURIComponent(folderId)}:/${encodeURIComponent(fname)}:/content`, {
        method: "PUT", headers: { authorization: "Bearer " + (await token()), "content-type": mime }, body: Buffer.from(bytes),
      });
      const j = await r.json();
      if (!r.ok) throw new Error("Microsoft 365 upload failed: " + ((j.error && j.error.message) || r.status));
      return { ref: "graph:" + j.id, url: j.webUrl || "" };
    },
    async get(ref) {
      const id = String(ref).replace(/^graph:/, "");
      if (!/^[\w!.-]+$/.test(id)) return null;
      const r = await f(`${base}/${encodeURIComponent(id)}/content`, { headers: { authorization: "Bearer " + (await token()) } });
      if (!r.ok) return null;
      return { bytes: Buffer.from(await r.arrayBuffer()), mime: r.headers.get("content-type") || "application/octet-stream" };
    },
  };
}

export function createFileStore(settings, env = process.env, { fetch, blobStore } = {}) {
  const kind = (env.DATA_ADAPTER || settings.data.adapter || "mock").toLowerCase();
  if (kind === "google") return googleDriveFileStore({ folderId: settings.data.google.documentsFolderId, serviceAccount: env.GOOGLE_SERVICE_ACCOUNT_JSON, fetch });
  if (kind === "microsoft") return graphFileStore({ driveId: settings.data.microsoft.driveId, folderId: settings.data.microsoft.documentsFolderId, tenantId: env.MS_TENANT_ID, clientId: env.MS_CLIENT_ID, clientSecret: env.MS_CLIENT_SECRET, fetch });
  if (kind === "blobs" && blobStore) return blobsFileStore(blobStore);
  return memoryFileStore();
}
