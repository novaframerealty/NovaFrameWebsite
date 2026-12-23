// One router for every module. Used by the Netlify Function and by the local dev server.
//   createApp({ settings, env, fetch, mockSeed, voteStore, clock }) -> { handle(method, path, body, headers) }
import { timingSafeEqual, randomBytes, createHash } from "node:crypto";
import { createDataSource, tableKvStore, memoryKvStore } from "../lib/data/index.mjs";
import { applySettingsTab, publicSettings } from "../lib/settings.mjs";
import { HttpError, clean } from "../lib/util.mjs";
import { createOutbox } from "../modules/outbox.mjs";
import { createOwners } from "../modules/owners.mjs";
import { createHouseholds } from "../modules/households.mjs";
import { createRequests } from "../modules/requests.mjs";
import { createIncidents } from "../modules/incidents.mjs";
import { createWorkOrders } from "../modules/workorders.mjs";
import { createChatbot } from "../modules/chatbot.mjs";
import { createCheckin } from "../modules/checkin.mjs";
import { createInbound } from "../modules/inbound.mjs";
import { createDocuments } from "../modules/documents.mjs";
import { createFileStore } from "../lib/files/index.mjs";
import { createApi as createVoteApi, electionFromRoster } from "../modules/novaballot/core.mjs";

function sameKey(a, b) {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

export function createApp({ settings: base, env = process.env, fetch, mockSeed, mockFile, blobStore, voteStore, clock, dataSource, onOutbox } = {}) {
  const tables = dataSource || createDataSource(base, env, { fetch, mockSeed, mockFile, blobStore });
  const kind = tables.adapter.kind;
  const demoMode = !!base.demo && (kind === "mock" || kind === "blobs");
  const staffKey = env.STAFF_KEY || (demoMode || kind === "mock" ? "demo-staff" : "");
  const votePin = env.VOTE_ADMIN_PIN || (demoMode || kind === "mock" ? "2468" : randomBytes(16).toString("hex"));
  let settings = base, settingsAt = 0, settingsErrors = [];
  let fileStore = null;
  function files() {
    if (fileStore) return fileStore;
    try { fileStore = createFileStore(base, env, { fetch, blobStore }); }
    catch (e) { fileStore = { kind: "missing", put: async () => { throw e; }, get: async () => null }; }
    return fileStore;
  }

  async function current() {
    if (Date.now() - settingsAt < 60_000) return settings;
    try {
      const rows = await tables.list("Settings");
      const r = applySettingsTab(base, rows);
      settings = r.settings; settingsErrors = r.errors;
    } catch { settings = base; }
    settingsAt = Date.now();
    return settings;
  }
  function modules(s) {
    const outbox = createOutbox(tables, s, env, { fetch, clock, onSend: onOutbox });
    const owners = createOwners(tables);
    const ctx = { settings: s, owners, outbox, clock };
    const documents = createDocuments(tables, { files: files(), clock });
    const chatbot = createChatbot({ settings: s, tables, outbox, documents, env, fetch, clock });
    return {
      documents,
      outbox, owners,
      households: createHouseholds(tables, ctx),
      requests: createRequests(tables, ctx),
      incidents: createIncidents(tables, ctx),
      workorders: createWorkOrders(tables, ctx),
      chatbot,
      inbound: createInbound(tables, { settings: s, outbox, chatbot, env, fetch, clock }),
      checkin: createCheckin(tables, ctx),
    };
  }

  let voteApi = null;
  function vote(s) {
    if (voteApi) return voteApi;
    const store = voteStore || (env.VOTE_STORE === "memory" ? memoryKvStore() : tableKvStore(tables));
    voteApi = createVoteApi(store, {
      adminPin: votePin,
      randomBytes: (n) => randomBytes(n),
      sha256hex: async (x) => createHash("sha256").update(x).digest("hex"),
      autoSeed: !!s.vote.samples,
      extraSamples: s.vote.demoElection ? async () => [electionFromRoster({
        id: "demo-2027", name: "2027 Annual Meeting (demo)", community: s.name, owners: await tables.list("Owners"),
        contacts: await tables.list("Contacts"), election: s.election, meetingAt: "2027-02-04T00:30:00.000Z", sample: true,
      })] : null,
    });
    return voteApi;
  }

  // After an online ballot or proxy, the unit's owner gets a receipt by email and text.
  async function ballotNotice(s, M, kind, res, body) {
    try {
      const view = kind === "cast" ? (await vote(s).handle("POST", "/api/vote/lookup", { code: body.code }, {})) : res;
      const v = view && view.status ? view.json : view;
      if (!v || !v.unit) return;
      const ct = await M.owners.contact(v.unit.label);
      if (!ct) return;
      const name = s.shortName || s.name;
      if (kind === "cast") {
        const rc = (res.receipts || []).map((x) => `unit ${x.unit}: ${x.receipt}`).join(", ");
        await M.outbox.notify({ email: ct.email, phone: ct.phone, subject: `${name}: your ballot for unit ${v.unit.label} is in`, body: `Your ballot in ${v.election.name} was received. Receipt codes: ${rc}.`,
          text: `${name}: ballot for unit ${v.unit.label} received. Receipt ${(res.receipts || [])[0]?.receipt || ""}`.trim(), related: v.election.id, reason: "An owner voted online: receipt to the owner" });
      } else if (v.proxyGiven) {
        await M.outbox.notify({ email: ct.email, phone: ct.phone, subject: `${name}: proxy for unit ${v.unit.label} recorded`, body: `Your proxy for ${v.election.name} was recorded. You can take it back until it's used.`,
          text: `${name}: proxy for unit ${v.unit.label} recorded.`, related: v.election.id, reason: "An owner gave a proxy online: notice to the owner" });
      }
    } catch { /* a notice never blocks a vote */ }
  }

  async function route(method, path, body, headers, raw) {
    const s = await current();
    const p = path.replace(/^(?:.*?\/)?api(?:\/|$)/, "").split("/").filter(Boolean).map(decodeURIComponent);
    const [a, b, c, d] = p;
    const M = modules(s);
    const isStaff = () => sameKey(headers["x-staff-key"], staffKey);

    if (a === "vote") {
      const r = await vote(s).handle(method, "/api/" + p.slice(1).join("/"), body, { "x-admin-pin": headers["x-admin-pin"] || "" });
      const ok = r.status ? r.status < 300 : true;
      if (ok && method === "POST" && b === "vote" && (c === "cast" || c === "proxy")) await ballotNotice(s, M, c, r.status ? r.json : r, body);
      return r.status ? r : { status: 200, json: r };
    }
    // Webhooks: Twilio text replies and Resend email replies. raw has the unparsed body and the URL called.
    if (method === "POST" && a === "inbound" && b === "sms") return M.inbound.sms({ params: body, url: (raw && raw.url) || "", signature: headers["x-twilio-signature"] || "" });
    if (method === "POST" && a === "inbound" && b === "email") return M.inbound.email({ rawBody: (raw && raw.body) || "", headers });
    if (method === "GET" && a === "health") return { ok: true, adapter: kind };
    if (method === "GET" && a === "settings") return publicSettings(s);
    if (method === "GET" && a === "units" && b === "check") return { ok: !!(await M.owners.find(c)) };
    if (method === "POST" && a === "chat" && !b) return M.chatbot.ask(body);
    if (method === "POST" && a === "chat" && b === "message") return M.chatbot.leaveMessage(body);
    if (method === "POST" && a === "households") return M.households.register(body);
    if (method === "POST" && a === "requests") return M.requests.submit(body);
    if (method === "GET" && a === "requests" && b === "track") return M.requests.track(c);
    if (method === "POST" && a === "incidents") return M.incidents.report(body);
    if (method === "GET" && a === "documents" && !b) return { items: await M.documents.listPublic() };
    if (method === "GET" && a === "documents" && b && c === "file") return { file: await M.documents.download(b) };

    if (a === "staff") {
      if (!staffKey) throw new HttpError(503, "Staff sign-in isn't set up. Set STAFF_KEY in the environment.");
      if (!isStaff()) throw new HttpError(401, "Staff key is wrong.");
      if (method === "GET" && b === "summary") {
        const [req, inc, hh, wo, leads] = await Promise.all([M.requests.list(), M.incidents.list(), M.households.list(), M.workorders.list(), tables.list("ChatLeads")]);
        return {
          requestsOpen: req.filter((x) => x.status !== "done").length, urgentOpen: req.filter((x) => x.status !== "done" && x.urgency === "urgent").length,
          incidentsOpen: inc.filter((x) => x.status !== "closed").length, householdsToReview: hh.filter((x) => x.status === "board_review").length,
          workOrdersOpen: wo.filter((x) => !["done", "cancelled"].includes(x.status)).length, newMessages: leads.filter((x) => x.status === "new").length,
          sendMode: M.outbox.live ? "live" : "test outbox", adapter: kind, settingsErrors,
        };
      }
      const lists = { requests: () => M.requests.list(), incidents: () => M.incidents.list(), households: () => M.households.list(), workorders: () => M.workorders.list(), vendors: () => M.workorders.vendors(), outbox: () => M.outbox.list(), messages: () => tables.list("ChatLeads"), owners: () => M.owners.all() };
      if (method === "GET" && lists[b] && !c) return { items: (await lists[b]()).sort((x, y) => String(y.created_at || "").localeCompare(String(x.created_at || ""))) };
      if (method === "GET" && b === "roster-check") return M.owners.check();
      if (method === "GET" && b === "documents" && !c) return { items: (await M.documents.listAll()).map((d) => ({ ...d, text: undefined, textLength: (d.text || "").length })) };
      if (method === "GET" && b === "documents" && c && d === "file") return { file: await M.documents.download(c, { staff: true }) };
      if (method === "POST" && b === "documents" && !c) return M.documents.add(body, "staff");
      if (method === "POST" && b === "documents" && c && d === "replace") return M.documents.replace(c, body, "staff");
      if (method === "POST" && b === "documents" && c && d === "visibility") return M.documents.setVisibility(c, body.visibility);
      if (method === "POST" && b === "requests" && d === "status") return M.requests.setStatus(c, body.status);
      if (method === "POST" && b === "incidents" && d === "status") return M.incidents.setStatus(c, body.status);
      if (method === "POST" && b === "households" && d === "status") return M.households.setStatus(c, body.status);
      if (method === "POST" && b === "workorders" && !c) return M.workorders.create(body);
      if (method === "POST" && b === "workorders" && d === "status") return M.workorders.setStatus(c, body.status, body.note);
      if (method === "POST" && b === "messages" && d === "status") return tables.update("ChatLeads", c, { status: clean(body.status, 20) });
      if (method === "GET" && b === "checkin" && c) return M.checkin.state(c);
      if (method === "POST" && b === "checkin") return M.checkin.mark(body);
      if (method === "POST" && b === "setup") { await tables.setup(); return { ok: true }; }
      if (method === "POST" && b === "reset-demo") {
        if (!demoMode || !tables.adapter.reset) throw new HttpError(404, "Not found");
        await tables.adapter.reset();
        settingsAt = 0;
        const r = await vote(s).handle("POST", "/api/admin/reset", {}, { "x-admin-pin": votePin });
        return { ok: true, elections: r.json && r.json.elections };
      }
    }
    throw new HttpError(404, "Not found");
  }

  return {
    tables,
    settings: () => settings,
    // raw (optional): { body, url } for webhooks that need the exact request to check a signature.
    async handle(method, path, body = {}, headers = {}, raw = null) {
      try {
        const out = await route(method, path, body || {}, headers || {}, raw);
        if (out && out.file && out.file.bytes) return { status: 200, file: out.file, json: null };
        if (out && out.raw) return { status: out.status || 200, raw: out.raw, json: null };
        if (out && typeof out.status === "number" && out.json) return out;
        return { status: 200, json: out };
      } catch (e) {
        const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 500;
        if (status === 500) console.error(e);
        return { status, json: { error: status === 500 ? "Something went wrong on our side. Try again." : e.message, field: e.field } };
      }
    },
  };
}

// Headers for a document download. Only a few safe types open in the browser; the rest download.
export function fileHeaders(file) {
  const inline = /^(application\/pdf|image\/(png|jpeg)|text\/plain)/.test(file.mime);
  const name = String(file.name || "document").replace(/[^\w.\- ]+/g, "_").slice(0, 120);
  return {
    "content-type": inline ? file.mime : "application/octet-stream",
    "content-disposition": `${inline ? "inline" : "attachment"}; filename="${name}"`,
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
  };
}
