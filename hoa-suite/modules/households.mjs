// Household registration with the community's rule checks (pets, dogs' weight, breeds, cars).
// Front end: the chatbot's "Register your household" and the portal form. Back end: Main Dashboard.
import { fail, clean, newId, nowIso, normEmail, normPhone, normPlate, oneOf, int } from "../lib/util.mjs";

const PET_TYPES = ["dog", "cat", "bird", "fish", "other"];

export function checkHousehold(rules, h) {
  const reasons = [];
  const pets = h.pets || [];
  if (pets.length > rules.petsPerUnit) reasons.push(`${pets.length} pets, the limit is ${rules.petsPerUnit} per unit.`);
  const banned = (rules.restrictedBreeds || []).map((b) => b.toLowerCase());
  for (const p of pets) {
    if (p.type === "dog" && Number(p.weight_lb) > rules.dogMaxLb) reasons.push(`${p.name || "A dog"} weighs ${p.weight_lb} lb, the limit is ${rules.dogMaxLb} lb.`);
    if (p.type === "dog" && p.breed && banned.some((b) => p.breed.toLowerCase().includes(b))) reasons.push(`${p.breed} is on the restricted breed list.`);
  }
  const cars = h.vehicles || [];
  if (cars.length > rules.vehiclesPerUnit) reasons.push(`${cars.length} cars, the limit is ${rules.vehiclesPerUnit} per household.`);
  if (h.resident_type === "tenant") reasons.push(`Tenants need a lease approved by the board at least ${rules.leasingNoticeDays} days before move-in.`);
  return reasons;
}

export function createHouseholds(tables, { settings, owners, outbox, clock }) {
  return {
    async register(body) {
      const unit = await owners.find(body.unit);
      if (!unit) fail(400, `Unit "${clean(body.unit, 20)}" isn't on this community's owner list. Check the number, or ask management.`, { field: "unit" });
      const rules = settings.rules;
      const resident_type = oneOf(body.resident_type, ["owner", "tenant"], "resident_type");
      const contact_name = clean(body.contact_name, 120);
      if (!contact_name) fail(400, "Your name is required.", { field: "contact_name" });
      const email = normEmail(body.email, { required: true });
      const phone = normPhone(body.phone);
      const adults = int(body.adults ?? 1, { min: 1, max: rules.maxAdults, field: "adults" });
      const children = int(body.children ?? 0, { min: 0, max: rules.maxChildren, field: "children" });
      const vehicles = (body.vehicles || []).slice(0, 10).map((v, i) => {
        const plate = normPlate(v.plate);
        if (!plate) fail(400, `Car ${i + 1}: the license plate is required.`, { field: `vehicles.${i}.plate` });
        return { make: clean(v.make, 40), model: clean(v.model, 40), color: clean(v.color, 30), plate, state: clean(v.state, 2).toUpperCase() };
      });
      const pets = (body.pets || []).slice(0, 10).map((p, i) => {
        const type = oneOf(p.type, PET_TYPES, `pets.${i}.type`);
        const weight = p.weight_lb === undefined || p.weight_lb === "" ? null : Number(p.weight_lb);
        if (type === "dog" && !(weight > 0 && weight < 300)) fail(400, `Pet ${i + 1}: enter the dog's weight in pounds.`, { field: `pets.${i}.weight_lb` });
        return { type, name: clean(p.name, 40), breed: clean(p.breed, 60), weight_lb: weight };
      });
      const h = { id: newId("hh"), created_at: nowIso(clock), unit: unit.unit, resident_type, contact_name, email, phone, adults, children, vehicles, pets };
      const contact = await owners.contact(unit.unit);
      h.verified_by = resident_type === "owner" && contact && contact.email && contact.email.toLowerCase() === email ? "owner_email_match" : "not_verified";
      const reasons = checkHousehold(rules, h);
      if (h.verified_by === "not_verified") reasons.push("Staff need to confirm this household belongs to the unit.");
      h.review_reasons = reasons;
      h.status = reasons.length ? "board_review" : "approved";
      await tables.insert("Households", h);
      if (outbox) {
        const ok = h.status === "approved";
        await outbox.notify({ email, phone, subject: `${settings.name}: household for unit ${h.unit} ${ok ? "registered" : "received"}`,
          body: ok ? `Thanks, ${contact_name}. Your household for unit ${h.unit} is registered.` : `Thanks, ${contact_name}. We got your household for unit ${h.unit}. Staff will review it and let you know.`,
          text: `${settings.shortName || settings.name}: household for unit ${h.unit} ${ok ? "registered" : "received, staff will review it"}.`, related: h.id, reason: "A resident registered a household: confirmation to the resident" });
        if (!ok) await outbox.send({ to: settings.management.email, subject: `Household for unit ${h.unit} needs review`, body: reasons.join("\n"), related: h.id, reason: "Household needs review: email to management" });
      }
      return { id: h.id, status: h.status, reasons, rulesAreSamples: !rules.rulesConfirmed };
    },
    list: () => tables.list("Households"),
    async setStatus(id, status) {
      oneOf(status, ["pending", "approved", "board_review", "rejected"], "status");
      const h = await tables.update("Households", id, { status });
      if (outbox && h && (status === "approved" || status === "rejected")) await outbox.notify({ email: h.email, phone: h.phone, subject: `${settings.name}: household for unit ${h.unit} ${status}`,
        body: status === "approved" ? `Your household for unit ${h.unit} is approved.` : `Your household for unit ${h.unit} wasn't approved. Contact management for details.`,
        text: `${settings.shortName || settings.name}: household for unit ${h.unit} ${status}.`, related: h.id, reason: "Staff decided on a household: update to the resident" });
      return h;
    },
  };
}
