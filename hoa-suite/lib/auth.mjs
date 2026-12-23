// Access tokens for Google (service account) and Microsoft 365 (app registration).
import { createSign } from "node:crypto";

const b64url = (b) => Buffer.from(b).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

export function googleTokenSource({ serviceAccount, scopes, fetch: f = globalThis.fetch, now = () => Date.now() }) {
  const sa = typeof serviceAccount === "string" ? JSON.parse(serviceAccount) : serviceAccount;
  if (!sa || !sa.client_email || !sa.private_key) throw new Error("GOOGLE_SERVICE_ACCOUNT_JSON is missing or incomplete");
  let token = null, exp = 0;
  return async () => {
    if (token && now() < exp - 60_000) return token;
    const iat = Math.floor(now() / 1000);
    const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claim = b64url(JSON.stringify({ iss: sa.client_email, scope: scopes.join(" "), aud: "https://oauth2.googleapis.com/token", iat, exp: iat + 3600 }));
    const s = createSign("RSA-SHA256"); s.update(`${head}.${claim}`);
    const r = await f("https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claim}.${b64url(s.sign(sa.private_key))}` }).toString(),
    });
    const j = await r.json();
    if (!r.ok) throw new Error("Google sign-in failed: " + (j.error_description || j.error || r.status));
    token = j.access_token; exp = now() + (j.expires_in || 3600) * 1000;
    return token;
  };
}

export function microsoftTokenSource({ tenantId, clientId, clientSecret, fetch: f = globalThis.fetch, now = () => Date.now() }) {
  if (!tenantId || !clientId || !clientSecret) throw new Error("MS_TENANT_ID, MS_CLIENT_ID and MS_CLIENT_SECRET are required");
  let token = null, exp = 0;
  return async () => {
    if (token && now() < exp - 60_000) return token;
    const r = await f(`https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`, {
      method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }).toString(),
    });
    const j = await r.json();
    if (!r.ok) throw new Error("Microsoft sign-in failed: " + (j.error_description || j.error || r.status));
    token = j.access_token; exp = now() + (j.expires_in || 3600) * 1000;
    return token;
  };
}
