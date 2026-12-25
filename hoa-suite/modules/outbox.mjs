// Every email and text goes through here. In "outbox" mode (the default) a message is only written
// to the Outbox tab with status "test", so nothing leaves. "live" mode needs SEND_MODE=live plus
// a Resend key for email and Twilio for texts, set up by Nova Frame Realty for that client.
import { newId, nowIso } from "../lib/util.mjs";

// onSend (optional) sees each message with a plain-words reason, for the demo page's alert log.
export function createOutbox(tables, settings, env = process.env, { fetch: f = globalThis.fetch, clock, onSend } = {}) {
  // TEST_CONTACT_ONLY=yes: real sending, but every message goes to the test contact instead, marked as a demo.
  const testOnly = env.TEST_CONTACT_ONLY === "yes";
  const live = env.SEND_MODE === "live" && (settings.notifications.mode === "live" || testOnly);
  const from = env.EMAIL_FROM || settings.notifications.from;
  async function deliver(m) {
    if (!live) return "test";
    try {
      if (m.channel === "email") {
        if (!env.RESEND_API_KEY || !from) return "queued";
        const r = await f("https://api.resend.com/emails", {
          method: "POST",
          headers: { authorization: "Bearer " + env.RESEND_API_KEY, "content-type": "application/json" },
          body: JSON.stringify({ from, to: [m.to], subject: m.subject, text: m.body, ...(env.EMAIL_REPLY_TO ? { reply_to: env.EMAIL_REPLY_TO } : {}) }),
        });
        return r.ok ? "sent" : "failed";
      }
      if (m.channel === "text") {
        if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN || !env.TWILIO_FROM) return "queued";
        const r = await f(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
          method: "POST",
          headers: { authorization: "Basic " + Buffer.from(env.TWILIO_ACCOUNT_SID + ":" + env.TWILIO_AUTH_TOKEN).toString("base64"), "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ To: m.to, From: env.TWILIO_FROM, Body: m.body }).toString(),
        });
        return r.ok ? "sent" : "failed";
      }
    } catch { return "failed"; }
    return "failed";
  }
  return {
    live,
    async send({ channel = "email", to, subject = "", body, related = "", reason = "", secret = "" }) {
      if (!to) return null;
      // secret: a private link in the message. The person gets it, the Outbox tab only keeps a stand-in.
      const record = (x) => tables.insert("Outbox", secret ? { ...x, body: String(x.body).split(secret).join("(private link hidden)") } : x);
      const m = { id: newId("msg"), created_at: nowIso(clock), channel, to, subject, body, related, status: "test" };
      if (testOnly) {
        const t = channel === "email" ? env.TEST_CONTACT_EMAIL : env.TEST_CONTACT_PHONE;
        const same = t && (channel === "email" ? t.trim().toLowerCase() === String(to).trim().toLowerCase() : t.replace(/\D/g, "").slice(-10) === String(to).replace(/\D/g, "").slice(-10));
        if (!t) { await record(m); if (onSend) { try { await onSend({ ...m, reason }); } catch {} } return m; }
        // A cap so a public demo can't run up texts: SEND_DAILY_LIMIT real messages a day (default 30).
        const cap = Number(env.SEND_DAILY_LIMIT || 30), today = nowIso(clock).slice(0, 10);
        if (live && (await tables.list("Outbox")).filter((x) => x.status === "sent" && String(x.created_at).startsWith(today)).length >= cap) {
          m.status = "queued"; await record(m); if (onSend) { try { await onSend({ ...m, reason }); } catch {} } return m;
        }
        if (!same) {
          m.to = t;
          m.body = channel === "email" ? `Demo: on the real site this goes to ${to}.\n\n${body}` : `[Demo, for ${to}] ${body}`;
        }
      }
      m.status = await deliver(m);
      await record(m);
      if (onSend) { try { await onSend({ ...m, reason }); } catch { /* the log is only for the demo */ } }
      return m;
    },
    // One alert to a person by email and, when there's a number, by text.
    async notify({ email, phone, subject, body, text, related = "", reason = "" }) {
      const out = [];
      if (email) out.push(await this.send({ channel: "email", to: email, subject, body, related, reason }));
      if (phone && text) out.push(await this.send({ channel: "text", to: phone, body: text, related, reason }));
      return out.filter(Boolean);
    },
    list: () => tables.list("Outbox"),
  };
}
