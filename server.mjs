// ForgeLayer Team CRM: backend. Node 24+, no packages to install.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { promisify } from "node:util";
import { DatabaseSync } from "node:sqlite";
import { connect, Conflict, TABLES as SYNCED } from "./remote.mjs";

const ROOT = import.meta.dirname;
const PORT = Number(process.env.PORT || 4100);
const HOST = process.env.HOST || "0.0.0.0";
// The live database stays outside OneDrive: syncing an open database file can corrupt it.
const DATA_DIR = process.env.CRM_DATA_DIR || path.join(process.env.LOCALAPPDATA || os.homedir(), "ForgeLayerTeamCRM");
const BACKUP_DIR = process.env.CRM_BACKUP_DIR || path.join(ROOT, "backups");
const KEEP_BACKUPS = 30;
const SESSION_DAYS = 30;
const ONLINE = process.env.ONLINE === "1"; // behind an HTTPS proxy, such as Render
const SETUP_CODE = process.env.SETUP_CODE || ""; // lets the first account be created from another computer

const STAGES = ["New", "Met", "Qualified", "Demo", "Proposal", "Negotiation", "Won", "Lost"];
const CLOSED = ["Won", "Lost"];
const ACTIVITY = ["Meeting", "Call", "WhatsApp", "Email", "Demo", "Note", "System"];
const PROJECT_STATUS = ["Not started", "In progress", "Waiting for client", "Delivered", "Closed"];

// With TURSO_URL set, data lives in the online database and the server keeps an in-memory copy (see remote.mjs).
const cloud = process.env.TURSO_URL ? connect(process.env.TURSO_URL, process.env.TURSO_TOKEN || "") : null;
if (process.env.RENDER && !cloud && !process.env.CRM_DATA_DIR) {
  console.error("STOPPED to protect your data: add TURSO_URL and TURSO_TOKEN in Render > Environment. See DEPLOY.md.");
  process.exit(1);
}
if (!cloud) fs.mkdirSync(DATA_DIR, { recursive: true });
const db = new DatabaseSync(cloud ? ":memory:" : path.join(DATA_DIR, "crm.db"));
db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");
const META = `id INTEGER PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 1, deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by INTEGER REFERENCES users(id)`;
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, pass TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS companies(${META}, name TEXT NOT NULL, industry TEXT NOT NULL DEFAULT '', city TEXT NOT NULL DEFAULT '',
  contact TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS deals(${META}, company_id INTEGER NOT NULL REFERENCES companies(id), title TEXT NOT NULL,
  need TEXT NOT NULL DEFAULT '', solution TEXT NOT NULL DEFAULT '', value INTEGER NOT NULL DEFAULT 0, timeline TEXT NOT NULL DEFAULT '',
  decision_maker TEXT NOT NULL DEFAULT '', stage TEXT NOT NULL DEFAULT 'New', owner_id INTEGER REFERENCES users(id),
  next_action TEXT NOT NULL DEFAULT '', next_date TEXT NOT NULL DEFAULT '', lost_reason TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS activities(${META}, deal_id INTEGER NOT NULL REFERENCES deals(id), type TEXT NOT NULL, text TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS projects(${META}, company_id INTEGER NOT NULL REFERENCES companies(id), deal_id INTEGER REFERENCES deals(id),
  name TEXT NOT NULL, scope TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Not started', owner_id INTEGER REFERENCES users(id),
  deadline TEXT NOT NULL DEFAULT '', amount INTEGER NOT NULL DEFAULT 0, received INTEGER NOT NULL DEFAULT 0, link TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS tasks(${META}, title TEXT NOT NULL, owner_id INTEGER REFERENCES users(id), due TEXT NOT NULL DEFAULT '',
  done INTEGER NOT NULL DEFAULT 0, project_id INTEGER REFERENCES projects(id));
`;
db.exec(SCHEMA);

class Err extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const now = () => new Date().toISOString();
const one = (sql, ...a) => db.prepare(sql).get(...a);
const all = (sql, ...a) => db.prepare(sql).all(...a);
let writes = []; // what the current change has written, to repeat in the online database
const run = (sql, ...a) => {
  const r = db.prepare(sql).run(...a);
  if (cloud) writes.push({ sql, args: a, id: /^INSERT INTO (?!sessions)/.test(sql) ? Number(r.lastInsertRowid) : null });
  return r;
};
let queue = Promise.resolve();
const locked = (fn) => { const p = queue.then(fn); queue = p.catch(() => {}); return p; };
async function reload() {
  const data = await cloud.pull();
  db.exec("PRAGMA foreign_keys=OFF; BEGIN");
  try {
    for (const t of SYNCED) {
      db.exec("DELETE FROM " + t);
      for (const row of data[t]) { const k = Object.keys(row); db.prepare(`INSERT INTO ${t}(${k}) VALUES(${k.map(() => "?")})`).run(...Object.values(row)); }
    }
    db.exec("COMMIT");
  } catch (e) { db.exec("ROLLBACK"); throw e; } finally { db.exec("PRAGMA foreign_keys=ON"); }
}
// Every change goes through here, one at a time. fn must not wait for anything itself.
const tx = (fn) => locked(async () => {
  writes = [];
  db.exec("BEGIN IMMEDIATE");
  let r, sent = false;
  try {
    r = fn();
    if (cloud && writes.length) { sent = true; await cloud.push(writes); }
    db.exec("COMMIT");
    return r;
  } catch (e) {
    db.exec("ROLLBACK");
    if (!sent) throw e;
    stale = true;
    await freshen();
    if (e instanceof Conflict) throw new Err(409, "The data was updated just now. The latest version has been loaded, please try again.");
    console.error("SAVE FAILED:", e.message);
    throw new Err(503, "The online database did not confirm this change. Check whether it was saved before trying again.");
  }
});
let stale = false, checked = 0;
async function freshen() { // runs inside the lock
  try { if (stale || (await cloud.changed())) await reload(); stale = false; checked = Date.now(); } catch (e) { console.error("ONLINE DATABASE:", e.message); }
}

// ---------- validation ----------
const text = (label, max = 200, req = false) => (v) => {
  if (v == null) v = "";
  if (typeof v !== "string") throw new Err(400, `${label} must be text`);
  v = v.trim();
  if (req && !v) throw new Err(400, `${label} is required`);
  if (v.length > max) throw new Err(400, `${label} is too long (maximum ${max} characters)`);
  return v;
};
const money = (label) => (v) => {
  const n = v === "" || v == null ? 0 : Number(v);
  if (!Number.isSafeInteger(n) || n < 0) throw new Err(400, `${label} must be a whole rupee amount`);
  return n;
};
const date = (label) => (v) => {
  if (v == null || v === "") return "";
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || !(new Date(v + "T00:00:00Z").toJSON()?.startsWith(v)))
    throw new Err(400, `${label} is not a valid date`);
  return v;
};
const pick = (label, list) => (v) => { if (!list.includes(v)) throw new Err(400, `${label} is not valid`); return v; };
const ref = (label, table, req = false) => (v) => {
  if (v == null || v === "") { if (req) throw new Err(400, `${label} is required`); return null; }
  const id = Number(v);
  const found = Number.isInteger(id) && one(`SELECT id FROM ${table} WHERE id=? AND ${table === "users" ? "active=1" : "deleted=0"}`, id);
  if (!found) throw new Err(400, `${label} was not found`);
  return id;
};
const url = (label) => (v) => {
  v = text(label, 500)(v);
  if (v && !/^https?:\/\//i.test(v)) throw new Err(400, `${label} must start with http:// or https://`);
  return v;
};
const TABLES = {
  companies: { name: text("Company name", 120, true), industry: text("Industry"), city: text("City"), contact: text("Contact person"),
    role: text("Contact role"), phone: text("Phone", 40), email: text("Email"), source: text("Source"), notes: text("Notes", 4000) },
  deals: { company_id: ref("Company", "companies", true), title: text("Deal title", 160, true), need: text("Need", 4000),
    solution: text("Solution"), value: money("Value"), timeline: text("Timeline"), decision_maker: text("Decision maker"),
    stage: pick("Stage", STAGES), owner_id: ref("Owner", "users"), next_action: text("Next action"), next_date: date("Next action date"),
    lost_reason: text("Reason for losing", 500) },
  projects: { company_id: ref("Company", "companies", true), name: text("Project name", 160, true), scope: text("Scope", 4000),
    status: pick("Status", PROJECT_STATUS), owner_id: ref("Owner", "users"), deadline: date("Deadline"), amount: money("Amount"),
    received: money("Amount received"), link: url("Link") },
  tasks: { title: text("Task", 200, true), owner_id: ref("Owner", "users", true), due: date("Due date"),
    done: (v) => (v ? 1 : 0), project_id: ref("Project", "projects") },
};
const DEFAULTS = { deals: { stage: "New" }, projects: { status: "Not started" } };

function clean(table, body, old) {
  const out = {};
  for (const [k, check] of Object.entries(TABLES[table])) {
    if (old && (!(k in body) || body[k] === old[k])) continue; // unchanged values stay, even if their owner has since left
    out[k] = check(k in body ? body[k] : DEFAULTS[table]?.[k]);
  }
  return out;
}
function checkDeal(d) {
  if (d.stage === "Lost" && !d.lost_reason) throw new Err(400, "Add the reason this deal was lost");
  if (CLOSED.includes(d.stage)) return;
  if (!d.owner_id) throw new Err(400, "Every open deal needs an owner");
  if (!d.next_action || !d.next_date) throw new Err(400, "Every open deal needs a next action and a date");
}
const get = (table, id) => {
  const r = one(`SELECT * FROM ${table} WHERE id=? AND deleted=0`, Number(id));
  if (!r) throw new Err(404, "This record no longer exists");
  return r;
};
function insert(table, row, user) {
  const r = { ...row, created_at: now(), updated_at: now(), created_by: user.id };
  const k = Object.keys(r);
  return Number(run(`INSERT INTO ${table}(${k}) VALUES(${k.map(() => "?")})`, ...Object.values(r)).lastInsertRowid);
}
function update(table, old, row) {
  const r = { ...row, updated_at: now(), rev: old.rev + 1 };
  run(`UPDATE ${table} SET ${Object.keys(r).map((k) => k + "=?")} WHERE id=?`, ...Object.values(r), old.id);
}
const logActivity = (deal_id, type, txt, user) => insert("activities", { deal_id, type, text: txt }, user);

function createDeal(body, user) {
  const d = clean("deals", body);
  checkDeal(d);
  const id = insert("deals", CLOSED.includes(d.stage) ? { ...d, next_action: "", next_date: "" } : d, user);
  logActivity(id, "System", `Deal created at ${d.stage}`, user);
  if (d.stage === "Won") projectFor(id, user);
  return id;
}
function projectFor(dealId, user) {
  if (one("SELECT id FROM projects WHERE deal_id=? AND deleted=0", dealId)) return;
  const d = get("deals", dealId);
  insert("projects", { company_id: d.company_id, deal_id: d.id, name: d.title, scope: d.need, owner_id: d.owner_id, amount: d.value }, user);
}
function updateDeal(old, body, user) {
  const ch = clean("deals", body, old);
  const next = { ...old, ...ch };
  checkDeal(next);
  if (CLOSED.includes(next.stage)) { ch.next_action = ""; ch.next_date = ""; }
  if (next.stage !== "Lost") ch.lost_reason = "";
  update("deals", old, ch);
  if (next.stage !== old.stage)
    logActivity(old.id, "System", `${old.stage} → ${next.stage}${next.stage === "Lost" ? ": " + next.lost_reason : ""}`, user);
  if (next.stage === "Won") projectFor(old.id, user);
}
const checkRev = (old, body) => {
  if (body.rev !== old.rev) throw new Err(409, "A teammate changed this record just now. The latest version has been loaded, please try again.");
};

// ---------- login ----------
const scrypt = promisify(crypto.scrypt);
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
async function hash(p) { const salt = crypto.randomBytes(16); return salt.toString("hex") + ":" + (await scrypt(p, salt, 64)).toString("hex"); }
async function verify(p, stored) {
  const [s, h] = stored.split(":");
  return crypto.timingSafeEqual(await scrypt(p, Buffer.from(s, "hex"), 64), Buffer.from(h, "hex"));
}
const DUMMY = await hash("no such user");
const password = (v) => {
  if (typeof v !== "string" || v.length < 8 || v.length > 200) throw new Err(400, "Password must have at least 8 characters");
  return v;
};
const email = (v) => {
  v = text("Email", 200, true)(v).toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(v)) throw new Err(400, "Enter a valid email");
  return v;
};
const fails = new Map();
function throttle(key) {
  const f = fails.get(key);
  if (f && f.until < Date.now()) fails.delete(key);
  else if (f && f.n >= 10) throw new Err(429, "Too many wrong passwords. Try again in 15 minutes.");
}
function failed(key) {
  if (fails.size > 5000) fails.delete(fails.keys().next().value);
  const f = fails.get(key) || { n: 0 };
  fails.set(key, { n: f.n + 1, until: Date.now() + 15 * 60e3 });
}
const COOKIE = "flcrm";
const readToken = (req) => (req.headers.cookie || "").split(/;\s*/).find((c) => c.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
function currentUser(req) {
  const t = readToken(req);
  return t ? one("SELECT u.id,u.name,u.email,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1", sha(t), Date.now()) : undefined;
}
function startSession(res, id) {
  const t = crypto.randomBytes(32).toString("base64url");
  run("DELETE FROM sessions WHERE expires<?", Date.now());
  run("INSERT INTO sessions VALUES(?,?,?)", sha(t), id, Date.now() + SESSION_DAYS * 864e5);
  res.setHeader("Set-Cookie", `${COOKIE}=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_DAYS * 86400}${ONLINE ? "; Secure" : ""}`);
}
const ip = (req) => (ONLINE && String(req.headers["x-forwarded-for"] || "").split(",").pop().trim()) || req.socket.remoteAddress;
const needsSetup = () => !one("SELECT id FROM users LIMIT 1");
const isLocal = (req) => !ONLINE && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress) &&
  /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || "");
const adminOnly = (u) => { if (u.role !== "admin") throw new Err(403, "Only an admin can do this"); };

// ---------- API ----------
async function api(req, res, route, body) {
  const m = req.method;
  const user = currentUser(req);
  if (route === "session" && m === "GET") return { user: user || null, setup: needsSetup(), local: isLocal(req), code: needsSetup() && !!SETUP_CODE };
  if (route === "setup" && m === "POST") {
    if (!isLocal(req)) {
      if (!SETUP_CODE) throw new Err(403, "Create the first account on the computer that runs the CRM");
      throttle("setup");
      if (!crypto.timingSafeEqual(Buffer.from(sha(String(body.code || ""))), Buffer.from(sha(SETUP_CODE)))) { failed("setup"); throw new Err(403, "Wrong setup code"); }
    }
    const row = [text("Name", 80, true)(body.name), email(body.email), await hash(password(body.password))];
    return tx(() => {
      if (!needsSetup()) throw new Err(403, "Setup is already done");
      startSession(res, Number(run("INSERT INTO users(name,email,pass,role,created_at) VALUES(?,?,?,'admin',?)", ...row, now()).lastInsertRowid));
      return { ok: true };
    });
  }
  if (route === "login" && m === "POST") {
    const mail = String(body.email || "").trim().toLowerCase().slice(0, 200);
    const key = ip(req) + "|" + mail;
    throttle(key);
    const u = one("SELECT * FROM users WHERE email=? AND active=1", mail);
    const ok = await verify(String(body.password || "").slice(0, 200), u?.pass || DUMMY);
    if (!u || !ok) { failed(key); throw new Err(401, "Wrong email or password"); }
    fails.delete(key);
    return tx(() => { startSession(res, u.id); return { ok: true }; });
  }
  if (!user) throw new Err(401, "Please log in");
  if (route === "logout" && m === "POST") {
    await tx(() => run("DELETE FROM sessions WHERE token=?", sha(readToken(req))));
    res.setHeader("Set-Cookie", `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
    return { ok: true };
  }
  if (route === "state" && m === "GET") {
    if (cloud && (stale || Date.now() - checked > 15e3)) await locked(freshen);
    const s = { me: user, stages: STAGES, activityTypes: ACTIVITY.filter((a) => a !== "System"), projectStatus: PROJECT_STATUS,
      users: all("SELECT id,name,email,role,active FROM users ORDER BY name") };
    for (const t of ["companies", "deals", "activities", "projects", "tasks"]) s[t] = all(`SELECT * FROM ${t} WHERE deleted=0 ORDER BY id DESC`);
    return s;
  }
  if (route === "password" && m === "POST") {
    const key = "pw|" + user.id;
    throttle(key);
    if (!(await verify(String(body.current || ""), one("SELECT pass FROM users WHERE id=?", user.id).pass))) { failed(key); throw new Err(400, "Current password is wrong"); }
    const pass = await hash(password(body.password));
    return tx(() => {
      run("UPDATE users SET pass=? WHERE id=?", pass, user.id);
      run("DELETE FROM sessions WHERE user_id=? AND token<>?", user.id, sha(readToken(req)));
      return { ok: true };
    });
  }
  // New client: company + deal + first note, saved together or not at all.
  if (route === "intake" && m === "POST") return tx(() => {
    const company_id = body.company_id ? get("companies", body.company_id).id : insert("companies", clean("companies", body.company || {}), user);
    const id = createDeal({ ...body.deal, company_id }, user);
    const note = text("Meeting notes", 4000)(body.note);
    if (note) logActivity(id, pick("Type", ACTIVITY.slice(0, -1))(body.note_type || "Meeting"), note, user);
    return { id, company_id };
  });
  // Clients from an Excel file. One request is saved completely or not at all.
  if (route === "import" && m === "POST") {
    const rows = body.rows;
    if (!Array.isArray(rows) || !rows.length || rows.length > 50) throw new Err(400, "Send between 1 and 50 rows at a time");
    return tx(() => {
      const seen = new Set(all("SELECT name FROM companies WHERE deleted=0").map((c) => c.name.toLowerCase()));
      let added = 0, skipped = 0;
      for (const r of rows) {
        try {
          const c = clean("companies", r?.company || {});
          if (seen.has(c.name.toLowerCase())) { skipped++; continue; }
          seen.add(c.name.toLowerCase());
          const company_id = insert("companies", c, user);
          if (r.deal) createDeal({ ...r.deal, company_id }, user);
          added++;
        } catch (e) { if (e.status) throw new Err(e.status, `Row ${Number(r?.line) || "?"}: ${e.message}`); throw e; }
      }
      return { added, skipped };
    });
  }
  const [table, id, action] = route.split("/");
  if (table === "users") {
    adminOnly(user);
    if (m === "POST" && !id) {
      const row = [text("Name", 80, true)(body.name), email(body.email), await hash(password(body.password)), pick("Role", ["admin", "member"])(body.role || "member")];
      return tx(() => {
        if (one("SELECT id FROM users WHERE email=?", row[1])) throw new Err(400, "This email already has an account");
        return { id: Number(run("INSERT INTO users(name,email,pass,role,created_at) VALUES(?,?,?,?,?)", ...row, now()).lastInsertRowid) };
      });
    }
    if (m === "PATCH") {
      const u = one("SELECT * FROM users WHERE id=?", Number(id));
      if (!u) throw new Err(404, "Member not found");
      if (u.id === user.id) throw new Err(400, "You cannot change your own access. Ask another admin.");
      const pass = body.password ? await hash(password(body.password)) : u.pass;
      return tx(() => {
      run("UPDATE users SET name=?,role=?,active=?,pass=? WHERE id=?", text("Name", 80, true)(body.name ?? u.name),
        pick("Role", ["admin", "member"])(body.role ?? u.role), "active" in body ? (body.active ? 1 : 0) : u.active, pass, u.id);
      if (body.password || body.active === 0 || body.active === false) run("DELETE FROM sessions WHERE user_id=?", u.id);
      return { ok: true };
      });
    }
  }
  // Follow-up done: note + stage + the next follow-up in one step.
  if (table === "deals" && action === "log" && m === "POST") return tx(() => {
    const old = get("deals", id);
    checkRev(old, body);
    logActivity(old.id, pick("Type", ACTIVITY.slice(0, -1))(body.type), text("What happened", 4000, true)(body.text), user);
    updateDeal(old, body.deal || {}, user);
    return { ok: true };
  });
  if (Object.hasOwn(TABLES, table) && !action) return tx(() => {
    if (m === "POST" && !id) return { id: table === "deals" ? createDeal(body, user) : insert(table, clean(table, body), user) };
    const old = get(table, id);
    if (m === "PATCH") {
      checkRev(old, body);
      if (table === "deals") updateDeal(old, body, user); else update(table, old, clean(table, body, old));
      return { ok: true };
    }
    if (m === "DELETE") {
      if (table !== "tasks") adminOnly(user);
      if (table === "companies" && (one("SELECT id FROM deals WHERE company_id=? AND deleted=0", old.id) || one("SELECT id FROM projects WHERE company_id=? AND deleted=0", old.id)))
        throw new Err(400, "Delete this company's deals and projects first");
      if (table === "projects") run("UPDATE tasks SET deleted=1, updated_at=?, rev=rev+1 WHERE project_id=? AND deleted=0", now(), old.id);
      update(table, old, { deleted: 1 });
      return { ok: true };
    }
    throw new Err(405, "Not allowed");
  });
  throw new Err(404, "Not found");
}

function exportCsv() {
  const rows = all(`SELECT c.name Company,c.contact Contact,c.role Role,c.phone Phone,c.email Email,c.city City,c.industry Industry,c.source Source,
    d.title Deal,d.need Need,d.stage Stage,d.value Value,u.name Owner,d.next_action "Next action",d.next_date "Next date",d.lost_reason "Lost reason"
    FROM companies c LEFT JOIN deals d ON d.company_id=c.id AND d.deleted=0 LEFT JOIN users u ON u.id=d.owner_id WHERE c.deleted=0 ORDER BY c.name`);
  const cell = (v) => { v = String(v ?? ""); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return `"${v.replaceAll('"', '""')}"`; };
  const head = ["Company", "Contact", "Role", "Phone", "Email", "City", "Industry", "Source", "Deal", "Need", "Stage", "Value", "Owner", "Next action", "Next date", "Lost reason"];
  return "\ufeff" + [head, ...rows.map((r) => head.map((h) => r[h]))].map((r) => r.map(cell).join(",")).join("\r\n");
}

const FILES = { "/": ["index.html", "text/html"], "/theme.js": ["theme.js", "text/javascript"], "/sheet.js": ["sheet.js", "text/javascript"], "/inter.woff2": ["inter.woff2", "font/woff2"], "/grotesk.woff2": ["grotesk.woff2", "font/woff2"],
  "/client-template.xlsx": ["client-template.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"], "/charts.js": ["charts.js", "text/javascript"], "/app.js": ["app.js", "text/javascript"], "/style.css": ["style.css", "text/css"], "/icon.svg": ["icon.svg", "image/svg+xml"] };
async function readBody(req) {
  if (!(req.headers["content-type"] || "").startsWith("application/json")) throw new Err(415, "JSON expected");
  const chunks = []; let size = 0;
  for await (const c of req) { if ((size += c.length) > 1_000_000) throw new Err(413, "Too much data"); chunks.push(c); }
  let b;
  try { b = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { throw new Err(400, "Invalid data"); }
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new Err(400, "Invalid data");
  return b;
}
const server = http.createServer(async (req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  res.setHeader("Cache-Control", "no-store");
  const send = (code, data) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" }); res.end(JSON.stringify(data)); };
  try {
    const p = req.url.split("?")[0];
    if (p.startsWith("/api/")) {
      const write = req.method !== "GET";
      if (write && req.headers.origin && req.headers.origin.replace(/^https?:\/\//, "") !== req.headers.host) throw new Err(403, "Request blocked");
      if (p === "/api/export.csv" && !write) {
        if (!currentUser(req)) throw new Err(401, "Please log in");
        res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="forgelayer-clients.csv"' });
        return res.end(exportCsv());
      }
      if (p === "/api/backup.db" && !write) {
        const u = currentUser(req);
        if (!u) throw new Err(401, "Please log in");
        adminOnly(u);
        const tmp = path.join(cloud ? os.tmpdir() : DATA_DIR, `download-${crypto.randomUUID()}.db`);
        let file;
        try { await locked(() => db.prepare("VACUUM INTO ?").run(tmp)); file = fs.readFileSync(tmp); }
        finally { fs.rmSync(tmp, { force: true }); } // gone before the reply is sent
        res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": 'attachment; filename="crm-backup.db"' });
        return res.end(file);
      }
      return send(200, await api(req, res, p.slice(5), write ? await readBody(req) : {}));
    }
    const f = Object.hasOwn(FILES, p) && FILES[p];
    if (p === "/healthz") { one("SELECT 1"); return send(200, { ok: true }); }
    if (!f || req.method !== "GET") throw new Err(404, "Not found");
    res.writeHead(200, { "Content-Type": f[1] + (/^text/.test(f[1]) ? "; charset=utf-8" : ""), ...(/^font/.test(f[1]) ? { "Cache-Control": "public, max-age=31536000" } : {}) });
    res.end(fs.readFileSync(path.join(ROOT, "public", f[0])));
  } catch (e) {
    if (!e.status) console.error(e);
    if (!res.headersSent) res.removeHeader("Set-Cookie");
    if (res.headersSent) res.end(); else send(e.status || 500, { error: e.status ? e.message : "Something went wrong on the server" });
  }
});

// ---------- daily backup ----------
function backup() {
  try {
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const d = new Date(), pad = (n) => String(n).padStart(2, "0");
    const file = path.join(BACKUP_DIR, `crm-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.db`);
    if (needsSetup()) return;
    const tmp = file + ".tmp";
    fs.rmSync(tmp, { force: true });
    db.prepare("VACUUM INTO ?").run(tmp);
    fs.renameSync(tmp, file); // today's file is refreshed each hour
    const olds = fs.readdirSync(BACKUP_DIR).filter((f) => /^crm-\d{4}-\d\d-\d\d\.db$/.test(f)).sort();
    for (const f of olds.slice(0, -KEEP_BACKUPS)) fs.rmSync(path.join(BACKUP_DIR, f));
  } catch (e) { console.error("BACKUP FAILED:", e.message); }
}
server.on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `Port ${PORT} is in use. The CRM may already be running: open http://localhost:${PORT}` : e.message);
  process.exit(1);
});
if (cloud) {
  try { await cloud.init(SCHEMA.split(";").map((x) => x.trim()).filter(Boolean)); await reload(); checked = Date.now(); }
  catch (e) { console.error("Cannot open the online database:", e.message); process.exit(1); }
}
server.listen(PORT, HOST, () => {
  console.log(`\n  ForgeLayer Team CRM is running. Keep this window open.\n\n  This computer:  http://localhost:${PORT}`);
  if (HOST === "0.0.0.0") for (const list of Object.values(os.networkInterfaces())) for (const i of list)
    if (i.family === "IPv4" && !i.internal) console.log(`  Same Wi-Fi:     http://${i.address}:${PORT}`);
  console.log(`\n  Database: ${cloud ? "online (Turso)" : DATA_DIR}\n  Backups:  ${cloud ? "Team > Download backup" : BACKUP_DIR}\n`);
  if (cloud) return; // this server's own disk may be temporary
  locked(backup);
  setInterval(() => locked(backup), 3600e3).unref();
});
