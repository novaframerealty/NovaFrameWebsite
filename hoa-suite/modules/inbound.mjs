// Replies that come back by text (Twilio) or email (Resend receiving).
// Each reply is kept in the Outbox tab with status "reply", and the Ask chatbot answers it.
// With TEST_CONTACT_ONLY=yes, only the test contact's own number or email is listened to.
import { fail, newId, nowIso } from "../lib/util.mjs";
import { checkTwilio, checkSvix } from "../lib/verify.mjs";

const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }[c]));
const twiml = (msg) => ({ status: 200, raw: { type: "text/xml", body: `<?xml version="1.0" encoding="UTF-8"?><Response>${msg ? `<Message>${xml(msg)}</Message>` : ""}</Response>` } });
const digits = (p) => String(p || "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
const addr = (s) => { const m = String(s || "").match(/<([^>]+)>/); return (m ? m[1] : String(s || "")).trim().toLowerCase(); };
// Keep the new part of an email reply, not the quoted message under it.
export function freshPart(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const out = [];
  for (const l of lines) {
    if (/^\s*>/.test(l) || /^On .+wrote:\s*$/.test(l) || /^-{2,}\s*Original Message/i.test(l) || /^From: /.test(l)) break;
    out.push(l);
  }
  return out.join("\n").trim().slice(0, 1000);
}

export function createInbound(tables, { settings, outbox, chatbot, env = process.env, fetch: f = globalThis.fetch, clock }) {
  const testOnly = env.TEST_CONTACT_ONLY === "yes";
  async function lastTo(channel, who) {
    const rows = (await tables.list("Outbox")).filter((m) => m.channel === channel && m.status !== "reply" && (channel === "text" ? digits(m.to) === digits(who) : addr(m.to) === who));
    return rows.length ? rows[rows.length - 1].related || "" : "";
  }
  async function answer(text) {
    try {
      const r = await chatbot.ask({ message: text });
      const src = (r.sources || []).slice(0, 1).map((x) => `${x.title}${x.section ? ", " + x.section : ""}`)[0];
      return r.reply + (src ? `\nSource: ${src}` : "");
    } catch { return ""; }
  }
  async function keep(channel, from, subject, body) {
    const row = { id: newId("msg"), created_at: nowIso(clock), channel, to: "from " + from, subject, body, related: await lastTo(channel, channel === "text" ? from : addr(from)), status: "reply" };
    await tables.insert("Outbox", row);
    return row;
  }
  return {
    // Twilio posts the text as form fields to /api/inbound/sms.
    async sms({ params = {}, url, signature }) {
      if (!env.TWILIO_AUTH_TOKEN) fail(503, "Text replies aren't set up here.");
      if (!checkTwilio(env.TWILIO_AUTH_TOKEN, url, params, signature)) fail(403, "That didn't come from Twilio.");
      const from = String(params.From || ""), text = String(params.Body || "").trim().slice(0, 1000);
      if (testOnly && digits(from) !== digits(env.TEST_CONTACT_PHONE)) return twiml("");
      if (!text) return twiml("");
      await keep("text", from, "Text reply", text);
      const reply = (await answer(text)).slice(0, 600);
      if (!reply) return twiml("");
      await tables.insert("Outbox", { id: newId("msg"), created_at: nowIso(clock), channel: "text", to: from, subject: "", body: reply, related: "", status: "sent" });
      return twiml(reply);
    },
    // Resend posts an "email.received" event to /api/inbound/email; the email itself is read back from Resend.
    async email({ rawBody = "", headers = {} }) {
      if (!env.RESEND_API_KEY || !env.RESEND_WEBHOOK_SECRET) fail(503, "Email replies aren't set up here.");
      if (!checkSvix(env.RESEND_WEBHOOK_SECRET, { id: headers["svix-id"], timestamp: headers["svix-timestamp"], signature: headers["svix-signature"] }, rawBody)) fail(403, "That didn't come from Resend.");
      let ev; try { ev = JSON.parse(rawBody); } catch { fail(400, "Bad webhook."); }
      if (ev.type !== "email.received" || !ev.data || !ev.data.email_id) return { ok: true, ignored: true };
      const from = addr(ev.data.from);
      if (testOnly && from !== String(env.TEST_CONTACT_EMAIL || "").trim().toLowerCase()) return { ok: true, ignored: true };
      const r = await f(`https://api.resend.com/emails/receiving/${encodeURIComponent(ev.data.email_id)}`, { headers: { authorization: "Bearer " + env.RESEND_API_KEY } });
      if (!r.ok) fail(502, "Couldn't read the email from Resend.");
      const m = await r.json();
      const text = freshPart(m.text || String(m.html || "").replace(/<[^>]+>/g, " "));
      const subject = String(m.subject || ev.data.subject || "").slice(0, 200);
      await keep("email", from, subject, text || "(empty reply)");
      const reply = text ? await answer(text) : "";
      if (reply) await outbox.send({ to: from, subject: /^re:/i.test(subject) ? subject : "Re: " + subject, body: reply, reason: "A resident replied by email: the Ask chatbot answers" });
      return { ok: true };
    },
  };
}
