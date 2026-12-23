// Tests the online-database mode against a stand-in for Turso's HTTP API. Usage: node --test test-online.mjs
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flcrm-on-")), file = path.join(dir, "turso.db"), DBPORT = 4220;
let failOn = null, loseCommitReply = false; // faults to inject
const open = new Map(); let n = 0;
const enc = (v) => (v === null ? { type: "null" } : typeof v === "number" ? { type: "integer", value: String(v) } : { type: "text", value: v });
const turso = http.createServer(async (req, res) => {
  const chunks = []; for await (const c of req) chunks.push(c);
  if (req.headers.authorization !== "Bearer good") { res.writeHead(401); return res.end(); }
  const b = JSON.parse(Buffer.concat(chunks));
  const db = b.baton ? open.get(b.baton) : new DatabaseSync(file);
  open.delete(b.baton);
  if (!db) { res.writeHead(400); return res.end(); }
  db.exec("PRAGMA busy_timeout=3000");
  let closed = false, committed = false;
  const results = b.requests.map((r) => {
    if (r.type === "close") { closed = true; return { type: "ok", response: { type: "close" } }; }
    try {
      if (failOn && r.stmt.sql.includes(failOn)) throw new Error("injected failure");
      if (r.stmt.sql === "COMMIT") committed = b.baton != null;
      const st = db.prepare(r.stmt.sql), args = (r.stmt.args || []).map((a) => (a.type === "null" ? null : a.type === "integer" ? Number(a.value) : a.value));
      const cols = st.columns().map((c) => ({ name: c.name }));
      if (cols.length) return { type: "ok", response: { type: "execute", result: { cols, rows: st.all(...args).map((o) => Object.values(o).map(enc)), affected_row_count: 0, last_insert_rowid: null } } };
      const q = st.run(...args);
      return { type: "ok", response: { type: "execute", result: { cols: [], rows: [], affected_row_count: Number(q.changes), last_insert_rowid: String(q.lastInsertRowid) } } };
    } catch (e) { return { type: "error", error: { message: e.message } }; }
  });
  let baton = null;
  if (closed) db.close(); else open.set((baton = "b" + ++n), db);
  if (committed && loseCommitReply) { loseCommitReply = false; return req.socket.destroy(); }
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ baton, base_url: null, results }));
});

const running = [];
async function crm(port, token = "good") {
  const s = spawn(process.execPath, [path.join(import.meta.dirname, "server.mjs")], { env: { ...process.env, PORT: port, HOST: "127.0.0.1", ONLINE: "1", RENDER: "true", SETUP_CODE: "code", CRM_DATA_DIR: "/data/live", TURSO_URL: `http://127.0.0.1:${DBPORT}`, TURSO_TOKEN: token }, stdio: ["ignore", "ignore", "pipe"] });
  let err = "", dead = null; s.stderr.on("data", (d) => (err += d)); s.once("exit", (c) => (dead = c));
  running.push(s);
  for (let i = 0; i < 200 && dead === null; i++) { try { await fetch(`http://127.0.0.1:${port}/healthz`); break; } catch { await new Promise((r) => setTimeout(r, 50)); } }
  let cookie = "";
  const call = async (route, method = "GET", body) => {
    const r = await fetch(`http://127.0.0.1:${port}/api/${route}`, { method, headers: { cookie, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
    if (r.headers.get("set-cookie")) cookie = r.headers.get("set-cookie").split(";")[0];
    return { status: r.status, body: await r.json() };
  };
  return { call, get err() { return err; }, get dead() { return dead; }, stop: () => new Promise((r) => { s.once("exit", r); s.kill(); }) };
}
before(() => new Promise((r) => turso.listen(DBPORT, "127.0.0.1", r)));
after(async () => { for (const s of running) s.kill(); turso.closeAllConnections(); await new Promise((r) => turso.close(r)); for (const d of open.values()) d.close(); await new Promise((r) => setTimeout(r, 200)); fs.rmSync(dir, { recursive: true, force: true }); });

const login = { email: "a@x.in", password: "river-lamp-41" };
const client = (name) => ({ company: { name }, deal: { title: "ERP", stage: "Met", owner_id: 1, next_action: "Call", next_date: "2026-12-24", value: 100 }, note: "It's a \"test\" ₹" });
const names = async (c) => (await c.call("state")).body.companies.map((x) => x.name);
let a;

test("a wrong token stops the server with a clear message", async () => {
  const c = await crm(4221, "bad");
  assert.equal(c.dead, 1); assert.match(c.err, /TURSO_TOKEN/);
});
test("an online database from the first version is upgraded without losing data", async () => {
  const old = new DatabaseSync(file); old.exec(fs.readFileSync(path.join(import.meta.dirname, "test-old-schema.sql"), "utf8")); old.close();
  let c = await crm(4224);
  assert.equal((await c.call("login", "POST", { email: "oldadmin@x.in", password: "password1" })).status, 200);
  const s = (await c.call("state")).body;
  assert.equal(s.companies[0].name, "Old Client"); assert.equal(s.projects[0].received, 500); assert.equal(s.clusters.length, 7);
  assert.equal((await c.call("companies/1", "PATCH", { cluster_id: s.clusters[0].id, rev: 1 })).status, 200);
  await c.stop(); c = await crm(4224);
  assert.equal((await c.call("login", "POST", { email: "oldadmin@x.in", password: "password1" })).status, 200);
  assert.equal((await c.call("state")).body.companies[0].cluster_id, s.clusters[0].id, "saved online, and starting twice is safe");
  await c.stop(); for (const f of fs.readdirSync(dir)) fs.rmSync(path.join(dir, f));
});
test("data survives a server that loses its disk", async () => {
  a = await crm(4222);
  assert.equal((await a.call("setup", "POST", { name: "A", ...login, code: "code" })).status, 200);
  assert.equal((await a.call("intake", "POST", client("One"))).status, 200);
  await a.stop();
  a = await crm(4222);
  assert.equal((await a.call("login", "POST", login)).status, 200);
  const s = (await a.call("state")).body;
  assert.equal(s.companies[0].name, "One"); assert.equal(s.deals[0].value, 100);
  assert.ok(s.activities.some((x) => x.text === "It's a \"test\" ₹"));
});
test("a failed save is refused and leaves nothing behind", async () => {
  failOn = "INSERT INTO activities";
  assert.equal((await a.call("intake", "POST", client("Half"))).status, 503);
  failOn = null;
  assert.deepEqual(await names(a), ["One"]);
  assert.equal((await a.call("intake", "POST", client("Two"))).status, 200, "works again after the failure");
});
test("a lost commit reply never hides or doubles data", async () => {
  loseCommitReply = true;
  assert.equal((await a.call("intake", "POST", client("Three"))).status, 503);
  assert.deepEqual(await names(a), ["Three", "Two", "One"], "it was saved, so it is shown");
});
test("two servers cannot overwrite each other", async () => {
  const b = await crm(4223);
  assert.equal((await b.call("login", "POST", login)).status, 200);
  assert.equal((await a.call("tasks", "POST", { title: "stale", owner_id: 1 })).status, 409);
  assert.equal((await a.call("tasks", "POST", { title: "ok", owner_id: 1 })).status, 200);
  await b.stop();
});
test("changes made at the same time are all saved", async () => {
  const r = await Promise.all([...Array(8)].map((_, i) => a.call("tasks", "POST", { title: "t" + i, owner_id: 1 })));
  assert.ok(r.every((x) => x.status === 200));
  await a.stop(); a = await crm(4222); await a.call("login", "POST", login);
  assert.equal((await a.call("state")).body.tasks.length, 9);
});
