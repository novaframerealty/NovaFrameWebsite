// Shared browser helpers for the portal, staff dashboard and check-in board.
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export async function api(method, path, body, headers = {}) {
  const res = await fetch("api/" + path, {
    method, headers: { "content-type": "application/json", ...headers },
    body: method === "POST" ? JSON.stringify(body || {}) : undefined,
  });
  let json = {}; try { json = await res.json(); } catch {}
  if (!res.ok) { const e = new Error(json.error || "Something went wrong."); e.status = res.status; e.field = json.field; throw e; }
  return json;
}

// A labeled form field. name may be dotted (vehicles.0.plate) for lists.
export function field(name, label, o = {}) {
  const id = "f_" + name.replace(/\W/g, "_");
  let input;
  if (o.select) input = `<select id="${id}" name="${esc(name)}">${o.select.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join("")}</select>`;
  else if (o.textarea) input = `<textarea id="${id}" name="${esc(name)}" rows="4"${o.required ? " required" : ""}></textarea>`;
  else input = `<input id="${id}" name="${esc(name)}" type="${o.type || "text"}"${o.required ? " required" : ""}${o.value !== undefined ? ` value="${esc(o.value)}"` : ""}${o.placeholder ? ` placeholder="${esc(o.placeholder)}"` : ""}${o.autocomplete ? ` autocomplete="${o.autocomplete}"` : ""}${o.min !== undefined ? ` min="${o.min}"` : ""}>`;
  return `<div class="fld" data-f="${esc(name)}"><label for="${id}">${esc(label)}${o.required ? ' <span aria-hidden="true">*</span>' : ""}</label>${input}<div class="ferr" id="${id}_err" aria-live="polite"></div></div>`;
}

export function formData(form) {
  const out = {};
  for (const el of form.querySelectorAll("input,select,textarea")) {
    if (!el.name) continue;
    const path = el.name.split(".");
    let o = out;
    path.forEach((p, i) => {
      const last = i === path.length - 1;
      const key = /^\d+$/.test(p) ? Number(p) : p;
      if (last) o[key] = el.value;
      else { if (o[key] === undefined) o[key] = /^\d+$/.test(path[i + 1]) ? [] : {}; o = o[key]; }
    });
  }
  return out;
}

export function clearErrors(root) {
  root.querySelectorAll(".ferr").forEach((e) => (e.textContent = ""));
  root.querySelectorAll("[aria-invalid]").forEach((e) => e.removeAttribute("aria-invalid"));
}
// Shows an error next to its field when the server names one, otherwise in the message box.
export function errorTo(root, e, msgBox) {
  const box = e.field && root.querySelector(`[data-f="${CSS.escape(e.field)}"]`);
  if (box) {
    box.querySelector(".ferr").textContent = e.message;
    const inp = box.querySelector("input,select,textarea"); inp.setAttribute("aria-invalid", "true"); inp.focus();
  } else if (msgBox) { msgBox.textContent = e.message; msgBox.className = "msg bad"; }
}

export function applyBrand(s) {
  const r = document.documentElement.style;
  r.setProperty("--primary", s.colors.primary); r.setProperty("--accent", s.colors.accent);
  r.setProperty("--bg", s.colors.background); r.setProperty("--ink", s.colors.text);
  if (s.font) r.setProperty("--head", `"${s.font}", Inter, system-ui, sans-serif`);
  document.title = `${s.name}`;
  const logo = document.getElementById("logo");
  if (logo) logo.innerHTML = s.logo.image ? `<img src="${esc(s.logo.image)}" alt="">` : esc(s.logo.text);
  const n = document.getElementById("cname"); if (n) n.textContent = s.shortName || s.name;
  const m = document.getElementById("mgmt");
  if (m) m.textContent = [s.management.company, s.management.phone, s.management.email].filter(Boolean).join(" · ");
  if (s.demo && s.demo.banner && !document.getElementById("demobanner")) {
    document.body.insertAdjacentHTML("afterbegin", `<div id="demobanner" class="demobanner" role="note"><b>Demo</b> ${esc(s.demo.banner)}</div>`);
  }
  const c = document.getElementById("credit");
  if (c && s.credit) { c.textContent = s.credit.text; c.href = s.credit.url; }
}
