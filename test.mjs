// Runs the real server on a temporary database. Usage: node --test test.mjs
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flcrm-")), PORT = 4197, base = `http://127.0.0.1:${PORT}`;
let srv;
const client = () => {
  let cookie = "";
  return async (route, method = "GET", body, headers = {}) => {
    const r = await fetch(`${base}/api/${route}`, { method, headers: { cookie, ...(body ? { "Content-Type": "application/json" } : {}), ...headers }, body: body && JSON.stringify(body) });
    if (r.headers.get("set-cookie")) cookie = r.headers.get("set-cookie").split(";")[0];
    const t = await r.text();
    return { status: r.status, body: r.headers.get("content-type").includes("json") ? JSON.parse(t) : t };
  };
};
async function start() {
  srv = spawn(process.execPath, [path.join(import.meta.dirname, "server.mjs")], { env: { ...process.env, PORT, HOST: "127.0.0.1", CRM_DATA_DIR: dir, CRM_BACKUP_DIR: path.join(dir, "backups") }, stdio: "ignore" });
  for (let i = 0; i < 100; i++) { try { await fetch(base); return; } catch { await new Promise((r) => setTimeout(r, 50)); } }
  throw new Error("server did not start");
}
const stop = () => new Promise((r) => { srv.once("exit", r); srv.kill(); });
before(start);
after(async () => { await stop(); fs.rmSync(dir, { recursive: true, force: true }); });

const admin = client(), member = client(), anon = client();
const state = async () => (await admin("state")).body;
const deal = { title: "Billing", stage: "Met", owner_id: 1, next_action: "Send demo", next_date: "2026-12-24", value: "50000" };

test("setup once, then login is required", async () => {
  assert.equal((await anon("state")).status, 401);
  assert.equal((await anon("export.csv")).status, 401);
  assert.equal((await admin("setup", "POST", { name: "A", email: "a@x.in", password: "short" })).status, 400);
  assert.equal((await admin("setup", "POST", { name: "Admin", email: "a@x.in", password: "river-lamp-41" })).status, 200);
  assert.equal((await anon("setup", "POST", { name: "B", email: "b@x.in", password: "river-lamp-41" })).status, 403);
  assert.equal((await admin("users", "POST", { name: "Member", email: "m@x.in", password: "stone-kite-52" })).status, 200);
  assert.equal((await member("login", "POST", { email: "m@x.in", password: "wrong" })).status, 401);
  assert.equal((await member("login", "POST", { email: "M@x.in", password: "stone-kite-52" })).status, 200);
  assert.equal((await member("state")).status, 403, "the temporary password must be replaced first");
  assert.equal((await member("password", "POST", { current: "stone-kite-52", password: "12345678" })).status, 400);
  assert.equal((await member("password", "POST", { current: "stone-kite-52", password: "maple-boat-74" })).status, 200);
});
test("new client saves company, deal and note together", async () => {
  assert.equal((await admin("intake", "POST", { company: { name: "Broken" }, deal: { ...deal, next_action: "" } })).status, 400);
  assert.equal((await state()).companies.length, 0, "rolled back");
  assert.equal((await member("intake", "POST", { company: { name: "=ABC" }, deal, note: "Met owner" })).status, 200);
  const s = await state();
  assert.equal(s.deals[0].value, 50000);
  assert.deepEqual(s.activities.map((a) => a.type).sort(), ["Meeting", "System"]);
});
test("stale edits are refused, follow-up log is atomic", async () => {
  assert.equal((await member("deals/1", "PATCH", { stage: "Demo", rev: 1 })).status, 200);
  assert.equal((await admin("deals/1", "PATCH", { stage: "Met", rev: 1 })).status, 409);
  const n = (await state()).activities.length;
  assert.equal((await admin("deals/1/log", "POST", { type: "Call", text: "x", rev: 2, deal: { next_date: "2026-02-31" } })).status, 400);
  assert.equal((await state()).activities.length, n);
  assert.equal((await admin("deals/1/log", "POST", { type: "Call", text: "Liked it", rev: 2, deal: { stage: "Proposal", next_action: "Send price", next_date: "2026-12-26" } })).status, 200);
});
test("lost needs a reason; won creates exactly one project", async () => {
  assert.equal((await admin("deals/1", "PATCH", { stage: "Lost", rev: 3 })).status, 400);
  assert.equal((await admin("deals/1", "PATCH", { stage: "Won", rev: 3 })).status, 200);
  assert.equal((await admin("deals/1", "PATCH", { title: "Billing v2", rev: 4 })).status, 200);
  const s = await state();
  assert.equal(s.projects.length, 1);
  assert.equal(s.projects[0].amount, 50000);
  assert.equal(s.deals[0].next_date, "");
});
test("permissions, bad input and cross-site requests", async () => {
  assert.equal((await member("deals/1", "DELETE", {})).status, 403);
  assert.equal((await member("users", "POST", { name: "Z", email: "z@x.in", password: "cloud-desk-63" })).status, 403);
  assert.equal((await admin("companies/1", "DELETE", {})).status, 400);
  assert.equal((await admin("projects/1", "PATCH", { link: "javascript:alert(1)", rev: 1 })).status, 400);
  assert.equal((await admin("tasks", "POST", { title: "t", owner_id: 1 }, { origin: "http://evil.example" })).status, 403);
  assert.equal((await admin("constructor", "POST", {})).status, 404);
  assert.equal((await fetch(base + "/../server.mjs")).status, 404);
  assert.match((await admin("export.csv")).body, /"'=ABC"/);
});
test("tasks: member can finish and delete; removed member is logged out", async () => {
  await member("tasks", "POST", { title: "Design", owner_id: 2, project_id: 1, due: "2026-12-30" });
  assert.equal((await member("tasks/1", "PATCH", { done: 1, rev: 1 })).status, 200);
  assert.equal((await state()).tasks[0].done, 1);
  assert.equal((await admin("users/2", "PATCH", { active: 0 })).status, 200);
  assert.equal((await member("state")).status, 401);
  assert.equal((await admin("tasks/1", "PATCH", { title: "Design 2", owner_id: 2, rev: 2 })).status, 200, "record of a removed member stays editable");
  assert.equal((await admin("tasks/1", "DELETE", {})).status, 200);
  assert.equal((await state()).tasks.length, 0);
});
test("backup download is for admins only", async () => {
  assert.equal((await anon("backup.db")).status, 401);
  const r = await admin("backup.db");
  assert.equal(r.status, 200);
  assert.ok(r.body.startsWith("SQLite format 3"));
  assert.ok(!fs.readdirSync(dir).some((f) => f.startsWith("download-")));
});
test("import: saves all rows or none, skips duplicates", async () => {
  const before = (await state()).companies.length, d = { title: "ERP", stage: "Met", owner_id: 1, next_action: "Call", next_date: "2026-12-30" };
  const bad = await admin("import", "POST", { rows: [{ line: 2, company: { name: "Imp 1" } }, { line: 3, company: { name: "Imp 2" }, deal: { ...d, next_date: "" } }] });
  assert.equal(bad.status, 400); assert.match(bad.body.error, /^Row 3: /);
  assert.equal((await state()).companies.length, before);
  const ok = await admin("import", "POST", { rows: [{ line: 2, company: { name: "Imp 1" } }, { line: 3, company: { name: "imp 1" } }, { line: 4, company: { name: "Imp 2" }, deal: d }] });
  assert.deepEqual(ok.body, { added: 2, skipped: 1 });
  assert.equal((await anon("import", "POST", { rows: [{ company: { name: "x" } }] })).status, 401);
  assert.equal((await admin("import", "POST", { rows: Array(51).fill({ company: { name: "x" } }) })).status, 400);
});
test("login is throttled", async () => {
  const c = client(); let last;
  for (let i = 0; i < 11; i++) last = await c("login", "POST", { email: "q@x.in", password: "nope" });
  assert.equal(last.status, 429);
});
test("online mode: first account needs the setup code, cookie is Secure", async () => {
  const d = path.join(dir, "online"), p = PORT + 10;
  const s = spawn(process.execPath, [path.join(import.meta.dirname, "server.mjs")], { env: { ...process.env, PORT: p, HOST: "127.0.0.1", ONLINE: "1", SETUP_CODE: "secret-code", CRM_DATA_DIR: d, CRM_BACKUP_DIR: path.join(d, "b") }, stdio: "ignore" });
  try {
    for (let i = 0; ; i++) { try { assert.equal((await fetch(`http://127.0.0.1:${p}/healthz`)).status, 200); break; } catch (e) { if (i > 100) throw e; await new Promise((r) => setTimeout(r, 50)); } }
    const setup = (code) => fetch(`http://127.0.0.1:${p}/api/setup`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "A", email: "a@x.in", password: "river-lamp-41", code }) });
    assert.equal((await setup("wrong")).status, 403);
    const ok = await setup("secret-code");
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get("set-cookie"), /Secure/);
  } finally { await new Promise((r) => { s.once("exit", r); s.kill(); }); }
});
test("data survives a restart and the backup opens", async () => {
  await stop(); await start();
  assert.equal((await state()).companies.length, 3);
  const f = path.join(dir, "backups", fs.readdirSync(path.join(dir, "backups")).find((x) => x.endsWith(".db")));
  const b = new DatabaseSync(f, { readOnly: true });
  assert.equal(b.prepare("SELECT count(*) n FROM companies").get().n, 3);
  assert.equal(b.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  b.close();
});
