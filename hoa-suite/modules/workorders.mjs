// Work orders for outside vendors, made from an incident or a request.
import { fail, clean, newId, nowIso, oneOf } from "../lib/util.mjs";

const NEXT = { open: ["assigned", "cancelled"], assigned: ["in_progress", "done", "cancelled"], in_progress: ["done", "cancelled"], done: [], cancelled: [] };

export function createWorkOrders(tables, { settings, outbox, clock }) {
  async function vendorOf(id) {
    const v = await tables.get("Vendors", id);
    if (!v) fail(400, "Pick a vendor from the list.", { field: "vendor_id" });
    if (!v.active) fail(400, `${v.name} isn't active.`, { field: "vendor_id" });
    return v;
  }
  return {
    vendors: async () => (await tables.list("Vendors")).filter((v) => v.active),
    async create(body) {
      const source_type = oneOf(body.source_type || "other", ["incident", "request", "other"], "source_type");
      let source = null;
      if (source_type !== "other") {
        source = await tables.get(source_type === "incident" ? "Incidents" : "Requests", body.source_id);
        if (!source) fail(404, `No ${source_type} ${clean(body.source_id, 30)}.`, { field: "source_id" });
        if (source.work_order_id) fail(409, `That ${source_type} already has work order ${source.work_order_id}.`);
      }
      const vendor = await vendorOf(body.vendor_id);
      const due = clean(body.due_date, 10);
      if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) fail(400, "Due date must look like 2027-01-20.", { field: "due_date" });
      const title = clean(body.title, 120) || (source ? `${source_type} ${source.id}` : "");
      if (!title) fail(400, "Give the work order a title.", { field: "title" });
      const wo = { id: newId("wo"), created_at: nowIso(clock), updated_at: nowIso(clock), source_type, source_id: source ? source.id : "", vendor_id: vendor.id, title, details: clean(body.details, 3000) || (source && source.description) || "", due_date: due, status: "assigned", notes: "" };
      await tables.insert("WorkOrders", wo);
      if (source) await tables.update(source_type === "incident" ? "Incidents" : "Requests", source.id, source_type === "incident" ? { work_order_id: wo.id, status: "assigned", updated_at: nowIso(clock) } : { work_order_id: wo.id, status: "in_progress", updated_at: nowIso(clock) });
      await outbox.notify({ email: vendor.email, phone: vendor.phone, subject: `${settings.name}: work order ${wo.id}${due ? " due " + due : ""}`, body: `${wo.title}\n\n${wo.details}`,
        text: `${settings.shortName || settings.name} work order ${wo.id}: ${wo.title}${due ? ", due " + due : ""}`, related: wo.id, reason: "Staff sent a work order: email and text to the vendor" });
      for (const cc of settings.notifications.workOrderCc) await outbox.send({ to: cc, subject: `Copy: work order ${wo.id} to ${vendor.name}`, body: wo.title, related: wo.id, reason: "Staff sent a work order: copy to staff" });
      return wo;
    },
    list: () => tables.list("WorkOrders"),
    async setStatus(id, status, note = "") {
      const wo = await tables.get("WorkOrders", id);
      if (!wo) fail(404, "No such work order.");
      if (!(NEXT[wo.status] || []).includes(status)) fail(400, `A ${wo.status} work order can't move to ${status}.`);
      const notes = clean(note, 500) ? (wo.notes ? wo.notes + "\n" : "") + `${nowIso(clock).slice(0, 10)}: ${clean(note, 500)}` : wo.notes;
      const next = await tables.update("WorkOrders", id, { status, notes, updated_at: nowIso(clock) });
      if (status === "done" && wo.source_type !== "other") {
        const src = await tables.update(wo.source_type === "incident" ? "Incidents" : "Requests", wo.source_id, { status: wo.source_type === "incident" ? "closed" : "done", updated_at: nowIso(clock) });
        if (wo.source_type === "request" && src) await outbox.notify({ email: src.email, phone: src.phone, subject: `${settings.name}: request ${src.id} is done`, body: `The work on your request ${src.id} is finished.`,
          text: `${settings.shortName || settings.name}: your request ${src.id} is done.`, related: src.id, reason: "Vendor work marked done: update to the resident" });
      }
      return next;
    },
  };
}
