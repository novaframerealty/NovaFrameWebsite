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
import { createCounty } from "../modules/county.mjs";
import { createFileStore } from "../lib/files/index.mjs";
import { createApi as createVoteApi, electionFromRoster } from "../modules/novaballot/core.mjs";

function sameKey(a, b) {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

export function createApp({ settings: base, env = process.env, fetch, mockSeed, mockFile, blobStore, voteStore, clock, dataSource, onOutbox, countySources, dallasArchive } = {}) {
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
      county: createCounty(tables, { settings: s, outbox, env, fetch, clock, sources: countySources, dallasArchive }),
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
      onEvent: voteEvent,
      deliver: voteDeliver,
      sendMode: () => (createOutbox(tables, settings, env, { fetch }).live ? "live" : "test"),
    });
    return voteApi;
  }

  // Sends one NovaBallot message through the suite's outbox, with the owner's private link added.
  const VOTE_REASON = { notice: "Meeting notice with the owner's private link to vote or give a proxy", verify: "Asking the owner to confirm their email or cell", receipt: "An owner used their link: confirmation to the owner" };
  async function voteDeliver(m) {
    const s = await current();
    const site = String(env.PUBLIC_URL || "").replace(/\/+$/, "");
    const link = m.token ? `${site}/vote.html#/link/${m.token}` : "";
    const text = m.channel === "sms";
    const { outbox } = modules(s);
    if (link && !site && outbox.live) { console.error("PUBLIC_URL isn't set, so private links can't be sent"); return "failed"; }
    const out = await outbox.send({
      channel: text ? "text" : "email", to: m.to, subject: m.subject || "",
      body: [m.body, m.note, link].filter(Boolean).join(text ? " " : "\n\n"), related: "unit " + m.label, secret: link, reason: VOTE_REASON[m.kind] || "NovaBallot message",
    });
    return out ? out.status : "failed";
  }

  // Every ballot or proxy: email the property manager and update the check-in board. Never says how anyone voted.
  async function voteEvent(ev) {
    const s = await current(), M = modules(s);
    let warn = "";
    if (ev.election.linked) {
      try {
        if (ev.type === "ballot" && ev.via !== "paper" && (await M.checkin.paperBallot(ev.election.id, ev.unit))) warn = "Please check: the check-in board already has a paper ballot marked for this unit. Only one should count.";
        await M.checkin.reconcile(ev.election.id, (await voteApi.unitsIn(ev.election.id)) || []);
      } catch (e) { console.error("check-in sync", e); }
    }
    if (s.election.managerAlerts === "off" || ev.via === "paper" || ev.type === "proxy_rejected") return; // the manager did these
    const to = s.notifications.electionRecipients.length ? s.notifications.electionRecipients : [s.management.email].filter(Boolean);
    const when = new Date(ev.at).toLocaleString("en-US", { timeZone: s.timeZone, dateStyle: "medium", timeStyle: "short" });
    const how = /link$/.test(ev.channel || ev.via) ? `, from the link in their ${/text/.test(ev.channel || ev.via) ? "text" : "email"}` : "";
    const [title, lines] = ev.type === "ballot"
      ? ["ballot in", [`Unit ${ev.unit} ${ev.via === "proxy" ? `was voted by its proxy holder (${ev.by})` : "voted online"} on ${when}${how}.`, "The choices are secret, so they aren't in this email."]]
      : ev.type === "proxy"
        ? ["proxy in", [`Unit ${ev.unit} gave its proxy on ${when}${how}.`, `Proxy holder: ${ev.holderName}`, ev.signedName ? `Signed: ${ev.signedName}` : "", `Receipt: ${ev.receipt}`, "You can review or reject it in NovaBallot under Proxies received."]]
        : ["proxy taken back", [`Unit ${ev.unit} took back its proxy on ${when}. It no longer counts toward quorum unless the unit votes.`]];
    const q = ev.summary;
    const body = [...lines, warn, `In so far: ${q.unitsIn} of ${q.units} units, ${q.progressPct}% by ${q.quorumBasis === "share" ? "ownership share" : "number of units"}. Quorum is ${q.quorumPct}%: ${q.quorumMet ? "reached" : "not reached yet"}.`, `Election: ${ev.election.name}, ${ev.election.community}`].filter(Boolean).join("\n\n");
    for (const t of to) await M.outbox.send({ channel: "email", to: t, subject: `${s.shortName || s.name}: ${title} for unit ${ev.unit}`, body, related: ev.election.id, reason: "A ballot or proxy came in: email to the property manager" });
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
        await M.outbox.notify({ email: ct.email, phone: ct.phone, subject: `${name}: your ballot for unit ${v.unit.label} is in`, body: `Your ballot in ${v.election.name} was received. Your choices are secret and aren't in this message. Your receipt code was shown on your screen.`,
          text: `${name}: ballot for unit ${v.unit.label} received.`, related: v.election.id, reason: "An owner voted online: receipt to the owner" });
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
      if (method === "GET" && b === "checkin" && !c) return { elections: await vote(s).linkedElections() };
      if (method === "GET" && b === "checkin" && c) {
        const inList = await vote(s).unitsIn(c);
        if (inList) await M.checkin.reconcile(c, inList);
        return { ...(await M.checkin.state(c)), linked: !!inList };
      }
      if (method === "POST" && b === "checkin") return M.checkin.mark(body);
      if (method === "GET" && b === "county" && !c) return M.county.state();
      if (method === "POST" && b === "county" && c === "sync") {
        const dryRun = !!body.dry_run;
        if (!dryRun && !s.county.enabled && !s.county.demo) throw new HttpError(409, "County records sync is off for this community. Nova Frame Realty turns it on in the settings file.");
        const which = body.county ? [clean(body.county, 10)].filter((x) => ["collin", "dallas"].includes(x)) : undefined;
        if (body.county && !which.length) throw new HttpError(400, "county must be collin or dallas.", { field: "county" });
        return M.county.sync({ counties: which, dryRun, by: "staff" });
      }
      if (method === "POST" && b === "county" && c === "changes" && d) return M.county.review(d, body, clean(body.reviewer || "staff", 80));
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
