// Turns a web Request (Netlify Functions) into what the suite's router takes, and its answer back.
// Form posts (Twilio) are parsed into fields; the raw body and URL stay available for signature checks.
const PASS = ["x-staff-key", "x-admin-pin", "x-twilio-signature", "svix-id", "svix-timestamp", "svix-signature", "content-type"];

export async function readRequest(req, { publicUrl } = {}) {
  const headers = {};
  for (const h of PASS) headers[h] = req.headers.get(h) || "";
  let text = "", body = {};
  if (req.method === "POST") {
    text = await req.text();
    if (/application\/x-www-form-urlencoded/i.test(headers["content-type"])) body = Object.fromEntries(new URLSearchParams(text));
    else { try { body = JSON.parse(text || "{}"); } catch { body = {}; } }
  }
  const u = new URL(req.url);
  // Twilio signs the exact URL it called. PUBLIC_URL fixes the host if the function sees an internal one.
  const url = publicUrl ? publicUrl.replace(/\/$/, "") + u.pathname + u.search : u.href;
  return { method: req.method, path: u.pathname, body, headers, raw: { body: text, url } };
}

export function toResponse(out, fileHeaders) {
  if (out.file) return new Response(out.file.bytes, { status: 200, headers: fileHeaders(out.file) });
  if (out.raw) return new Response(out.raw.body, { status: out.status, headers: { "content-type": out.raw.type, "cache-control": "no-store" } });
  return new Response(JSON.stringify(out.json), { status: out.status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
