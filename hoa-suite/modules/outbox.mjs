// Every email and text goes through here. In "outbox" mode (the default) a message is only written
// to the Outbox tab with status "test", so nothing leaves. "live" mode needs SEND_MODE=live plus
// a Resend key for email and Twilio for texts, set up by Nova Frame Realty for that client.
import { newId, nowIso } from "../lib/util.mjs";

export function createOutbox(tables, settings, env = process.env, { fetch: f = globalThis.fetch, clock } = {}) {
  const live = env.SEND_MODE === "live" && settings.notifications.mode === "live";
  async function deliver(m) {
    if (!live) return "test";
    try {
      if (m.channel === "email") {
        if (!env.RESEND_API_KEY || !settings.notifications.from) return "queued";
        const r = await f("https://api.resend.com/emails", {
          method: "POST",
          headers: { authorization: "Bearer " + env.RESEND_API_KEY, "content-type": "application/json" },
          body: JSON.stringify({ from: settings.notifications.from, to: [m.to], subject: m.subject, text: m.body }),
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
    async send({ channel = "email", to, subject = "", body, related = "" }) {
      if (!to) return null;
      const m = { id: newId("msg"), created_at: nowIso(clock), channel, to, subject, body, related, status: "test" };
      m.status = await deliver(m);
      await tables.insert("Outbox", m);
      return m;
    },
    list: () => tables.list("Outbox"),
  };
}
