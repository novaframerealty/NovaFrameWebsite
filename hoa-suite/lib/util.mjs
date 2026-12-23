import { randomBytes } from "node:crypto";

export class HttpError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; Object.assign(this, extra); }
}
export const fail = (status, msg, extra) => { throw new HttpError(status, msg, extra); };
export const nowIso = (clock) => new Date(clock ? clock() : Date.now()).toISOString();

const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function randCode(n) {
  const b = randomBytes(n);
  let s = "";
  for (let i = 0; i < n; i++) s += ALPHA[b[i] % ALPHA.length];
  return s;
}
export const newId = (prefix) => `${prefix}-${randCode(6)}`;
// Tracking code residents can read out on the phone, like K7Q-4MZ-92H
export const trackingCode = () => randCode(9).replace(/^(.{3})(.{3})(.{3})$/, "$1-$2-$3");

export const clean = (v, max = 2000) => String(v ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, max);

export function normEmail(v, { required = false, field = "Email" } = {}) {
  const e = clean(v, 254).toLowerCase();
  if (!e) { if (required) fail(400, `${field} is required.`, { field: "email" }); return ""; }
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e)) fail(400, `"${v}" isn't a valid email address.`, { field: "email" });
  return e;
}
export function normPhone(v, { required = false } = {}) {
  const raw = clean(v, 40);
  if (!raw) { if (required) fail(400, "Phone is required.", { field: "phone" }); return ""; }
  let d = raw.replace(/\D/g, "");
  if (d.length === 11 && d[0] === "1") d = d.slice(1);
  if (d.length !== 10 || /^[01]/.test(d)) fail(400, `"${v}" isn't a valid US phone number.`, { field: "phone" });
  return "+1" + d;
}
export const showPhone = (p) => (p && p.length === 12 ? `(${p.slice(2, 5)}) ${p.slice(5, 8)}-${p.slice(8)}` : p || "");
export const normPlate = (v) => clean(v, 12).toUpperCase().replace(/[^A-Z0-9]/g, "");
export const normUnit = (v) => clean(v, 20).toUpperCase().replace(/^#|^UNIT\s*/i, "").replace(/\s+/g, "");
export const oneOf = (v, list, field) => { const x = clean(v, 40); if (!list.includes(x)) fail(400, `${field} must be one of: ${list.join(", ")}.`, { field }); return x; };
export function int(v, { min = 0, max = 99, field }) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) fail(400, `${field} must be a whole number from ${min} to ${max}.`, { field });
  return n;
}
