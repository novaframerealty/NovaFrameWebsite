// Checks that a webhook really came from Twilio or Resend before anything is recorded.
import { createHmac, timingSafeEqual } from "node:crypto";

function same(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

// Twilio: base64 HMAC-SHA1 of the full webhook URL plus every POST field (name then value, sorted by name).
export function twilioSignature(authToken, url, params) {
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  return createHmac("sha1", authToken).update(data, "utf8").digest("base64");
}
export function checkTwilio(authToken, url, params, signature) {
  if (!authToken || !signature) return false;
  return same(twilioSignature(authToken, url, params), signature);
}

// Resend signs webhooks the Svix way: HMAC-SHA256 of "id.timestamp.body" with the whsec_ secret.
export function svixSignature(secret, id, timestamp, body) {
  const key = Buffer.from(String(secret).replace(/^whsec_/, ""), "base64");
  return createHmac("sha256", key).update(`${id}.${timestamp}.${body}`, "utf8").digest("base64");
}
export function checkSvix(secret, { id, timestamp, signature }, body, nowSec = Math.floor(Date.now() / 1000)) {
  if (!secret || !id || !timestamp || !signature) return false;
  if (Math.abs(nowSec - Number(timestamp)) > 300) return false;
  const want = svixSignature(secret, id, timestamp, body);
  return String(signature).split(" ").some((part) => { const [, sig] = part.split(","); return sig && same(sig, want); });
}
