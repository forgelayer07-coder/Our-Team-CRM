// The database: tables, upgrades of older databases, and safe saving.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { connect, Conflict, TABLES as SYNCED } from "./remote.mjs";

// The live database stays outside OneDrive: syncing an open database file can corrupt it.
export const DATA_DIR = process.env.CRM_DATA_DIR || path.join(process.env.LOCALAPPDATA || os.homedir(), "ForgeLayerTeamCRM");
// With TURSO_URL set, data lives in the online database and the server keeps an in-memory copy (see remote.mjs).
export const cloud = process.env.TURSO_URL ? connect(process.env.TURSO_URL, process.env.TURSO_TOKEN || "") : null;
if (process.env.RENDER && !cloud && !process.env.CRM_DATA_DIR) {
  console.error("STOPPED to protect your data: add TURSO_URL and TURSO_TOKEN in Render > Environment. See DEPLOY.md.");
  process.exit(1);
}
if (!cloud) fs.mkdirSync(DATA_DIR, { recursive: true });
export const db = new DatabaseSync(cloud ? ":memory:" : path.join(DATA_DIR, "crm.db"));
db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;");

const META = `id INTEGER PRIMARY KEY, rev INTEGER NOT NULL DEFAULT 1, deleted INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by INTEGER REFERENCES users(id)`;
const T = "TEXT NOT NULL DEFAULT ''", N = "INTEGER NOT NULL DEFAULT 0";
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, pass TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS companies(${META}, name TEXT NOT NULL, industry ${T}, city ${T}, contact ${T}, role ${T}, phone ${T}, email ${T}, source ${T}, notes ${T});
CREATE TABLE IF NOT EXISTS deals(${META}, company_id INTEGER NOT NULL REFERENCES companies(id), title TEXT NOT NULL, need ${T}, solution ${T},
  value ${N}, timeline ${T}, decision_maker ${T}, stage TEXT NOT NULL DEFAULT 'New', owner_id INTEGER REFERENCES users(id),
  next_action ${T}, next_date ${T}, lost_reason ${T});
CREATE TABLE IF NOT EXISTS activities(${META}, deal_id INTEGER NOT NULL REFERENCES deals(id), type TEXT NOT NULL, text TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS projects(${META}, company_id INTEGER NOT NULL REFERENCES companies(id), deal_id INTEGER REFERENCES deals(id),
  name TEXT NOT NULL, scope ${T}, status TEXT NOT NULL DEFAULT 'Not started', owner_id INTEGER REFERENCES users(id),
  deadline ${T}, amount ${N}, received ${N}, link ${T});
CREATE TABLE IF NOT EXISTS tasks(${META}, title TEXT NOT NULL, owner_id INTEGER REFERENCES users(id), due ${T}, done ${N}, project_id INTEGER REFERENCES projects(id));
CREATE TABLE IF NOT EXISTS roles(${META}, key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, description ${T}, perms TEXT NOT NULL, builtin ${N});
CREATE TABLE IF NOT EXISTS clusters(${META}, name TEXT NOT NULL, description ${T}, icon TEXT NOT NULL DEFAULT 'folder', lead_id INTEGER REFERENCES users(id), keywords ${T}, starter ${T});
CREATE TABLE IF NOT EXISTS milestones(${META}, project_id INTEGER NOT NULL REFERENCES projects(id), name TEXT NOT NULL, due ${T}, done ${N});
CREATE TABLE IF NOT EXISTS comments(${META}, project_id INTEGER REFERENCES projects(id), task_id INTEGER REFERENCES tasks(id), type TEXT NOT NULL DEFAULT 'Note', text TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS invoices(${META}, project_id INTEGER NOT NULL REFERENCES projects(id), number TEXT NOT NULL UNIQUE, date TEXT NOT NULL, due ${T},
  items TEXT NOT NULL, gst ${N}, amount ${N}, total ${N}, status TEXT NOT NULL DEFAULT 'Draft', notes ${T});
CREATE TABLE IF NOT EXISTS payments(${META}, project_id INTEGER NOT NULL REFERENCES projects(id), invoice_id INTEGER REFERENCES invoices(id), date TEXT NOT NULL, amount INTEGER NOT NULL, method ${T}, reference ${T});
CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY, at TEXT NOT NULL, user_id INTEGER REFERENCES users(id), action TEXT NOT NULL, item ${T}, item_id INTEGER, label ${T}, detail ${T});
CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), at TEXT NOT NULL, text TEXT NOT NULL, link ${T}, seen ${N});
`;
// Columns added after the first release. A database made by an older version gains them when the server starts.
const COLUMNS = [
  ["users", "clusters", "TEXT NOT NULL DEFAULT '[]'"], ["users", "must_change", N], ["users", "last_login", T],
  ["sessions", "created_at", T], ["sessions", "agent", T],
  ["companies", "cluster_id", "INTEGER REFERENCES clusters(id)"], ["companies", "gstin", T], ["companies", "address", T],
  ["projects", "cluster_id", "INTEGER REFERENCES clusters(id)"], ["projects", "members", "TEXT NOT NULL DEFAULT '[]'"],
  ["tasks", "status", "TEXT NOT NULL DEFAULT 'To do'"], ["tasks", "priority", "TEXT NOT NULL DEFAULT 'Normal'"], ["tasks", "detail", T],
];
db.exec(SCHEMA);
for (const [t, c, type] of COLUMNS) if (!db.prepare(`PRAGMA table_info(${t})`).all().some((x) => x.name === c)) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${type}`);

export class Err extends Error { constructor(status, msg) { super(msg); this.status = status; } }
export const now = () => new Date().toISOString();
export const one = (sql, ...a) => db.prepare(sql).get(...a);
export const all = (sql, ...a) => db.prepare(sql).all(...a);

let writes = [], changes = 0; // what the current change has written, to repeat in the online database
const BOOT = crypto.randomBytes(4).toString("hex");
export const version = () => `${BOOT}.${changes}`; // changes whenever the data does
export const run = (sql, ...a) => {
  const r = db.prepare(sql).run(...a);
  writes.push({ sql, args: a, id: /^INSERT INTO (?!sessions)/.test(sql) ? Number(r.lastInsertRowid) : null });
  return r;
};
let queue = Promise.resolve();
export const locked = (fn) => { const p = queue.then(fn); queue = p.catch(() => {}); return p; };
async function reload() {
  const data = await cloud.pull();
  db.exec("PRAGMA foreign_keys=OFF; BEGIN");
  try {
    for (const t of SYNCED) {
      db.exec("DELETE FROM " + t);
      for (const row of data[t]) { const k = Object.keys(row); db.prepare(`INSERT INTO ${t}(${k}) VALUES(${k.map(() => "?")})`).run(...Object.values(row)); }
    }
    db.exec("COMMIT"); changes++;
  } catch (e) { db.exec("ROLLBACK"); throw e; } finally { db.exec("PRAGMA foreign_keys=ON"); }
}
// Every change goes through here, one at a time. fn must not wait for anything itself.
export const tx = (fn) => locked(async () => {
  writes = [];
  db.exec("BEGIN IMMEDIATE");
  let r, sent = false;
  try {
    r = fn();
    if (cloud && writes.length) { sent = true; await cloud.push(writes); }
    db.exec("COMMIT");
    if (writes.length) changes++;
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
export async function sync() { if (cloud && (stale || Date.now() - checked > 15e3)) await locked(freshen); }

// Opens the online copy, then lets the caller add starting data.
export async function open(seed) {
  if (cloud) {
    try { await cloud.init(SCHEMA.split(";").map((x) => x.trim()).filter(Boolean), COLUMNS); await reload(); checked = Date.now(); }
    catch (e) { console.error("Cannot open the online database:", e.message); process.exit(1); }
  }
  for (let i = 1; ; i++) try { return await tx(seed); } catch (e) { if (i === 3) { console.error("Cannot prepare the database:", e.message); process.exit(1); } } // another server may be starting too
}
