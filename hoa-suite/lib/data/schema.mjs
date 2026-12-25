// The tabs (Google Sheets) or tables (Excel in Microsoft 365) every client's data file has.
// Column order here is the order written into the header row. The first column is the key.
// Types: s = text, n = number, b = TRUE/FALSE, j = JSON list (vehicles, pets), d = date/time (ISO text).
// Each column: [type, what goes in it, allowed values (list) or a rule (string)].
// This file is the single source for the code, the data templates and the Google Sheet template.

const UNIT = ["s", "Unit number exactly as on the owner roster, kept as text (101, 1101, B-12).", "unit"];
const WHEN = (what) => ["d", what + " Date and time, for example 2027-01-15 14:30. The system writes ISO time.", "date"];

export const SCHEMA = {
  Settings: {
    key: "setting",
    about: "Community rules the modules check. A value here overrides the client's settings file. Leave a value blank to use the settings file.",
    cols: {
      setting: ["s", "The setting's name. Don't change these names.", "setting"],
      value: ["s", "The value for this community.", "text"],
    },
  },
  Owners: {
    key: "unit",
    about: "One row per unit. The owner roster every module checks against.",
    cols: {
      unit: UNIT,
      owner_name: ["s", "Owner of record, as on the deed (person, trust or company).", "text"],
      share_pct: ["n", "Ownership percent from the declaration, for example 0.62 for 0.62%. All units together should add up to 100.", "0 to 100"],
      occupancy: ["s", "Who lives in the unit.", ["owner_occupied", "leased", "vacant"]],
      mailing_address: ["s", "Owner's mailing address for printed notices, if not the unit.", "text"],
      notes: ["s", "Anything staff should know.", "text"],
    },
  },
  Contacts: {
    key: "unit",
    about: "How to reach each unit's owner, and whether each contact is verified. One row per unit.",
    cols: {
      unit: UNIT,
      email: ["s", "Owner's email address.", "email"],
      email_verified_at: WHEN("When the owner confirmed this email. Blank if not confirmed."),
      phone: ["s", "Owner's mobile number, 10 digits, for example 214-555-0100.", "text"],
      phone_verified_at: WHEN("When the owner confirmed this phone. Blank if not confirmed."),
      electronic_notice_consent: ["b", "TRUE if the owner agreed to get notices by email or text.", ["TRUE", "FALSE"]],
      preferred_channel: ["s", "How the owner prefers to get notices.", ["email", "text", "mail"]],
      notes: ["s", "Anything staff should know.", "text"],
    },
  },
  Documents: {
    key: "id",
    about: "Governing documents: declaration, bylaws, rules and regulations, policies. The files live in the community's documents folder; this tab lists them.",
    cols: {
      id: ["s", "Document id. The system fills it when staff add a document, or you choose one like rules-2027.", "text"],
      title: ["s", "Title residents see, for example Rules and Regulations.", "text"],
      type: ["s", "Kind of document.", ["declaration", "bylaws", "rules", "policy", "architectural", "budget", "minutes", "form", "other"]],
      effective_date: ["s", "Date it took effect, for example 2027-01-01.", "text"],
      version: ["s", "Version or amendment, for example 2 or Amended 2026.", "text"],
      visibility: ["s", "Who can see it. Staff-only documents never show to residents or the chatbot.", ["residents", "staff"]],
      status: ["s", "current is the one in force. Older versions are superseded.", ["current", "superseded", "draft"]],
      file_ref: ["s", "The file in the documents folder. The system fills it on upload. To link a file already there, write gdrive: or graph: and the file's id.", "text"],
      file_name: ["s", "File name residents download.", "text"],
      summary: ["s", "One or two sentences about what it covers.", "text"],
      text: ["s", "The document's text, so the chatbot can answer from it and name the section. Keep headings like Section 3. Pets. Up to 30,000 characters.", "text"],
      added_at: WHEN("When it was added."),
      added_by: ["s", "Who added it.", "text"],
    },
  },
  Households: {
    key: "id",
    about: "Household registrations from the chatbot or portal.",
    cols: {
      id: ["s", "Registration id. The system fills it.", "auto"],
      created_at: WHEN("When it was sent."),
      unit: UNIT,
      resident_type: ["s", "Owner or tenant.", ["owner", "tenant"]],
      contact_name: ["s", "Name of the person registering.", "text"],
      email: ["s", "Their email.", "email"],
      phone: ["s", "Their phone.", "text"],
      adults: ["n", "Adults living in the unit.", "0 to 20"],
      children: ["n", "Children living in the unit.", "0 to 20"],
      vehicles: ["j", "Cars, written by the system as a list (make, model, color, plate).", "auto"],
      pets: ["j", "Pets, written by the system as a list (type, breed, weight).", "auto"],
      status: ["s", "Where the registration stands.", ["pending", "approved", "board_review", "rejected"]],
      review_reasons: ["j", "Why it needs board review, written by the system.", "auto"],
      verified_by: ["s", "How the unit was checked (owner_email_match, staff, not_verified).", "text"],
    },
  },
  Requests: {
    key: "id",
    about: "Resident service requests. The id is the tracking code residents use.",
    cols: {
      id: ["s", "Tracking code. The system fills it.", "auto"],
      created_at: WHEN("When it was sent."),
      updated_at: WHEN("Last change."),
      unit: UNIT,
      name: ["s", "Resident's name.", "text"],
      email: ["s", "Resident's email.", "email"],
      phone: ["s", "Resident's phone.", "text"],
      category: ["s", "Kind of request.", ["maintenance", "move_in_out", "parking_vehicle", "general"]],
      urgency: ["s", "How soon. Urgent means water, fire, no heat or safety.", ["urgent", "normal", "whenever"]],
      description: ["s", "What the resident wrote.", "text"],
      status: ["s", "Where it stands.", ["received", "in_progress", "done"]],
      work_order_id: ["s", "Work order made from this request, if any.", "text"],
    },
  },
  Incidents: {
    key: "id",
    about: "Incident reports such as parking violations and visitor cars over the limit.",
    cols: {
      id: ["s", "Incident id. The system fills it.", "auto"],
      created_at: WHEN("When it was reported."),
      updated_at: WHEN("Last change."),
      type: ["s", "Kind of incident.", ["parking_violation", "visitor_over_limit", "noise", "other"]],
      unit: ["s", "Unit involved, if known.", "unit"],
      location: ["s", "Where it happened (space number, building, area).", "text"],
      plate: ["s", "License plate, if a car.", "text"],
      vehicle: ["s", "Car description (color, make, model).", "text"],
      arrived_at: WHEN("When a visitor car arrived."),
      hours_parked: ["n", "Hours the visitor car has been parked. The system works it out.", "0 or more"],
      over_limit: ["b", "TRUE if a visitor car is past the visitor limit.", ["TRUE", "FALSE"]],
      description: ["s", "What happened.", "text"],
      reported_by: ["s", "Who reported it.", "text"],
      contact: ["s", "Reporter's email or phone.", "text"],
      status: ["s", "Where it stands.", ["open", "assigned", "closed"]],
      work_order_id: ["s", "Work order made from this incident, if any.", "text"],
    },
  },
  WorkOrders: {
    key: "id",
    about: "Work orders for outside vendors, made from incidents or requests.",
    cols: {
      id: ["s", "Work order id. The system fills it.", "auto"],
      created_at: WHEN("When it was made."),
      updated_at: WHEN("Last change."),
      source_type: ["s", "What it was made from.", ["incident", "request", "other"]],
      source_id: ["s", "The incident or request id.", "text"],
      vendor_id: ["s", "Vendor id from the Vendors tab.", "vendor"],
      title: ["s", "Short title.", "text"],
      details: ["s", "What the vendor should do.", "text"],
      due_date: ["s", "Date it's due, for example 2027-01-20.", "text"],
      status: ["s", "Where it stands.", ["open", "assigned", "in_progress", "done", "cancelled"]],
      notes: ["s", "Staff notes.", "text"],
    },
  },
  Vendors: {
    key: "id",
    about: "The vendors staff can assign work orders to.",
    cols: {
      id: ["s", "Short id you choose, for example tow-1 or plumb-1.", "text"],
      name: ["s", "Company name.", "text"],
      trade: ["s", "What they do.", ["towing", "plumbing", "electrical", "hvac", "landscaping", "pest_control", "locksmith", "cleaning", "general"]],
      email: ["s", "Where work orders go.", "email"],
      phone: ["s", "Phone.", "text"],
      active: ["b", "TRUE if staff can assign work to them.", ["TRUE", "FALSE"]],
    },
  },
  Proxies: {
    key: "id",
    about: "Proxies received for an election (from the check-in board or paper).",
    cols: {
      id: ["s", "Proxy id. The system fills it (election and unit).", "auto"],
      election: ["s", "Election id, for example 2027-annual.", "text"],
      unit: UNIT,
      holder_type: ["s", "Who holds the proxy.", ["board", "unit", "person"]],
      holder_name: ["s", "Name of the proxy holder.", "text"],
      via: ["s", "How it came in.", ["paper", "online", "in_person"]],
      received_at: WHEN("When it was received."),
      status: ["s", "Where it stands.", ["received", "rejected", "used"]],
    },
  },
  Ballots: {
    key: "id",
    about: "Which units turned in a ballot. Never the choices, so the vote stays secret.",
    cols: {
      id: ["s", "Ballot record id. The system fills it (election and unit).", "auto"],
      election: ["s", "Election id, for example 2027-annual.", "text"],
      unit: UNIT,
      method: ["s", "How it came in.", ["paper", "online", "in_person"]],
      received_at: WHEN("When it was received."),
    },
  },
  Outbox: {
    key: "id",
    about: "Every email or text the system sends, and replies that come back. In test mode nothing leaves this tab. The system fills it.",
    cols: {
      id: ["s", "Message id.", "auto"],
      created_at: WHEN("When it was made."),
      channel: ["s", "Email or text.", ["email", "text"]],
      to: ["s", "Recipient.", "text"],
      subject: ["s", "Subject line (email).", "text"],
      body: ["s", "Message text.", "text"],
      related: ["s", "What it's about (request, incident, work order id).", "text"],
      status: ["s", "test = kept here only. reply = a text or email that came back.", ["test", "queued", "sent", "failed", "reply"]],
    },
  },
  ChatLeads: {
    key: "id",
    about: "Messages left with the chatbot's Talk to management form.",
    cols: {
      id: ["s", "Message id. The system fills it.", "auto"],
      created_at: WHEN("When it was sent."),
      name: ["s", "Their name.", "text"],
      contact: ["s", "Their email or phone.", "text"],
      unit: ["s", "Their unit, if given.", "unit"],
      message: ["s", "What they wrote.", "text"],
      status: ["s", "Where it stands.", ["new", "contacted", "closed"]],
    },
  },
  Properties: {
    key: "id",
    about: "Buildings or addresses whose county appraisal records the app keeps current. One row per street address, in Collin or Dallas County.",
    cols: {
      id: ["s", "Short id you choose, for example bldg-a.", "text"],
      name: ["s", "Name staff see, for example Building A.", "text"],
      county: ["s", "Which appraisal district has it.", ["collin", "dallas"]],
      street_number: ["s", "Street number as the county lists it, for example 100.", "text"],
      street_name: ["s", "Street name without the number, for example Example Street. Suffixes like Ln or Dr are optional.", "text"],
      city: ["s", "City, to narrow the search if the street name is common.", "text"],
      zip: ["s", "ZIP code, to narrow the search.", "text"],
      unit_prefix: ["s", "Put in front of the county's unit number to match your roster, for example A- when the roster says A-101 and the county says 101.", "text"],
      paused: ["b", "TRUE to leave this address out of the sync for now. Blank or FALSE keeps it in.", ["TRUE", "FALSE"]],
      notes: ["s", "Anything staff should know.", "text"],
    },
  },
  CountyLinks: {
    key: "unit",
    about: "Which county account goes with each unit. The sync fills it from the Properties tab. Staff can type an account number and set match to manual, and the sync then leaves that row alone.",
    cols: {
      unit: UNIT,
      property_id: ["s", "Property id from the Properties tab.", "text"],
      county: ["s", "Which appraisal district.", ["collin", "dallas"]],
      account_id: ["s", "The county's account or property id (Collin propID, Dallas account number).", "text"],
      match: ["s", "auto = found by the sync from the address and unit. manual = typed by staff, never changed by the sync.", ["auto", "manual"]],
      situs: ["s", "The property address as the county lists it.", "text"],
      linked_at: WHEN("When the link was made."),
    },
  },
  CountyRecords: {
    key: "unit",
    about: "The latest county appraisal record for each unit. The sync writes this tab. It never changes the Owners or Contacts tabs.",
    cols: {
      unit: UNIT,
      county: ["s", "Which appraisal district.", ["collin", "dallas"]],
      account_id: ["s", "The county's account or property id.", "text"],
      owner_name: ["s", "Owner of record at the county.", "text"],
      owner_name_2: ["s", "Second owner line at the county.", "text"],
      owner_mailing: ["s", "Owner's mailing address at the county.", "text"],
      situs: ["s", "Property address at the county.", "text"],
      value_year: ["s", "Tax year of the values.", "text"],
      market_value: ["n", "Market value in dollars.", "0 or more"],
      appraised_value: ["n", "Appraised value in dollars, where the county gives one.", "0 or more"],
      assessed_value: ["n", "Assessed (taxable before exemptions) value in dollars, where the county gives one.", "0 or more"],
      homestead: ["b", "TRUE if the county shows a homestead exemption, which usually means the owner lives there.", ["TRUE", "FALSE"]],
      exemptions: ["s", "Exemption codes from the county.", "text"],
      deed_date: ["s", "Date of the latest deed or transfer at the county.", "text"],
      owner_since: ["s", "Date the county shows this owner taking effect, where it gives one.", "text"],
      county_data_date: ["s", "Date of the county's data.", "text"],
      roster_match: ["b", "TRUE if the county owner matches the owner on the Owners tab.", ["TRUE", "FALSE"]],
      changed_at: WHEN("When this record last changed here. The sync only rewrites a row when something in it changed."),
    },
  },
  OwnerChanges: {
    key: "id",
    about: "Owner changes the sync found, for staff to review. The sync never changes the Owners or Contacts tabs by itself.",
    cols: {
      id: ["s", "Change id. The system fills it.", "auto"],
      detected_at: WHEN("When the sync found it."),
      unit: UNIT,
      county: ["s", "Which appraisal district.", ["collin", "dallas"]],
      account_id: ["s", "The county's account or property id.", "text"],
      kind: ["s", "county_owner_changed = the county now shows a different owner than last time. roster_differs = the county owner doesn't match the Owners tab.", ["county_owner_changed", "roster_differs"]],
      roster_owner: ["s", "Owner on the Owners tab when it was found.", "text"],
      previous_county_owner: ["s", "Owner the county showed before.", "text"],
      county_owner: ["s", "Owner the county shows now.", "text"],
      county_mailing: ["s", "Mailing address the county shows now.", "text"],
      deed_date: ["s", "Deed or transfer date at the county.", "text"],
      status: ["s", "new = waiting for staff. confirmed = staff agreed. dismissed = staff decided it isn't a change.", ["new", "confirmed", "dismissed"]],
      reviewed_at: WHEN("When staff reviewed it."),
      reviewed_by: ["s", "Who reviewed it.", "text"],
      roster_updated: ["b", "TRUE if staff chose to copy the county owner onto the Owners tab.", ["TRUE", "FALSE"]],
      notes: ["s", "Staff notes.", "text"],
    },
  },
  Store: {
    key: "key",
    about: "Internal storage for the voting site when VOTE_STORE=table. Don't edit by hand.",
    cols: {
      key: ["s", "Internal key.", "auto"],
      value: ["s", "Internal value.", "auto"],
    },
  },
};

// Settings tab rows (name, what it does, allowed values). Values start blank in a new data file.
export const SETTING_ROWS = [
  ["community_name", "Name residents see.", "text"],
  ["pets_per_unit", "Most pets allowed per unit.", "whole number"],
  ["dog_max_lb", "Heaviest dog allowed, in pounds.", "number"],
  ["restricted_breeds", "Dog breeds not allowed, separated by commas.", "text list"],
  ["vehicles_per_unit", "Most cars a household can register.", "whole number"],
  ["visitor_parking_hours", "Hours a visitor car can stay.", "number"],
  ["leasing_notice_days", "Days before move-in a tenant application is due.", "whole number"],
  ["quorum_basis", "How quorum is counted.", "share or units"],
  ["quorum_pct", "Percent needed for quorum, for example 50.", "0 to 100"],
  ["notice_days", "Days of meeting notice owners must get.", "whole number"],
  ["proxies_allowed", "Whether owners can give proxies.", "TRUE or FALSE"],
  ["online_voting", "Whether owners can vote online.", "TRUE or FALSE"],
  ["incident_recipients", "Staff emails that get incident reports, separated by commas.", "email list"],
  ["election_recipients", "Property manager emails told about each online ballot and proxy, separated by commas. Blank uses the management email.", "email list"],
];

export const TABLES = Object.keys(SCHEMA);
export const typeOf = (table, col) => SCHEMA[table].cols[col][0];
export const headersOf = (table) => {
  if (!SCHEMA[table]) throw new Error(`Unknown table "${table}"`);
  return Object.keys(SCHEMA[table].cols);
};

// Convert between objects and the plain cells stored in a sheet or Excel table.
export function toCells(table, obj) {
  return headersOf(table).map((k) => {
    const t = typeOf(table, k);
    const v = obj[k];
    if (v === undefined || v === null || v === "") return "";
    if (t === "j") return JSON.stringify(v);
    if (t === "b") return v === true || /^(true|yes|1|y)$/i.test(String(v)) ? "TRUE" : "FALSE";
    if (t === "n") return Number.isFinite(Number(v)) ? Number(v) : "";
    return String(v);
  });
}

export function fromCells(table, headers, cells) {
  const cols = SCHEMA[table].cols;
  const o = {};
  headers.forEach((h, i) => {
    const key = String(h || "").trim();
    if (!(key in cols)) return; // extra columns a client added are ignored, not lost
    const raw = cells[i];
    const t = cols[key][0];
    const s = raw === undefined || raw === null ? "" : String(raw);
    if (t === "j") { try { o[key] = s ? JSON.parse(s) : null; } catch { o[key] = null; } }
    else if (t === "b") o[key] = /^(true|yes|1|y)$/i.test(s.trim());
    else if (t === "n") o[key] = s.trim() === "" ? null : Number(s.replace(/[%,\s]/g, ""));
    else o[key] = s.trim();
  });
  for (const k of Object.keys(cols)) if (!(k in o)) o[k] = cols[k][0] === "s" || cols[k][0] === "d" ? "" : null;
  return o;
}

// Rows whose key starts with EXAMPLE are template examples and are always ignored.
export const isExampleKey = (v) => /^EXAMPLE/i.test(String(v || ""));
