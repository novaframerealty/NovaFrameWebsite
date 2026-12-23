// Resident service requests with a tracking code. Emergencies get the 911 line first.
import { fail, clean, trackingCode, nowIso, normEmail, normPhone, oneOf } from "../lib/util.mjs";

export function triage(settings, text) {
  const t = String(text || "").toLowerCase();
  const emergency = settings.requests.emergencyWords.some((w) => t.includes(w));
  const urgent = emergency || settings.requests.urgentWords.some((w) => t.includes(w));
  return { emergency, urgent };
}

export function createRequests(tables, { settings, owners, outbox, clock }) {
  return {
    async submit(body) {
      const unit = await owners.find(body.unit);
      if (!unit) fail(400, `Unit "${clean(body.unit, 20)}" isn't on this community's owner list.`, { field: "unit" });
      const description = clean(body.description, 3000);
      if (description.length < 5) fail(400, "Tell us a little about the problem.", { field: "description" });
      const name = clean(body.name, 120);
      if (!name) fail(400, "Your name is required.", { field: "name" });
      const email = normEmail(body.email, { required: true });
      const phone = normPhone(body.phone);
      const category = oneOf(body.category || "maintenance", settings.requests.categories, "category");
      const tri = triage(settings, description);
      let urgency = oneOf(body.urgency || "normal", ["urgent", "normal", "whenever"], "urgency");
      if (tri.urgent) urgency = "urgent";
      const r = { id: trackingCode(), created_at: nowIso(clock), updated_at: nowIso(clock), unit: unit.unit, name, email, phone, category, urgency, description, status: "received", work_order_id: "" };
      await tables.insert("Requests", r);
      await outbox.notify({ email, phone, subject: `${settings.name}: we got your request ${r.id}`, body: `Hi ${name},\n\nWe got your request. Your tracking code is ${r.id}.\n${settings.management.company || settings.name}`,
        text: `${settings.shortName || settings.name}: we got your request. Tracking code ${r.id}.`, related: r.id, reason: "A resident sent a request: confirmation to the resident" });
      await outbox.notify({ email: settings.management.email, phone: urgency === "urgent" ? settings.management.phone : "", subject: `New ${urgency} request ${r.id} from unit ${r.unit}`, body: description,
        text: `URGENT request ${r.id} from unit ${r.unit}: ${description.slice(0, 120)}`, related: r.id, reason: urgency === "urgent" ? "Urgent request: email and text to management" : "New request: email to management" });
      return { id: r.id, urgency, emergency: tri.emergency, emergencyNote: tri.emergency ? settings.management.emergencyNote : "" };
    },
    // Public tracking: status only, never personal details.
    async track(code) {
      const id = clean(code, 20).toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(.{3})(.{3})(.{3})$/, "$1-$2-$3");
      if (!id) fail(400, "Enter your tracking code.", { field: "code" });
      const r = await tables.get("Requests", id);
      if (!r) fail(404, "We couldn't find that tracking code. Check it and try again.", { field: "code" });
      return { id: r.id, status: r.status, category: r.category, created_at: r.created_at, updated_at: r.updated_at };
    },
    list: () => tables.list("Requests"),
    async setStatus(id, status) {
      oneOf(status, ["received", "in_progress", "done"], "status");
      const r = await tables.update("Requests", id, { status, updated_at: nowIso(clock) });
      await outbox.notify({ email: r.email, phone: r.phone, subject: `${settings.name}: request ${r.id} is ${status.replace("_", " ")}`, body: `Your request ${r.id} is now: ${status.replace("_", " ")}.`,
        text: `${settings.shortName || settings.name}: your request ${r.id} is now ${status.replace("_", " ")}.`, related: r.id, reason: "Staff changed a request's status: update to the resident" });
      return r;
    },
  };
}
