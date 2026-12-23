// The resident chatbot ("Ask ..."). Answers from the client's settings first (contacts, rules, FAQ),
// offers the right next step (request, household sign-up, incident report, tracking), and can use
// Claude for other questions when settings.chatbot.ai.enabled is true. Owner data is never sent to the AI.
import { clean, newId, nowIso, normEmail, normPhone, fail } from "../lib/util.mjs";
import { triage } from "./requests.mjs";
import { excerpt } from "./documents.mjs";

const has = (t, words) => words.some((w) => new RegExp(`\\b${w}`, "i").test(t));

export function buildAiContext(s, hits = []) {
  const r = s.rules, m = s.management;
  return [
    `You are ${s.chatbot.name}, the resident helper for ${s.name}. Answer in two or three short, friendly sentences.`,
    `Only answer from the facts below. If you don't know, say so and give the management contact. Never make up rules, fees or dates.`,
    `For fire, gas, flooding or danger always say to call 911 first, then management.`,
    `Management: ${m.company}, phone ${m.phone}, email ${m.email}${m.officeHours ? ", hours " + m.officeHours : ""}.`,
    `Pets: up to ${r.petsPerUnit} per unit; dogs ${r.dogMaxLb} lb or under${r.restrictedBreeds.length ? "; restricted breeds: " + r.restrictedBreeds.join(", ") : ""}.`,
    `Cars: up to ${r.vehiclesPerUnit} registered per household. Visitor cars can stay ${r.visitorParkingHours} hours.`,
    `Leasing: tenant applications are due ${r.leasingNoticeDays} days before move-in and need board approval.`,
    ...s.chatbot.faq.map((f) => `Q: ${f.q} A: ${f.a}`),
    ...(hits.length ? ["Governing documents (quote these and name the document and section; they win over the facts above):", ...hits.map((h) => `[${h.doc.title}${h.section.heading ? ", " + h.section.heading : ""}] ${h.section.body.slice(0, 1500)}`)] : []),
  ].join("\n");
}

export function createChatbot({ settings, tables, outbox, documents = null, env = process.env, fetch: f = globalThis.fetch, clock }) {
  const s = settings, r = s.rules, m = s.management;
  const contactLine = [m.phone && `call ${m.phone}`, m.email && `email ${m.email}`].filter(Boolean).join(" or ");
  const A = {
    request: { id: "request", label: "Send a request" },
    household: { id: "household", label: "Register your household" },
    incident: { id: "incident", label: "Report an incident" },
    track: { id: "track", label: "Check a request" },
    contact: { id: "contact", label: "Talk to management" },
    vote: { id: "vote", label: "Election and proxies" },
    docs: { id: "docs", label: "See the documents" },
  };

  function rules(text) {
    const t = text.toLowerCase();
    const tri = triage(s, t);
    if (tri.emergency) return { reply: `${m.emergencyNote} Then ${contactLine || "contact management"} and send an urgent request so it's tracked.`, actions: [A.request, A.contact], intent: "emergency" };
    for (const q of s.chatbot.faq) if ((q.keywords || []).some((k) => t.includes(String(k).toLowerCase()))) return { reply: q.a, actions: (q.actions || []).map((a) => A[a]).filter(Boolean), intent: "faq" };
    if (tri.urgent || has(t, ["repair", "maintenance", "broken", "fix", "clog", "toilet", "sink", "light"])) return { reply: `I can send that to management for you. ${tri.urgent ? "It sounds urgent, so I'll mark it urgent. " : ""}You'll get a tracking code.`, actions: [A.request], intent: "request" };
    if (has(t, ["pet", "dog", "cat", "puppy", "breed"])) return { reply: `Each unit can have up to ${r.petsPerUnit} pets, and dogs must be ${r.dogMaxLb} lb or under${r.restrictedBreeds.length ? `. These breeds aren't allowed: ${r.restrictedBreeds.join(", ")}` : ""}. Register your pets with your household.`, actions: [A.household], intent: "pets" };
    if (has(t, ["visitor", "guest", "tow", "park", "car", "vehicle", "decal", "plate"])) return { reply: `Each household can register ${r.vehiclesPerUnit} cars. Visitor cars can stay ${r.visitorParkingHours} hours. To report a car parked wrong or a visitor past the limit, send an incident report.`, actions: [A.incident, A.household], intent: "parking" };
    if (has(t, ["lease", "tenant", "rent", "move in", "move-in", "moving"])) return { reply: `Leasing needs board approval. Send the tenant application at least ${r.leasingNoticeDays} days before move-in, including any pets.`, actions: [A.household, A.contact], intent: "leasing" };
    if (has(t, ["track", "status", "tracking", "update on"])) return { reply: "Enter your tracking code and I'll show where your request stands.", actions: [A.track], intent: "track" };
    if (has(t, ["vote", "election", "proxy", "ballot", "quorum", "annual meeting"])) return { reply: "You'll get a notice before the meeting with a link to vote or give a proxy. Management can help if you didn't get one.", actions: [A.vote, A.contact], intent: "election" };
    if (has(t, ["manager", "management", "office", "phone", "email", "contact", "call"])) return { reply: `${m.company || "Management"}: ${contactLine || "see the contact page"}${m.officeHours ? ". Office hours: " + m.officeHours : ""}.`, actions: [A.contact], intent: "contact" };
    if (has(t, ["register", "household", "sign up", "signup"])) return { reply: "I can register your household: who lives there, cars and pets. It takes about two minutes.", actions: [A.household], intent: "household" };
    if (has(t, ["hi", "hello", "hey"])) return { reply: s.chatbot.greeting, actions: [A.request, A.household, A.incident, A.track], intent: "greeting" };
    return null;
  }

  async function ai(text, hits = []) {
    if (!s.chatbot.ai.enabled || !env.ANTHROPIC_API_KEY) return null;
    try {
      const res = await f((env.ANTHROPIC_BASE_URL || "https://api.anthropic.com") + "/v1/messages", {
        method: "POST",
        headers: { "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({ model: s.chatbot.ai.model, max_tokens: 300, system: buildAiContext(s, hits), messages: [{ role: "user", content: text }] }),
      });
      if (!res.ok) return null;
      const j = await res.json();
      const reply = (j.content || []).map((c) => c.text || "").join("").trim();
      return reply ? { reply, actions: [A.request, A.contact], intent: "ai" } : null;
    } catch { return null; }
  }

  return {
    async ask(body) {
      const text = clean(body.message, 1000);
      if (!text) fail(400, "Type a question.", { field: "message" });
      const base = rules(text);
      if (base && (base.intent === "emergency" || base.intent === "faq" || base.intent === "greeting")) return base;
      let hits = [];
      try { hits = documents ? await documents.search(text) : []; } catch { hits = []; }
      const sources = hits.slice(0, 1).map((h) => ({ id: h.doc.id, title: h.doc.title, section: h.section.heading }));
      const quote = hits.length ? `${hits[0].doc.title}${hits[0].section.heading ? ", " + hits[0].section.heading : ""}: "${excerpt(hits[0].section.body)}"` : "";
      if (base) return quote ? { ...base, reply: `${base.reply} ${quote}`, sources, actions: [...base.actions, A.docs] } : base;
      if (quote) {
        const viaAi = s.chatbot.ai.enabled ? await ai(text, hits) : null;
        return viaAi ? { ...viaAi, sources, actions: [A.docs, A.contact] } : { reply: `Here's what I found. ${quote}`, actions: [A.docs, A.contact], intent: "documents", sources };
      }
      return (await ai(text)) || { reply: `I'm not sure about that one. ${m.company || "Management"} can help: ${contactLine || "use the contact form"}.`, actions: [A.contact, A.request], intent: "unknown" };
    },
    async leaveMessage(body) {
      const name = clean(body.name, 120);
      if (!name) fail(400, "Your name is required.", { field: "name" });
      const raw = clean(body.contact, 120);
      let contact = "";
      try { contact = raw.includes("@") ? normEmail(raw, { required: true }) : normPhone(raw, { required: true }); }
      catch { fail(400, "Enter an email or a US phone number so management can reach you.", { field: "contact" }); }
      const message = clean(body.message, 2000);
      if (message.length < 3) fail(400, "Write a short message.", { field: "message" });
      const lead = { id: newId("chat"), created_at: nowIso(clock), name, contact, unit: clean(body.unit, 20), message, status: "new" };
      await tables.insert("ChatLeads", lead);
      if (m.email) await outbox.send({ to: m.email, subject: `${s.chatbot.name}: message from ${name}`, body: `${message}\n\nReply to: ${contact}`, related: lead.id });
      return { id: lead.id };
    },
  };
}
