// Core logic for the HOA voting preview. Storage is injected so it can be tested locally.
// Store interface: get(key) -> object|null, put(key, obj, {onlyIfNew}) -> bool (written),
// del(key), list(prefix) -> [keys]


// Crypto helpers are injected (Node in the Netlify function, Web Crypto in the browser preview).
let RB = null; // (n) => Uint8Array of n random bytes
let SHA = null; // async (string) => hex sha-256

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const DEFAULT_PIN = "2468"; // preview only; real launch replaces this with a proper login

function rand(n) {
  const bytes = RB(n);
  let s = "";
  for (let i = 0; i < n; i++) s += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return s;
}
export const newCode = () => rand(4) + "-" + rand(4);
const newId = () => rand(8).toLowerCase();
const now = () => new Date().toISOString();
const cleanCode = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^(.{4})(.{4})$/, "$1-$2");
const hashReceipt = async (r) => (await SHA(r)).slice(0, 10);

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, msg) => { throw new HttpError(status, msg); };

// ---------- sample data (all made up) ----------
const FIRST = ["Avery", "Jordan", "Morgan", "Riley", "Casey", "Taylor", "Quinn", "Parker", "Reese", "Rowan", "Skyler", "Emerson", "Hayden", "Logan", "Sage", "Dakota", "Jamie", "Kendall", "Peyton", "Drew"];
const LAST = ["Sample", "Testwell", "Demo", "Placeholder", "Mockford", "Fakely", "Trial", "Example", "Pretend", "Draftson"];

function sampleUnits(count, { weighted, prefix = "", seed = 1 }) {
  let s = seed;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const units = [];
  for (let i = 1; i <= count; i++) {
    const owner = FIRST[Math.floor(rnd() * FIRST.length)] + " " + LAST[Math.floor(rnd() * LAST.length)];
    units.push({
      id: "u" + i,
      label: prefix + (prefix ? String(100 + i) : String(i)),
      owner,
      email: owner.toLowerCase().replace(/[^a-z]/g, ".") + i + "@example.com",
      share: weighted ? [2.1, 2.6, 3.2][Math.floor(rnd() * 3)] : 1,
      code: newCode(),
    });
  }
  if (weighted) {
    const total = units.reduce((a, u) => a + u.share, 0);
    units.forEach((u) => (u.share = Math.round((u.share / total) * 100000) / 1000)); // percent, 3 decimals
  }
  return units;
}

// ---------- contacts ----------
export function normEmail(v) {
  const e = String(v || "").trim().toLowerCase();
  if (!e) return "";
  if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e)) fail(400, `"${v}" isn't a valid email address.`);
  return e;
}
export function normPhone(v) {
  const raw = String(v || "").trim();
  if (!raw) return "";
  let d = raw.replace(/\D/g, "");
  if (d.length === 11 && d[0] === "1") d = d.slice(1);
  if (d.length !== 10 || /^[01]/.test(d)) fail(400, `"${v}" isn't a valid US phone number.`);
  return "+1" + d;
}
export const showPhone = (p) => (p ? `(${p.slice(2, 5)}) ${p.slice(5, 8)}-${p.slice(8)}` : "");
const maskEmail = (e) => (e ? e.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => a + "•".repeat(Math.min(6, b.length)) + c) : "");
const maskPhone = (p) => (p ? "(•••) •••-" + p.slice(-4) : "");

// Builds an election from a community's owner roster (Owners + Contacts tabs). Used for the demo HOA
// and for real clients: each unit gets its own voter code.
export function electionFromRoster({ id, name, community, owners, contacts = [], election = {}, meetingAt = "", status = "open", sample = false, questions }) {
  const byUnit = Object.fromEntries(contacts.map((c) => [String(c.unit), c]));
  const units = owners.map((o, i) => {
    const c = byUnit[String(o.unit)] || {};
    let phone = "";
    try { phone = normPhone(c.phone); } catch { phone = ""; }
    let email = "";
    try { email = normEmail(c.email); } catch { email = ""; }
    return {
      id: "u" + (i + 1), label: String(o.unit), owner: o.owner_name || "", share: Number(o.share_pct) || 0, code: newCode(),
      email, phone, emailVerifiedAt: c.email_verified_at || null, phoneVerifiedAt: c.phone_verified_at || null,
    };
  });
  return {
    id, name, community, status, opensAt: "", closesAt: "", meetingAt,
    noticeDays: election.noticeDays ?? 30, onlineVoting: !!election.onlineVoting,
    weighted: (election.quorumBasis || "share") === "share", quorumPct: election.quorumPct ?? 50, quorumBasis: election.quorumBasis || "share",
    hideResultsUntilClosed: true, allowProxies: election.proxiesAllowed !== false, sample, roster: true,
    questions: questions || [
      { id: "q1", type: "choose", title: "Board of Directors", description: "Voted at the meeting. Proxies count toward quorum.", maxChoices: 2, allowWriteIn: false,
        options: [{ id: "o1", label: "Candidate A (sample)" }, { id: "o2", label: "Candidate B (sample)" }, { id: "o3", label: "Candidate C (sample)" }] },
    ],
    units, createdAt: new Date().toISOString(),
  };
}

function sampleElections() {
  const willow = {
    id: "willow-2027",
    name: "2027 Annual Meeting Election",
    community: "Willow Creek HOA (sample)",
    status: "open",
    opensAt: "2027-01-05T15:00:00.000Z",
    closesAt: "2027-01-26T23:00:00.000Z",
    weighted: false,
    quorumPct: 50,
    quorumBasis: "units",
    hideResultsUntilClosed: true,
    allowProxies: true,
    sample: true,
    questions: [
      { id: "q1", type: "choose", title: "Board of Directors", description: "Choose up to 3 candidates.", maxChoices: 3, allowWriteIn: true,
        options: [
          { id: "o1", label: "Avery Sample" }, { id: "o2", label: "Jordan Testwell" }, { id: "o3", label: "Morgan Demo" },
          { id: "o4", label: "Riley Placeholder" }, { id: "o5", label: "Casey Mockford" }] },
      { id: "q2", type: "yesno", title: "Approve the 2027 operating budget", description: "The budget is in the meeting packet.", maxChoices: 1,
        options: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }, { id: "abstain", label: "Abstain" }] },
      { id: "q3", type: "yesno", title: "Amend the pet rule to allow two pets per home", description: "", maxChoices: 1,
        options: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }, { id: "abstain", label: "Abstain" }] },
    ],
    units: sampleUnits(48, { weighted: false, seed: 7 }),
    createdAt: now(),
  };
  const harbor = {
    id: "harbor-2026",
    name: "Special Vote: Roof Replacement Assessment",
    community: "Harbor View Condominiums (sample)",
    status: "closed",
    opensAt: "2026-11-02T15:00:00.000Z",
    closesAt: "2026-11-23T23:00:00.000Z",
    weighted: true,
    quorumPct: 50,
    quorumBasis: "share",
    hideResultsUntilClosed: true,
    allowProxies: true,
    sample: true,
    questions: [
      { id: "q1", type: "yesno", title: "Approve a special assessment for roof replacement", description: "Votes count by each unit's ownership share.", maxChoices: 1,
        options: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }, { id: "abstain", label: "Abstain" }] },
    ],
    units: sampleUnits(36, { weighted: true, prefix: "", seed: 3 }),
    createdAt: now(),
  };
  harbor.units.forEach((u, i) => (u.label = String(101 + (i % 12) + Math.floor(i / 12) * 100)));
  const maple = {
    id: "maple-2027",
    name: "2027 Board Election (draft)",
    community: "Maple Court Townhomes (sample)",
    status: "draft",
    opensAt: "", closesAt: "",
    weighted: false, quorumPct: 20, quorumBasis: "units", hideResultsUntilClosed: true, allowProxies: true, sample: true,
    questions: [
      { id: "q1", type: "choose", title: "Board of Directors", description: "Choose 1 candidate.", maxChoices: 1, allowWriteIn: false,
        options: [{ id: "o1", label: "Parker Example" }, { id: "o2", label: "Reese Pretend" }] },
    ],
    units: sampleUnits(20, { weighted: false, seed: 11 }),
    createdAt: now(),
  };
  return [willow, harbor, maple];
}

// ---------- api ----------
export function createApi(store, { adminPin = DEFAULT_PIN, randomBytes, sha256hex, autoSeed = true, extraSamples = null, onEvent = null, deliver = null, sendMode = null } = {}) {
  // onEvent({ type, election, unit, via, ... }): told about every ballot and proxy, never the choices.
  // deliver({ kind, channel, to, subject, body, token, ... }) -> "sent" | "test" | "queued" | "failed": sends one message.
  // sendMode(): "live" or "test", shown to the manager.
  let seeding = false;
  RB = randomBytes; SHA = sha256hex;
  // entries(prefix) -> [{k, v}] in one read where the store supports it
  const entries = store.entries
    ? (p) => store.entries(p)
    : async (p) => Promise.all((await store.list(p)).map(async (k) => ({ k, v: await store.get(k) })));
  const getE = async (id) => (await store.get(`e/${id}/config`)) || fail(404, "Election not found");
  const audit = (eid, type, text, extra = {}) =>
    store.put(`e/${eid}/audit/${Date.now().toString(36).padStart(10, "0")}-${rand(4)}`, { at: now(), type, text, ...extra });

  async function saveElection(e) {
    await store.put(`e/${e.id}/config`, e);
    for (const u of e.units) await store.put(`code/${u.code}`, { e: e.id, u: u.id });
    const idx = (await store.get("elections/index")) || [];
    if (!idx.includes(e.id)) { idx.push(e.id); await store.put("elections/index", idx); }
  }

  // ----- contacts, outbox, links -----
  async function contactsOf(e) {
    const over = {};
    for (const { k, v } of await entries(`e/${e.id}/contact/`)) if (v) over[k.split("/").pop()] = v;
    const out = {};
    for (const u of e.units) {
      const base = { email: u.email || "", phone: u.phone || "", emailVerifiedAt: u.emailVerifiedAt || null, phoneVerifiedAt: u.phoneVerifiedAt || null };
      out[u.id] = { ...base, ...(over[u.id] || {}) };
    }
    return out;
  }
  const outboxKey = (eid) => `e/${eid}/outbox/${Date.now().toString(36).padStart(10, "0")}-${rand(4)}`;
  async function loadMessage(token) {
    const [eid, batch, mid] = String(token || "").split(".");
    if (!eid || !batch || !mid || !/^[a-z0-9-]+$/.test(eid)) fail(404, "This link isn't valid. Ask the manager for a new one.");
    const b = await store.get(`e/${eid}/outbox/${batch}`);
    const m = b && (b.messages || []).find((x) => x.id === mid && x.token === token);
    if (!m) fail(404, "This link isn't valid. Ask the manager for a new one.");
    const e = await getE(eid);
    const unit = e.units.find((u) => u.id === m.unit) || fail(404, "This link isn't valid.");
    return { e, unit, m: { ...m, kind: b.kind }, batch: b };
  }
  // Saves messages in batches of 100 (one document each) and gives each message its link token.
  async function saveBatches(e, kind, messages, extra = {}) {
    const base = Date.now().toString(36).padStart(10, "0") + "-" + rand(4);
    for (let i = 0, n = 0; i < messages.length || (i === 0 && n === 0); i += 100, n++) {
      const chunkId = `${base}-${n}`;
      const part = messages.slice(i, i + 100).map((m) => ({ ...m, token: `${e.id}.${chunkId}.${m.id}` }));
      await store.put(`e/${e.id}/outbox/${chunkId}`, { at: now(), kind, ...extra, ...(n ? {} : extra.first || {}), messages: part, first: undefined });
      if (i + 100 >= messages.length) break;
    }
  }

  function contactSummary(e, contacts) {
    let email = 0, phone = 0, emailV = 0, phoneV = 0, reachable = 0;
    for (const u of e.units) {
      const c = contacts[u.id];
      if (c.email) email++; if (c.phone) phone++;
      if (c.email && c.emailVerifiedAt) emailV++;
      if (c.phone && c.phoneVerifiedAt) phoneV++;
      if ((c.email && c.emailVerifiedAt) || (c.phone && c.phoneVerifiedAt)) reachable++;
    }
    return { units: e.units.length, email, phone, emailVerified: emailV, phoneVerified: phoneV, reachable, unreachable: e.units.length - reachable };
  }

  async function wipeElection(id) {
    const e = await store.get(`e/${id}/config`);
    if (e) for (const u of e.units) await store.del(`code/${u.code}`);
    for (const k of await store.list(`e/${id}/`)) await store.del(k);
  }

  async function participation(e) {
    const voted = {}, proxies = {};
    const [vk, pk] = await Promise.all([entries(`e/${e.id}/voted/`), entries(`e/${e.id}/proxy/`)]);
    vk.forEach(({ k, v }) => v && (voted[k.split("/").pop()] = v));
    pk.forEach(({ k, v }) => v && (proxies[k.split("/").pop()] = v));
    let unitsIn = 0, shareIn = 0, totalShare = 0;
    for (const u of e.units) {
      totalShare += e.weighted ? u.share : 1;
      if (voted[u.id] || proxies[u.id]) { unitsIn++; shareIn += e.weighted ? u.share : 1; }
    }
    const basisPct = e.quorumBasis === "share" && e.weighted
      ? (totalShare ? (shareIn / totalShare) * 100 : 0)
      : (e.units.length ? (unitsIn / e.units.length) * 100 : 0);
    return {
      voted, proxies,
      summary: {
        units: e.units.length, unitsIn,
        ballots: Object.keys(voted).length,
        proxies: Object.keys(proxies).length,
        sharePct: totalShare ? Math.round((shareIn / totalShare) * 1000) / 10 : 0,
        unitPct: e.units.length ? Math.round((unitsIn / e.units.length) * 1000) / 10 : 0,
        quorumPct: e.quorumPct, quorumBasis: e.weighted ? e.quorumBasis : "units",
        progressPct: Math.round(basisPct * 10) / 10,
        quorumMet: basisPct >= e.quorumPct,
      },
    };
  }

  async function tally(e) {
    const rows = (await entries(`e/${e.id}/ballot/`)).filter((r) => r.v);
    const keys = rows.map((r) => r.k);
    const ballots = rows.map((r) => r.v);
    const out = e.questions.map((q) => ({
      id: q.id, title: q.title, type: q.type, maxChoices: q.maxChoices,
      options: q.options.map((o) => ({ id: o.id, label: o.label, votes: 0, weight: 0 })),
      writeIns: {},
    }));
    for (const b of ballots) {
      if (!b) continue;
      out.forEach((q) => {
        const a = b.answers[q.id] || {};
        for (const oid of a.choices || []) {
          const o = q.options.find((x) => x.id === oid);
          if (o) { o.votes++; o.weight += b.weight; }
        }
        if (a.writeIn) {
          const w = a.writeIn.trim().toLowerCase();
          q.writeIns[w] = q.writeIns[w] || { label: a.writeIn.trim(), votes: 0, weight: 0 };
          q.writeIns[w].votes++; q.writeIns[w].weight += b.weight;
        }
      });
    }
    out.forEach((q) => {
      q.writeIns = Object.values(q.writeIns).sort((a, b) => b.votes - a.votes);
      q.options.forEach((o) => (o.weight = Math.round(o.weight * 1000) / 1000));
    });
    return { ballotCount: ballots.filter(Boolean).length, receipts: (await Promise.all(keys.map((k) => hashReceipt(k.split("/").pop())))).sort(), questions: out };
  }

  function validateAnswers(e, answers) {
    const clean = {};
    for (const q of e.questions) {
      const a = (answers || {})[q.id] || {};
      let choices = Array.isArray(a.choices) ? [...new Set(a.choices)].filter((c) => q.options.some((o) => o.id === c)) : [];
      const writeIn = q.allowWriteIn && typeof a.writeIn === "string" ? a.writeIn.trim().slice(0, 80) : "";
      const count = choices.length + (writeIn ? 1 : 0);
      if (count > q.maxChoices) fail(400, `"${q.title}" allows at most ${q.maxChoices} choice${q.maxChoices > 1 ? "s" : ""}.`);
      clean[q.id] = { choices, ...(writeIn ? { writeIn } : {}) };
    }
    return clean;
  }

  async function castFor(e, unit, answers, via, byLabel, extra = {}) {
    const marker = { at: now(), via, ...(byLabel ? { by: byLabel } : {}), ...extra };
    const ok = await store.put(`e/${e.id}/voted/${unit.id}`, marker, { onlyIfNew: true });
    if (!ok) return null;
    const receipt = rand(4) + "-" + rand(4) + "-" + rand(4);
    await store.put(`e/${e.id}/ballot/${receipt}`, { answers, weight: e.weighted ? unit.share : 1 });
    const how = via === "online" ? "voted online" + (extra.channel ? ` (${extra.channel})` : "") : via === "paper" ? "paper ballot entered by the manager" : `voted by proxy (held by ${byLabel})`;
    await audit(e.id, "ballot", `Unit ${unit.label}: ${how}`, { unit: unit.label });
    await emit(e, unit, { type: "ballot", via, channel: extra.channel || "", by: byLabel || "", at: marker.at });
    return receipt;
  }

  // Tells the host app (manager email, check-in board). A problem there never blocks a vote or proxy.
  async function emit(e, unit, ev) {
    if (!onEvent || seeding) return;
    try {
      const { summary } = await participation(e);
      await onEvent({ ...ev, unit: unit.label, summary, election: { id: e.id, name: e.name, community: e.community, linked: isLinked(e) } });
    } catch (err) { console.error("onEvent", err); }
  }
  // Elections built from the owner roster, or created by the manager, feed the check-in board. Other samples don't.
  const isLinked = (e) => !!e.roster || !e.sample;

  async function sendOne(kind, m, note = "") {
    if (!deliver) return undefined;
    try { return (await deliver({ ...m, kind, note })) || "test"; } catch (err) { console.error("deliver", err); return "failed"; }
  }
  // A single message that goes out right away, like a receipt.
  async function queueOne(e, kind, m) {
    const status = await sendOne(kind, m);
    await store.put(outboxKey(e.id), { at: now(), kind, messages: [{ id: rand(6), ...m, ...(status ? { status } : {}) }] });
  }

  // One ballot for the unit, plus the same choices for any proxies it holds and ticked.
  async function castAll(e, unit, body, extra = {}) {
    if (e.status !== "open") fail(409, e.status === "closed" ? "Voting has closed." : "Voting hasn't opened yet.");
    if (e.onlineVoting === false) fail(409, "This election takes proxies online. Voting happens at the meeting.");
    const answers = validateAnswers(e, body.answers);
    const view = await voterView(e, unit);
    if (view.voted) fail(409, "A ballot was already cast for this unit.");
    if (view.proxyGiven) fail(409, "This unit gave a proxy. Take the proxy back first if you want to vote yourself.");
    const receipts = [];
    const r = await castFor(e, unit, answers, "online", null, extra);
    if (!r) fail(409, "A ballot was already cast for this unit.");
    receipts.push({ unit: unit.label, receipt: r });
    for (const uid of Array.isArray(body.alsoFor) ? body.alsoFor : []) {
      const h = view.proxiesHeld.find((x) => x.id === uid);
      if (!h) continue;
      const pu = e.units.find((x) => x.id === uid);
      const pr = await castFor(e, pu, answers, "proxy", "unit " + unit.label);
      if (pr) receipts.push({ unit: pu.label, receipt: pr });
    }
    return receipts;
  }

  async function lookup(code) {
    const c = cleanCode(code);
    let ref = c.length === 9 ? await store.get(`code/${c}`) : null;
    if (!ref && c.length === 9) {
      // No code index entry: look through the elections themselves.
      for (const id of (await store.get("elections/index")) || []) {
        const x = await store.get(`e/${id}/config`);
        const u = x && x.units.find((y) => y.code === c);
        if (u) { ref = { e: id, u: u.id }; break; }
      }
    }
    if (!ref) fail(404, "We couldn't find that voting code. Check it and try again.");
    const e = await getE(ref.e);
    const unit = e.units.find((u) => u.id === ref.u) || fail(404, "We couldn't find that voting code.");
    return { e, unit };
  }

  async function voterView(e, unit) {
    const { voted, proxies } = await participation(e);
    const myProxy = proxies[unit.id] || null;
    const held = Object.entries(proxies)
      .filter(([uid, p]) => p.holderType === "unit" && p.holderUnit === unit.id && !voted[uid])
      .map(([uid]) => { const u = e.units.find((x) => x.id === uid); return { id: uid, label: u.label }; });
    return {
      election: {
        id: e.id, name: e.name, community: e.community, status: e.status, closesAt: e.closesAt, opensAt: e.opensAt,
        weighted: e.weighted, allowProxies: e.allowProxies, questions: e.questions,
        onlineVoting: e.onlineVoting !== false, meetingAt: e.meetingAt || "",
        resultsVisible: e.status === "closed" || !e.hideResultsUntilClosed,
      },
      unit: { id: unit.id, label: unit.label, owner: unit.owner, share: e.weighted ? unit.share : null },
      voted: voted[unit.id] ? { at: voted[unit.id].at, via: voted[unit.id].via, by: voted[unit.id].by || null } : null,
      proxyGiven: myProxy ? { at: myProxy.at, holderName: myProxy.holderName, used: !!voted[unit.id], receipt: myProxy.receipt || null } : null,
      proxiesHeld: held,
      otherUnits: e.allowProxies ? e.units.filter((u) => u.id !== unit.id).map((u) => ({ id: u.id, label: u.label })) : [],
    };
  }

  function parseHolder(e, unit, body) {
    if (body.holder === "board") return { holderType: "board", holderName: "Board secretary" };
    if (body.holder === "person") {
      const n = String(body.holderName || "").trim().slice(0, 80);
      if (n.length < 2) fail(400, "Write the name of the person who will hold your proxy.");
      return { holderType: "person", holderName: n };
    }
    const hu = e.units.find((u) => u.id === body.holder && u.id !== unit.id) || fail(400, "Pick who will hold your proxy.");
    return { holderType: "unit", holderUnit: hu.id, holderName: "Owner of unit " + hu.label };
  }

  async function giveProxy(e, unit, p, via, extra = {}) {
    if (!e.allowProxies) fail(409, "This election doesn't take proxies.");
    if (e.status !== "open") fail(409, "Proxies can only be given while the election is open.");
    if (e.meetingAt && Date.now() > Date.parse(e.meetingAt)) fail(409, "The meeting has started, so online proxies are closed.");
    if (await store.get(`e/${e.id}/voted/${unit.id}`)) fail(409, "A ballot was already cast for this unit.");
    const receipt = "P-" + rand(4) + "-" + rand(4);
    const rec = { at: now(), via, ...p, receipt, ...extra };
    const ok = await store.put(`e/${e.id}/proxy/${unit.id}`, rec, { onlyIfNew: true });
    if (!ok) fail(409, "A proxy was already received for this unit. Only one proxy counts per unit.");
    const holder = p.holderType === "board" ? "the board secretary" : p.holderType === "unit" ? p.holderName.replace("Owner of ", "") : p.holderName;
    await audit(e.id, "proxy", `Unit ${unit.label} gave a proxy to ${holder} (${via})`, { unit: unit.label });
    await emit(e, unit, { type: "proxy", via, holderType: p.holderType, holderName: p.holderName, signedName: extra.signedName || "", receipt, at: rec.at });
    return rec;
  }

  function isAdmin(headers) { return (headers["x-admin-pin"] || "") === adminPin; }

  function parseUnits(text, weighted) {
    const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) fail(400, "Add at least one unit.");
    if (lines.length > 1000) fail(400, "This preview takes up to 1,000 units.");
    const seen = new Set();
    return lines.map((line, i) => {
      const [label, owner = "", email = "", share = ""] = line.split(",").map((s) => s.trim());
      if (!label) fail(400, `Line ${i + 1} has no unit number.`);
      if (seen.has(label.toLowerCase())) fail(400, `Unit ${label} is listed twice.`);
      seen.add(label.toLowerCase());
      const sh = parseFloat(share);
      if (weighted && !(sh > 0)) fail(400, `Unit ${label} needs an ownership share (4th column).`);
      return { id: "u" + (i + 1), label, owner: owner || "Owner of " + label, email, share: weighted ? sh : 1, code: newCode() };
    });
  }

  function parseQuestions(qs) {
    if (!Array.isArray(qs) || !qs.length) fail(400, "Add at least one question.");
    return qs.slice(0, 20).map((q, i) => {
      const title = String(q.title || "").trim().slice(0, 140) || fail(400, `Question ${i + 1} needs a title.`);
      if (q.type === "yesno") {
        return { id: "q" + (i + 1), type: "yesno", title, description: String(q.description || "").slice(0, 400), maxChoices: 1,
          options: [{ id: "yes", label: "Yes" }, { id: "no", label: "No" }, { id: "abstain", label: "Abstain" }] };
      }
      const opts = (q.options || []).map((s) => String(s).trim()).filter(Boolean).slice(0, 30);
      if (opts.length < 1) fail(400, `"${title}" needs at least one candidate or option.`);
      const max = Math.max(1, Math.min(parseInt(q.maxChoices) || 1, opts.length + (q.allowWriteIn ? 1 : 0)));
      return { id: "q" + (i + 1), type: "choose", title, description: String(q.description || "").slice(0, 400), maxChoices: max,
        allowWriteIn: !!q.allowWriteIn, options: opts.map((label, j) => ({ id: "o" + (j + 1), label })) };
    });
  }

  async function seed() {
    seeding = true;
    try { return await seedAll(); } finally { seeding = false; }
  }
  async function seedAll() {
    for (const id of ((await store.get("elections/index")) || [])) await wipeElection(id);
    await store.put("elections/index", []);
    const els = [...(extraSamples ? await extraSamples() : []), ...sampleElections()];
    for (const e of els) await saveElection(e);
    // sample activity, all made up
    const pickAnswers = (e, i) => {
      const a = {};
      e.questions.forEach((q) => {
        if (q.type === "yesno") a[q.id] = { choices: [["yes", "yes", "no", "yes", "abstain"][i % 5]] };
        else a[q.id] = { choices: q.options.filter((_, j) => (i + j) % 2 === 0).slice(0, q.maxChoices).map((o) => o.id) };
      });
      return a;
    };
    const willow = els.find((e) => e.id === "willow-2027");
    for (let i = 0; i < 14; i++) await castFor(willow, willow.units[i * 3], pickAnswers(willow, i), i % 4 === 0 ? "paper" : "online");
    for (const [from, to] of [[1, 4], [7, 4], [10, 22]]) {
      await store.put(`e/${willow.id}/proxy/${willow.units[from].id}`, { at: now(), holderType: "unit", holderUnit: willow.units[to].id, holderName: "Owner of unit " + willow.units[to].label, via: "online" });
      await audit(willow.id, "proxy", `Unit ${willow.units[from].label} gave a proxy to unit ${willow.units[to].label}`);
    }
    await store.put(`e/${willow.id}/proxy/${willow.units[13].id}`, { at: now(), holderType: "board", holderName: "Board secretary", via: "paper" });
    await audit(willow.id, "proxy", `Unit ${willow.units[13].label} gave a proxy to the board secretary (paper)`);
    const harbor = els.find((e) => e.id === "harbor-2026");
    for (let i = 0; i < 25; i++) await castFor(harbor, harbor.units[i], pickAnswers(harbor, i), "online");
    await audit(harbor.id, "status", "Voting closed (sample)");
    return els.map((e) => e.id);
  }

  // ---------- routes ----------
  async function handle(method, path, body = {}, headers = {}) {
    const parts = path.replace(/^\/?api\/?/, "").split("/").filter(Boolean);
    const [a, b, c] = parts;

    if (method === "GET" && a === "health") return { ok: true };

    if (method === "GET" && a === "demo") {
      let idx = (await store.get("elections/index")) || [];
      if (!idx.length && autoSeed) { await seed(); idx = (await store.get("elections/index")) || []; }
      const out = [];
      for (const id of idx) {
        const e = await store.get(`e/${id}/config`);
        if (!e || !e.sample || e.status !== "open") continue;
        const { voted, proxies } = await participation(e);
        const fresh = e.units.filter((u) => !voted[u.id] && !proxies[u.id]).slice(0, 3);
        const holder = e.units.find((u) => Object.values(proxies).some((p) => p.holderUnit === u.id && !voted[u.id]) && !voted[u.id]);
        out.push({ id, community: e.community, name: e.name,
          codes: fresh.map((u) => ({ label: u.label, code: u.code })),
          proxyHolder: holder ? { label: holder.label, code: holder.code } : null });
      }
      const closed = [];
      for (const id of idx) { const e = await store.get(`e/${id}/config`); if (e && e.status === "closed") closed.push({ id, community: e.community, name: e.name }); }
      return { empty: !idx.length, open: out, closed, adminPinHint: adminPin === DEFAULT_PIN ? DEFAULT_PIN : null };
    }

    // ----- voter -----
    if (a === "vote") {
      const { e, unit } = await lookup(body.code);
      if (method === "POST" && b === "lookup") return voterView(e, unit);
      if (method === "POST" && b === "cast") {
        const receipts = await castAll(e, unit, body, { channel: "voting code" });
        return { ok: true, receipts };
      }
      if (method === "POST" && b === "proxy") {
        await giveProxy(e, unit, parseHolder(e, unit, body), "voting code");
        return voterView(e, unit);
      }
      if (method === "POST" && b === "revoke") {
        if (e.status !== "open") fail(409, "Voting isn't open.");
        const view = await voterView(e, unit);
        if (!view.proxyGiven) fail(409, "This unit hasn't given a proxy.");
        if (view.voted) fail(409, "The proxy was already used, so it can't be taken back.");
        await store.del(`e/${e.id}/proxy/${unit.id}`);
        await audit(e.id, "proxy", `Unit ${unit.label} took back its proxy`);
        await emit(e, unit, { type: "proxy_revoked", via: "voting code", at: now() });
        return voterView(e, unit);
      }
    }

    // ----- owner links from email or text -----
    if (a === "link" && method === "POST") {
      const { e, unit, m } = await loadMessage(body.token);
      const contacts = await contactsOf(e);
      const c = contacts[unit.id];
      if (m.kind === "verify") {
        if (b !== "open") fail(400, "Not found");
        const field = m.channel === "sms" ? "phone" : "email";
        if (c[field] !== m.to) fail(409, "This contact was changed after the link was sent. Ask the manager for a new link.");
        const already = !!c[field + "VerifiedAt"];
        if (!already) {
          const cur = (await store.get(`e/${e.id}/contact/${unit.id}`)) || {};
          await store.put(`e/${e.id}/contact/${unit.id}`, { ...cur, [field]: m.to, [field + "VerifiedAt"]: now() });
          await audit(e.id, "contact", `Unit ${unit.label}: ${field === "phone" ? "phone" : "email"} verified by link`);
        }
        return { kind: "verify", community: e.community, unit: unit.label, channel: m.channel, shown: field === "phone" ? maskPhone(m.to) : maskEmail(m.to), already };
      }
      if (m.kind !== "notice") fail(404, "This link isn't valid.");
      const expired = m.exp && Date.now() > Date.parse(m.exp);
      const used = await store.get(`e/${e.id}/linkuse/${m.id}`);
      if (b === "open") {
        const view = await voterView(e, unit);
        return { kind: "notice", channel: m.channel, shown: m.channel === "sms" ? maskPhone(m.to) : maskEmail(m.to), expired, used: !!used, exp: m.exp, view };
      }
      if (b === "proxy" || b === "cast") {
        if (expired) fail(409, "This link has expired. Ask the manager for a new one.");
        if (used) fail(409, "This link was already used.");
        const sig = String(body.signature || "").trim().slice(0, 80);
        if (!body.confirmOwner) fail(400, `Confirm that you own unit ${unit.label} or are authorized to act for its owner.`);
        if (sig.length < 2) fail(400, `Type your full name to sign the ${b === "cast" ? "ballot" : "proxy"}.`);
        const from = m.channel === "sms" ? "text link" : "email link";
        const sentTo = m.channel === "sms" ? maskPhone(m.to) : maskEmail(m.to);
        // The confirmation goes to the owner's verified email, or back to the number that got the link.
        const to = c.email && c.emailVerifiedAt ? { channel: "email", to: c.email } : { channel: m.channel, to: m.to };
        const confirm = (subject, text, sms) => queueOne(e, "receipt", { unit: unit.id, label: unit.label, ...to, subject: to.channel === "email" ? subject : "", body: to.channel === "email" ? text : sms });
        const shownTo = to.channel === "email" ? maskEmail(to.to) : maskPhone(to.to);
        if (b === "cast") {
          const receipts = await castAll(e, unit, body, { channel: from, signedName: sig, sentTo });
          await store.put(`e/${e.id}/linkuse/${m.id}`, { at: now() }, { onlyIfNew: true });
          // The receipt code stays on the owner's screen: sending it would let someone match a unit to its ballot.
          await confirm(`${e.community}: we received your ballot for unit ${unit.label}`,
            `Your ballot for unit ${unit.label} in ${e.name} was received. Your choices are secret and aren't in this message. If you didn't send this, contact your manager right away.`,
            `${e.community}: ballot for unit ${unit.label} received. If this wasn't you, contact your manager.`);
          return { ok: true, receipts, confirmedTo: shownTo };
        }
        const rec = await giveProxy(e, unit, parseHolder(e, unit, body), from, { signedName: sig, linkId: m.id, sentTo });
        await store.put(`e/${e.id}/linkuse/${m.id}`, { at: now() }, { onlyIfNew: true });
        await confirm(`${e.community}: we received your proxy for unit ${unit.label}`,
          `Your proxy for unit ${unit.label} was received on ${new Date(rec.at).toLocaleString("en-US", { timeZone: "America/Chicago", dateStyle: "medium", timeStyle: "short" })} Central time. Proxy holder: ${rec.holderName}. Receipt ${rec.receipt}. If you didn't send this, contact your manager right away.`,
          `${e.community}: proxy for unit ${unit.label} received. Holder: ${rec.holderName}. Receipt ${rec.receipt}.`);
        const emailedTo = shownTo;
        return { ok: true, receipt: rec.receipt, holderName: rec.holderName, at: rec.at, emailedTo };
      }
    }

    // ----- public results -----
    if (method === "GET" && a === "results" && b) {
      const e = await getE(b);
      if (e.status !== "closed" && e.hideResultsUntilClosed) fail(403, "Results show here once voting closes.");
      const { summary } = await participation(e);
      return { election: { id: e.id, name: e.name, community: e.community, status: e.status, weighted: e.weighted, closesAt: e.closesAt }, summary, tally: await tally(e) };
    }

    // ----- admin -----
    if (a === "admin") {
      if (!isAdmin(headers)) fail(401, "That PIN didn't work.");
      if (method === "POST" && b === "login") return { ok: true };
      if (method === "POST" && b === "reset") return { ok: true, elections: await seed() };
      if (method === "GET" && b === "elections" && !c) {
        let idx = (await store.get("elections/index")) || [];
        if (!idx.length && autoSeed) { await seed(); idx = (await store.get("elections/index")) || []; }
        const out = [];
        for (const id of idx) {
          const e = await store.get(`e/${id}/config`); if (!e) continue;
          const { summary } = await participation(e);
          out.push({ id, name: e.name, community: e.community, status: e.status, summary });
        }
        return { elections: out };
      }
      if (method === "POST" && b === "elections" && !c) {
        const weighted = !!body.weighted;
        const e = {
          id: newId(),
          name: String(body.name || "").trim().slice(0, 120) || fail(400, "Give the election a name."),
          community: String(body.community || "").trim().slice(0, 120) || fail(400, "Add the community's name."),
          status: "draft",
          opensAt: body.opensAt || "", closesAt: body.closesAt || "",
          weighted,
          quorumPct: Math.max(0, Math.min(100, parseFloat(body.quorumPct) || 0)),
          quorumBasis: weighted && body.quorumBasis === "share" ? "share" : "units",
          hideResultsUntilClosed: body.hideResultsUntilClosed !== false,
          allowProxies: body.allowProxies !== false,
          questions: parseQuestions(body.questions),
          units: parseUnits(body.units, weighted),
          createdAt: now(),
        };
        await saveElection(e);
        await audit(e.id, "status", "Election created");
        return { id: e.id };
      }
      if (b === "elections" && c) {
        const e = await getE(c);
        const action = parts[3];
        if (method === "GET" && !action) {
          const { voted, proxies, summary } = await participation(e);
          const contacts = await contactsOf(e);
          const showTally = e.status === "closed" || !e.hideResultsUntilClosed;
          return {
            election: { ...e, units: undefined, linked: isLinked(e) },
            sendMode: sendMode ? sendMode() : "none",
            units: e.units.map((u) => ({
              id: u.id, label: u.label, owner: u.owner, email: u.email, share: u.share, code: u.code,
              status: voted[u.id] ? (voted[u.id].via === "proxy" ? "proxyvote" : "voted") : proxies[u.id] ? "proxy" : "none",
              via: voted[u.id] ? voted[u.id].via : null, channel: voted[u.id] ? voted[u.id].channel || "" : "", at: (voted[u.id] || proxies[u.id] || {}).at || null,
              proxyHolder: proxies[u.id] ? proxies[u.id].holderName : null,
              contact: { ...contacts[u.id], phoneShown: showPhone(contacts[u.id].phone) },
              proxy: proxies[u.id] ? { ...proxies[u.id], checks: {
                unitMatches: true, firstForUnit: true, notVoted: !voted[u.id],
                beforeMeeting: !e.meetingAt || Date.parse(proxies[u.id].at) <= Date.parse(e.meetingAt),
                signed: proxies[u.id].via === "paper" || proxies[u.id].via === "voting code" || proxies[u.id].via === "online" || !!proxies[u.id].signedName,
                verifiedContact: proxies[u.id].via.endsWith("link"),
              } } : null,
            })),
            summary,
            contactSummary: contactSummary(e, contacts),
            tally: showTally ? await tally(e) : { hidden: true, ballotCount: summary.ballots },
          };
        }
        if (method === "POST" && action === "contact") {
          const unit = e.units.find((u) => u.id === body.unit) || fail(400, "Pick a unit.");
          const email = normEmail(body.email), phone = normPhone(body.phone);
          const c = (await contactsOf(e))[unit.id];
          const next = {
            email, phone,
            emailVerifiedAt: email && email === c.email ? c.emailVerifiedAt : null,
            phoneVerifiedAt: phone && phone === c.phone ? c.phoneVerifiedAt : null,
          };
          await store.put(`e/${e.id}/contact/${unit.id}`, next);
          const changed = [email !== c.email && "email", phone !== c.phone && "phone"].filter(Boolean);
          if (changed.length) await audit(e.id, "contact", `Unit ${unit.label}: ${changed.join(" and ")} changed by the manager, needs verifying`);
          return { ok: true, contact: { ...next, phoneShown: showPhone(next.phone) } };
        }
        if (method === "POST" && action === "send-verification") {
          const contacts = await contactsOf(e);
          const messages = [];
          for (const u of e.units) {
            const c = contacts[u.id];
            for (const [field, channel] of [["email", "email"], ["phone", "sms"]]) {
              if (!c[field] || c[field + "VerifiedAt"]) continue;
              if (body.unit && body.unit !== u.id) continue;
              const id = rand(6);
              messages.push({ id, unit: u.id, label: u.label, channel, to: c[field],
                subject: channel === "email" ? `${e.community}: please confirm your email for unit ${u.label}` : "",
                body: channel === "email"
                  ? `Please confirm this email address for unit ${u.label} so the association can send you meeting notices. Tap the link to confirm. If you don't own this unit, ignore this message.`
                  : `${e.community}: confirm this number for unit ${u.label} meeting notices. Tap the link. Reply STOP to opt out.` });
            }
          }
          if (!messages.length) fail(409, "Every saved email and phone is already verified.");
          await saveBatches(e, "verify", messages);
          await audit(e.id, "contact", `Verification requests queued: ${messages.length}`);
          return { ok: true, count: messages.length };
        }
        if (method === "POST" && action === "send-notice") {
          if (e.status !== "open") fail(409, "Open the election before sending the notice.");
          const meetingAt = body.meetingAt || e.meetingAt;
          const mt = Date.parse(meetingAt);
          if (!mt) fail(400, "Set the meeting date and time.");
          const days = Math.floor((mt - Date.now()) / 86400000);
          const need = e.noticeDays || 30;
          if (days < need) fail(409, `The meeting is ${days} days away. This election is set to give at least ${need} days' notice, so move the meeting date.`);
          const channels = (Array.isArray(body.channels) ? body.channels : ["email"]).filter((c) => c === "email" || c === "sms");
          if (!channels.length) fail(400, "Pick email, text, or both.");
          const contacts = await contactsOf(e);
          const { voted, proxies } = await participation(e);
          const when = new Date(mt).toLocaleString("en-US", { timeZone: "America/Chicago", weekday: "long", month: "long", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });
          const does = e.onlineVoting === false ? "give a proxy" : e.allowProxies ? "vote or give a proxy" : "vote";
          const messages = [], skipped = [];
          for (const u of e.units) {
            if (voted[u.id] || proxies[u.id]) continue;
            const c = contacts[u.id];
            let sent = false;
            for (const ch of channels) {
              const field = ch === "sms" ? "phone" : "email";
              if (!c[field] || !c[field + "VerifiedAt"]) continue;
              const id = rand(6);
              messages.push({ id, unit: u.id, label: u.label, channel: ch, to: c[field], exp: meetingAt,
                subject: ch === "email" ? `Notice of ${e.community} annual meeting, ${when}` : "",
                body: ch === "email"
                  ? `The annual meeting of ${e.community} owners is ${when} Central time. If you can't attend, you can ${does} online so your unit counts toward quorum. Your private link for unit ${u.label} is below. It works once, until the meeting starts.`
                  : `${e.community} meeting ${when} CT. ${does[0].toUpperCase() + does.slice(1)} online for unit ${u.label}: tap your private link. Reply STOP to opt out.` });
              sent = true;
            }
            if (!sent) skipped.push(u.label);
          }
          e.meetingAt = new Date(mt).toISOString();
          e.noticeSentAt = now();
          await store.put(`e/${e.id}/config`, e);
          await saveBatches(e, "notice", messages, { meetingAt: e.meetingAt, channels, note: String(body.message || "").slice(0, 600), first: { skipped } });
          await audit(e.id, "notice", `Meeting notice queued for ${messages.length} messages, ${days} days before the meeting. ${skipped.length} units need a printed notice.`);
          return { ok: true, count: messages.length, skipped, days };
        }
        // Sends the next few queued messages. The manager page calls this until nothing is left, so a big
        // community never runs into a server time limit. Each message is sent once.
        if (method === "POST" && action === "deliver") {
          if (!deliver) return { done: 0, remaining: 0, mode: "none" };
          const limit = Math.max(1, Math.min(25, parseInt(body.limit) || 10));
          let done = 0, remaining = 0; const counts = {};
          for (const { k, v } of (await entries(`e/${e.id}/outbox/`)).sort((x, y) => (x.k < y.k ? -1 : 1))) {
            if (!v || !["notice", "verify"].includes(v.kind)) continue;
            let touched = false;
            for (const m of v.messages) {
              if (m.status) continue;
              if (done >= limit) { remaining++; continue; }
              m.status = await sendOne(v.kind, m, v.note || "");
              counts[m.status] = (counts[m.status] || 0) + 1; done++; touched = true;
            }
            if (touched) await store.put(k, v);
          }
          return { done, remaining, counts, mode: sendMode ? sendMode() : "none" };
        }
        if (method === "GET" && action === "outbox") {
          const rows = (await entries(`e/${e.id}/outbox/`)).filter((r) => r.v).sort((x, y) => (x.k < y.k ? 1 : -1));
          // Once messages really go out, only the owner has the private link. The manager can't open it as them.
          const live = sendMode && sendMode() === "live";
          return { batches: rows.map((r) => ({ id: r.k.split("/").pop(), ...r.v, messages: live ? r.v.messages.map(({ token, ...m }) => m) : r.v.messages })) };
        }
        if (method === "POST" && action === "reject-proxy") {
          const unit = e.units.find((u) => u.id === body.unit) || fail(400, "Pick a unit.");
          const reason = String(body.reason || "").trim().slice(0, 200) || fail(400, "Say why the proxy is rejected.");
          if (await store.get(`e/${e.id}/voted/${unit.id}`)) fail(409, "That proxy was already used to vote.");
          if (!(await store.get(`e/${e.id}/proxy/${unit.id}`))) fail(404, "No proxy on file for that unit.");
          await store.del(`e/${e.id}/proxy/${unit.id}`);
          await audit(e.id, "proxy", `Unit ${unit.label}: proxy rejected by the manager. Reason: ${reason}`);
          await emit(e, unit, { type: "proxy_rejected", via: "manager", at: now() });
          return { ok: true };
        }
        if (method === "GET" && action === "audit") {
          const rows = (await entries(`e/${e.id}/audit/`)).sort((x, y) => (x.k < y.k ? 1 : -1));
          return { audit: rows.map((r) => r.v).filter(Boolean) };
        }
        if (method === "POST" && action === "status") {
          const to = body.status;
          const allowed = { draft: ["open"], open: ["closed"], closed: [] };
          if (!allowed[e.status].includes(to)) fail(409, `Can't move from ${e.status} to ${to}.`);
          e.status = to;
          if (to === "open" && !e.opensAt) e.opensAt = now();
          if (to === "closed") e.closesAt = now();
          await store.put(`e/${e.id}/config`, e);
          await audit(e.id, "status", to === "open" ? "Voting opened by the manager" : "Voting closed by the manager");
          return { ok: true };
        }
        if (method === "POST" && action === "paper-ballot") {
          if (e.status !== "open") fail(409, "Voting isn't open.");
          const unit = e.units.find((u) => u.id === body.unit) || fail(400, "Pick a unit.");
          const answers = validateAnswers(e, body.answers);
          const r = await castFor(e, unit, answers, "paper");
          if (!r) fail(409, `A ballot was already cast for unit ${unit.label}.`);
          return { ok: true, receipt: r };
        }
        if (method === "POST" && action === "paper-proxy") {
          const unit = e.units.find((u) => u.id === body.unit) || fail(400, "Pick a unit.");
          await giveProxy(e, unit, parseHolder(e, unit, body), "paper");
          return { ok: true };
        }
        if (method === "POST" && action === "delete") {
          if (e.sample) fail(409, "Sample elections come back with Reset sample data.");
          await wipeElection(e.id);
          await store.del(`e/${e.id}/config`);
          const idx = ((await store.get("elections/index")) || []).filter((x) => x !== e.id);
          await store.put("elections/index", idx);
          return { ok: true };
        }
      }
    }
    fail(404, "Not found");
  }

  return {
    // For the check-in board: elections that feed it, and which units are in (never the choices).
    async linkedElections() {
      let idx = (await store.get("elections/index")) || [];
      if (!idx.length && autoSeed) { await seed(); idx = (await store.get("elections/index")) || []; }
      const out = [];
      for (const id of idx) { const e = await store.get(`e/${id}/config`); if (e && isLinked(e)) out.push({ id, name: e.name, status: e.status }); }
      return out;
    },
    async unitsIn(id) {
      const e = await store.get(`e/${id}/config`);
      if (!e || !isLinked(e)) return null;
      const { voted, proxies } = await participation(e);
      return e.units.filter((u) => voted[u.id] || proxies[u.id]).map((u) => voted[u.id]
        ? { unit: u.label, as: "ballot", method: voted[u.id].via === "paper" ? "paper" : "online", at: voted[u.id].at }
        : { unit: u.label, as: "proxy", via: proxies[u.id].via === "paper" ? "paper" : "online", at: proxies[u.id].at, holder_type: proxies[u.id].holderType, holder_name: proxies[u.id].holderName });
    },
    async handle(method, path, body, headers) {
      try { return { status: 200, json: await handle(method, path, body, headers) }; }
      catch (err) {
        if (err instanceof HttpError) return { status: err.status, json: { error: err.message } };
        console.error(err);
        return { status: 500, json: { error: "Something went wrong. Please try again." } };
      }
    },
    seed,
  };
}
