// Incident reports: parking violations, visitor cars over the limit, noise, other.
import { fail, clean, newId, nowIso, normPlate, oneOf } from "../lib/util.mjs";

export const INCIDENT_TYPES = ["parking_violation", "visitor_over_limit", "noise", "other"];

export function createIncidents(tables, { settings, owners, outbox, clock }) {
  const now = () => (clock ? clock() : Date.now());
  return {
    async report(body) {
      const type = oneOf(body.type, INCIDENT_TYPES, "type");
      let unit = "";
      if (body.unit) {
        const o = await owners.find(body.unit);
        if (!o) fail(400, `Unit "${clean(body.unit, 20)}" isn't on this community's owner list.`, { field: "unit" });
        unit = o.unit;
      }
      const plate = normPlate(body.plate);
      if ((type === "parking_violation" || type === "visitor_over_limit") && !plate) fail(400, "Enter the car's license plate.", { field: "plate" });
      const description = clean(body.description, 2000);
      if (type !== "visitor_over_limit" && description.length < 5) fail(400, "Tell us what happened.", { field: "description" });
      const inc = {
        id: newId("inc"), created_at: nowIso(clock), updated_at: nowIso(clock), type, unit,
        location: clean(body.location, 120), plate, vehicle: clean(body.vehicle, 120), arrived_at: "", hours_parked: null, over_limit: false,
        description, reported_by: clean(body.reported_by, 120), contact: clean(body.contact, 120), status: "open", work_order_id: "",
      };
      if (type === "visitor_over_limit") {
        const t = Date.parse(body.arrived_at);
        if (!Number.isFinite(t)) fail(400, "Enter when the visitor car arrived.", { field: "arrived_at" });
        if (t > now()) fail(400, "The arrival time can't be in the future.", { field: "arrived_at" });
        inc.arrived_at = new Date(t).toISOString();
        inc.hours_parked = Math.round(((now() - t) / 36e5) * 10) / 10;
        inc.over_limit = inc.hours_parked > settings.rules.visitorParkingHours;
      }
      await tables.insert("Incidents", inc);
      const what = type.replace(/_/g, " ");
      for (const to of settings.notifications.incidentRecipients) {
        await outbox.send({ to, subject: `${settings.name}: new incident ${inc.id} (${what})`, body: `${inc.location} ${inc.plate} ${inc.description}`.trim(), related: inc.id, reason: "A resident reported an incident: email to management" });
      }
      if (settings.management.phone) await outbox.send({ channel: "text", to: settings.management.phone, body: `New incident ${inc.id} (${what}) ${inc.location}`.trim(), related: inc.id, reason: "A resident reported an incident: text to management" });
      const back = inc.contact.includes("@") ? { email: inc.contact } : inc.contact.replace(/\D/g, "").length >= 10 ? { phone: inc.contact } : null;
      if (back) await outbox.notify({ ...back, subject: `${settings.name}: we got your report ${inc.id}`, body: `Thanks. We got your report ${inc.id} and management will look into it.`,
        text: `${settings.shortName || settings.name}: we got your report ${inc.id}.`, related: inc.id, reason: "A resident reported an incident: confirmation to the reporter" });
      return { id: inc.id, over_limit: inc.over_limit, hours_parked: inc.hours_parked, limitHours: settings.rules.visitorParkingHours };
    },
    list: () => tables.list("Incidents"),
    async setStatus(id, status) {
      oneOf(status, ["open", "assigned", "closed"], "status");
      return tables.update("Incidents", id, { status, updated_at: nowIso(clock) });
    },
  };
}
