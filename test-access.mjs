// Roles, clusters, billing, recycle bin and upgrades from the first version. Usage: node --test test-access.mjs
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { access, BUILTIN, cleanPerms } from "./access.mjs";
import { guessCluster } from "./public/sheet.js";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "flcrm-ac-")), PORT = 4230, base = `http://127.0.0.1:${PORT}`, PW = "quiet-river-88";
let srv;
const client = () => {
  let cookie = "";
  const call = async (route, method = "GET", body) => {
    const r = await fetch(`${base}/api/${route}`, { method, headers: { cookie, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body) });
    if (r.headers.get("set-cookie")) cookie = r.headers.get("set-cookie").split(";")[0];
    const t = await r.text();
    return { status: r.status, body: r.headers.get("content-type").includes("json") ? JSON.parse(t) : t };
  };
  call.ok = async (...a) => { const r = await call(...a); assert.equal(r.status, 200, `${a[1] || "GET"} ${a[0]}: ${JSON.stringify(r.body).slice(0, 200)}`); return r.body; };
  call.no = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[1] || "GET"} ${a[0]}: ${JSON.stringify(r.body).slice(0, 200)}`); return r.body; };
  call.state = () => call.ok("state");
  return call;
};
async function start(file = "crm.db") {
  srv = spawn(process.execPath, [path.join(import.meta.dirname, "server.mjs")], { env: { ...process.env, PORT, HOST: "127.0.0.1", CRM_DATA_DIR: path.join(dir, file), CRM_BACKUP_DIR: path.join(dir, "b") }, stdio: ["ignore", "ignore", "inherit"] });
  for (let i = 0; i < 100; i++) { try { await fetch(base); return; } catch { await new Promise((r) => setTimeout(r, 50)); } }
  throw new Error("server did not start");
}
const stop = () => new Promise((r) => { srv.once("exit", r); srv.kill(); });
const names = (l) => l.map((x) => x.name || x.title).sort();
const next = { next_action: "Call", next_date: "2026-12-30" };
const boss = client(), U = {}, id = {};
async function join(key, role, clusters = []) {
  id[key] = (await boss.ok("users", "POST", { name: key, email: `${key}@x.in`, password: PW, role, clusters })).id;
  const c = (U[key] = client());
  await c.ok("login", "POST", { email: `${key}@x.in`, password: PW });
  await c.ok("password", "POST", { current: PW, password: PW + "-own" });
  return c;
}
before(() => start("main")); after(async () => { await stop(); fs.rmSync(dir, { recursive: true, force: true }); });

test("rules: unknown permissions mean no access", () => {
  const p = cleanPerms({ sales: { view: "own", edit: "all", remove: 1 }, tasks: { view: "everything" }, billing: { view: "all", edit: "all" }, admin: 1 });
  assert.deepEqual(p.sales, { view: "own", edit: "own", remove: 1 });
  assert.equal(p.tasks.view, "none"); assert.equal(p.billing.view, "none", "billing needs amounts"); assert.equal(p.admin, undefined);
  const nobody = access({ id: 9, clusters: "not json" }, cleanPerms(null), () => []);
  for (const t of ["companies", "deals", "projects", "tasks", "invoices", "payments"]) assert.equal(nobody.see(t, { id: 1, project_id: 1, owner_id: 9, created_by: 9 }), false);
  for (const r of BUILTIN) assert.deepEqual(cleanPerms(r.perms), r.perms, `${r.key} is consistent`);
});
test("setup: sectors and roles are ready", async () => {
  await boss.ok("setup", "POST", { name: "Boss", email: "boss@x.in", password: PW });
  const s = await boss.state();
  assert.deepEqual(s.clusters.map((c) => c.name).filter((n) => /Manu|School|AI|IT|CRM/.test(n)).length, 5);
  assert.equal(s.roles.length, 7);
  id.mfg = s.clusters.find((c) => c.name === "Manufacturing").id; id.school = s.clusters.find((c) => c.name.startsWith("School")).id;
  assert.equal(guessCluster("Axrad Agri Machines, textile mills", s.clusters), id.mfg); assert.equal(guessCluster("ABC Public School", s.clusters), id.school); assert.equal(guessCluster("Maintain", s.clusters), null, "whole words only");
  for (const [k, r, c] of [["sal", "sales"], ["sal2", "sales"], ["dev", "developer"], ["man", "manager", [id.mfg]], ["acc", "accounts"], ["view", "viewer"]]) await join(k, r, c);
});
test("sales sees only their own clients and deals", async () => {
  await U.sal.ok("intake", "POST", { company: { name: "Mill A", phone: "9000000001", cluster_id: id.mfg }, deal: { title: "ERP", stage: "Met", owner_id: id.sal, value: 100000, ...next } });
  await U.sal2.ok("intake", "POST", { company: { name: "School B", cluster_id: id.school }, deal: { title: "Fees", stage: "Met", owner_id: id.sal2, value: 50000, ...next } });
  const a = await U.sal.state(), b = await U.sal2.state();
  assert.deepEqual(names(a.companies), ["Mill A"]); assert.deepEqual(names(b.companies), ["School B"]);
  const other = a.deals[0];
  await U.sal2.no(404, `deals/${other.id}`, "PATCH", { value: 1, rev: other.rev });
  await U.sal2.no(404, "deals", "POST", { company_id: a.companies[0].id, title: "x", owner_id: id.sal2, ...next });
  await U.sal.no(403, `deals/${other.id}`, "DELETE", {});
  await U.sal.no(400, "intake", "POST", { company: { name: "school b" }, deal: { title: "x", owner_id: id.sal, ...next } });
  await U.sal.no(403, "export.csv"); await U.sal.no(403, "import", "POST", { rows: [{ company: { name: "Z" } }] }); await U.sal.no(403, "backup.db");
  assert.deepEqual(names((await U.man.state()).companies), ["Mill A"], "a manager sees their cluster");
  assert.doesNotMatch((await U.man("export.csv")).body, /School B/);
  assert.equal((await U.view.state()).companies.length, 2);
  await U.view.no(403, `deals/${other.id}`, "PATCH", { stage: "Demo", rev: other.rev });
  await U.view.no(403, "tasks", "POST", { title: "x", owner_id: id.view });
  assert.deepEqual((await U.dev.state()).companies, []);
});
test("won deal: project joins the client's cluster; developer sees the project without contacts or amounts", async () => {
  const d = (await U.sal.state()).deals[0];
  await U.sal.ok(`deals/${d.id}/log`, "POST", { type: "Call", text: "They agreed", rev: d.rev, deal: { stage: "Won" } });
  const s = await boss.state(), p = s.projects[0]; id.p = p.id;
  assert.equal(p.cluster_id, id.mfg); assert.equal(p.amount, 100000);
  assert.deepEqual((await U.dev.state()).projects, []);
  await U.man.ok(`projects/${p.id}`, "PATCH", { members: [id.dev], rev: p.rev });
  const v = await U.dev.state();
  assert.equal(v.projects[0].amount, 0); assert.equal(v.companies[0].name, "Mill A"); assert.equal(v.companies[0].phone, ""); assert.equal(v.companies[0].limited, 1);
  assert.equal(v.projects[0].can, 0); assert.ok(v.notifications.some((n) => n.link === `project/${p.id}`));
  assert.doesNotMatch(JSON.stringify(v), /9000000001|100000/);
  await U.dev.no(403, `projects/${p.id}`, "PATCH", { name: "Mine", rev: p.rev + 1 });
  await U.dev.no(403, "milestones", "POST", { project_id: p.id, name: "x" });
});
test("tasks: status, starter tasks, comments and mentions", async () => {
  const { added } = await U.man.ok(`projects/${id.p}/starter`, "POST", {});
  assert.ok(added >= 5); await U.man.no(400, `projects/${id.p}/starter`, "POST", {});
  const t = (await U.dev.state()).tasks[0];
  await U.dev.ok(`tasks/${t.id}`, "PATCH", { status: "Done", rev: t.rev });
  let x = (await U.dev.state()).tasks.find((k) => k.id === t.id); assert.equal(x.done, 1);
  await U.dev.ok(`tasks/${t.id}`, "PATCH", { done: 0, rev: x.rev });
  x = (await U.dev.state()).tasks.find((k) => k.id === t.id); assert.equal(x.status, "To do");
  await U.dev.ok("comments", "POST", { task_id: t.id, text: "Ready @view and @sal2" });
  assert.ok((await U.view.state()).notifications.some((n) => n.text.includes("Ready")));
  assert.ok(!(await U.sal2.state()).notifications.some((n) => n.text.includes("Ready")), "nobody is told about work they cannot see");
  await U.view.no(403, "comments", "POST", { project_id: id.p, text: "hi" }); await U.sal2.no(404, "comments", "POST", { project_id: id.p, text: "hi" });
  const c = (await boss.state()).comments.find((k) => k.text.includes("Ready"));
  await U.man.no(403, `comments/${c.id}`, "DELETE", {}); await U.dev.ok(`comments/${c.id}`, "DELETE", {});
  const own = (await U.dev.ok("tasks", "POST", { title: "My task", owner_id: id.dev, project_id: id.p })).id;
  await U.dev.no(400, "tasks", "POST", { title: "x", owner_id: id.dev, project_id: 999 });
  await U.dev.ok(`tasks/${own}`, "DELETE", {});
  await U.dev.no(403, `tasks/${t.id}`, "DELETE", {});
});
test("invoices and payments keep the project's balance right", async () => {
  await U.dev.no(403, "invoices", "POST", { project_id: id.p, date: "2026-12-23", items: [{ text: "x", qty: 1, rate: 5 }] });
  await U.acc.no(400, "invoices", "POST", { project_id: id.p, date: "2026-12-23", items: [] });
  const make = () => U.acc.ok("invoices", "POST", { project_id: id.p, date: "2026-12-23", due: "2027-01-05", gst: 18, items: [{ text: "First part", qty: 1.5, rate: 10001 }] });
  const { id: inv } = await make(); let i = (await U.acc.state()).invoices[0];
  assert.deepEqual([i.number, i.amount, i.total], ["INV-2026-0001", 15002, 17702]);
  await U.acc.no(400, "payments", "POST", { invoice_id: inv, amount: 10, date: "2026-12-23" });
  await U.acc.ok(`invoices/${inv}`, "PATCH", { status: "Sent", rev: i.rev });
  await U.acc.no(400, `invoices/${inv}`, "PATCH", { items: [{ text: "x", qty: 1, rate: 1 }], rev: i.rev + 1 });
  await U.acc.no(400, "payments", "POST", { invoice_id: inv, amount: 17703, date: "2026-12-23" });
  const pay = await U.acc.ok("payments", "POST", { invoice_id: inv, amount: 7702, date: "2026-12-23", method: "UPI" });
  await U.acc.no(400, `invoices/${inv}`, "PATCH", { status: "Cancelled", rev: i.rev + 1 });
  let p = (await boss.state()).projects[0]; assert.equal(p.received, 7702);
  await boss.ok(`projects/${p.id}`, "PATCH", { received: 1, name: "ERP phase 1", rev: p.rev });
  p = (await boss.state()).projects[0]; assert.equal(p.received, 7702, "payments decide what was received"); assert.equal(p.name, "ERP phase 1");
  await boss.no(400, `projects/${p.id}`, "DELETE", {});
  await U.acc.ok(`payments/${pay.id}`, "DELETE", {});
  assert.equal((await boss.state()).projects[0].received, 0);
  const two = await make(); assert.equal((await U.acc.state()).invoices[0].number, "INV-2026-0002");
  await U.acc.ok(`invoices/${two.id}`, "DELETE", {}); await U.acc.no(400, `invoices/${inv}`, "DELETE", {});
  await make(); assert.equal((await U.acc.state()).invoices[0].number, "INV-2026-0003", "a number is never used twice");
});
test("recycle bin: a project comes back with the tasks deleted with it", async () => {
  const c = (await boss.state()).companies.find((x) => x.name === "School B");
  const p = (await boss.ok("projects", "POST", { company_id: c.id, name: "Fees app", owner_id: 1, starter: true })).id;
  const mine = async () => (await boss.state()).tasks.filter((t) => t.project_id === p), all = await mine(); assert.ok(all.length > 4);
  await boss.ok(`tasks/${all[0].id}`, "DELETE", {}); await new Promise((r) => setTimeout(r, 5));
  await boss.ok(`projects/${p}`, "DELETE", {}); assert.equal((await mine()).length, 0);
  assert.ok((await boss.ok("bin")).rows.some((r) => r.table === "projects" && r.id === p && r.by === 1));
  assert.ok(!(await U.man.ok("bin")).rows.some((r) => r.id === p && r.table === "projects"), "another cluster"); await U.sal.no(403, "bin");
  await boss.ok("bin/restore", "POST", { table: "projects", id: p }); assert.equal((await mine()).length, all.length - 1);
  await boss.no(403, "bin/restore", "POST", { table: "users", id: 1 });
});
test("clusters and business details need the settings right", async () => {
  await U.man.no(403, "clusters", "POST", { name: "X" }); await U.man.no(403, "settings/business", "PATCH", { name: "X" });
  const c = await boss.ok("clusters", "POST", { name: "Hotels", icon: "building", keywords: "hotel" });
  await boss.no(400, `clusters/${id.mfg}`, "DELETE", {}); await boss.ok(`clusters/${c.id}`, "DELETE", {});
  await boss.ok("settings/business", "PATCH", { name: "ForgeLayer", bank: "UPI test@upi", prefix: "fl" });
  assert.equal((await boss.state()).business.prefix, "FL"); assert.deepEqual((await U.dev.state()).business, { name: "ForgeLayer" });
  const b = (await boss.state()).companies.find((x) => x.name === "School B"); assert.deepEqual(await boss.ok("clusters/assign", "POST", { rows: [{ id: b.id, cluster_id: id.mfg }] }), { changed: 1 });
  await U.sal.no(404, "clusters/assign", "POST", { rows: [{ id: b.id, cluster_id: id.school }] });
});
test("only an admin changes roles, and changes count at once", async () => {
  const dev = (await boss.state()).roles.find((r) => r.key === "developer"), admin = (await boss.state()).roles.find((r) => r.key === "admin");
  for (const who of ["man", "sal", "dev"]) { await U[who].no(403, `roles/${dev.id}`, "PATCH", { name: "x", perms: {}, rev: dev.rev }); await U[who].no(403, `users/${id[who]}`, "PATCH", { role: "admin" }); await U[who].no(403, "audit"); }
  assert.equal((await U.man.state()).roles[0].perms, undefined);
  await boss.no(400, `roles/${admin.id}`, "PATCH", { name: "Admin", perms: {}, rev: admin.rev }); await boss.no(400, "users/1", "PATCH", { role: "viewer" });
  await boss.no(400, `users/${id.dev}`, "PATCH", { role: "superuser" });
  const { id: rid } = await boss.ok("roles", "POST", { name: "Intern", perms: { tasks: { view: "own", edit: "own" } } }), key = (await boss.state()).roles.find((r) => r.id === rid).key;
  await boss.ok(`users/${id.dev}`, "PATCH", { role: key });
  const s = await U.dev.state(); assert.equal(s.perms.projects.view, "none"); assert.ok(s.projects.every((p) => p.limited)); assert.ok(s.tasks.length);
  await boss.no(400, `roles/${rid}`, "DELETE", {});
  await boss.ok(`users/${id.dev}`, "PATCH", { active: 0 }); await U.dev.no(401, "state");
});
test("activity log, sessions and logout", async () => {
  const { rows } = await boss.ok("audit?item=Member");
  assert.ok(rows.some((r) => r.detail.includes("Role: developer")) && rows.every((r) => r.item === "Member")); assert.ok(!JSON.stringify(rows).includes(PW));
  assert.match((await boss.ok("audit?item=Deal")).rows.map((r) => r.detail).join(), /Stage: Met → Won/);
  const second = client(); await second.ok("login", "POST", { email: "sal@x.in", password: PW + "-own", keep: false });
  const list = (await U.sal.ok("sessions")).sessions; assert.equal(list.length, 2); assert.ok(list.every((x) => x.id.length === 16));
  await U.sal2.ok("sessions/end", "POST", { id: list[0].id }); await second.ok("state");
  await U.sal.ok("sessions/end", "POST", { id: "others" }); await second.no(401, "state");
  await U.sal.ok("logout", "POST", {}); await U.sal.no(401, "state");
});
test("an unchanged screen is not sent again", async () => {
  const s = await boss.state(); assert.deepEqual(await boss.ok("state?v=" + s.v), { same: true });
  await boss.ok("tasks", "POST", { title: "New", owner_id: 1 }); assert.ok((await boss.ok("state?v=" + s.v)).tasks);
  assert.ok((await U.acc.ok("state?v=" + (await boss.state()).v)).me.name === "acc", "another person's version is not mine");
});
test("pages: security headers, compression, cache, and no other files", async () => {
  const r = await fetch(base + "/app.js"), h = r.headers;
  assert.equal(h.get("content-encoding"), "gzip"); assert.match(h.get("content-security-policy"), /default-src 'self'/); assert.equal(h.get("x-frame-options"), "DENY");
  assert.equal((await fetch(base + "/app.js", { headers: { "If-None-Match": h.get("etag") } })).status, 304);
  for (const p of ["/server.mjs", "/%2e%2e/server.mjs", "/../render.env", "/index.html", "/public/app.js"]) assert.equal((await fetch(base + p)).status, 404);
});
test("a database from the first version opens with everything in place", async () => {
  await stop(); const d = path.join(dir, "old"); fs.mkdirSync(d);
  const old = new DatabaseSync(path.join(d, "crm.db"));
  old.exec(fs.readFileSync(path.join(import.meta.dirname, "test-old-schema.sql"), "utf8")); old.close();
  await start("old");
  const c = client(); await c.ok("login", "POST", { email: "old@x.in", password: "password1" });
  const s = await c.state();
  assert.equal(s.me.role, "member"); assert.deepEqual(names(s.companies), ["Old Client"]); assert.equal(s.projects[0].received, 500); assert.deepEqual(s.projects[0].members, []);
  assert.deepEqual(s.tasks.map((t) => t.status).sort(), ["Done", "To do"]); assert.equal(s.clusters.length, 7); assert.equal(s.perms.sales.edit, "all", "members keep the access they had");
  await c.ok(`deals/1/log`, "POST", { type: "Call", text: "ok", rev: 1, deal: { stage: "Demo", ...next } });
});
