// ForgeLayer Team CRM: web server and API. Node 24+, no packages to install.
// db.mjs saves data, access.mjs decides who can do what, records.mjs holds the business rules, auth.mjs handles logins.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { all, cloud, DATA_DIR, db, Err, locked, now, one, open, run, sync, tx, version } from "./db.mjs";
import { BUILTIN, cleanPerms, members } from "./access.mjs";
import * as R from "./records.mjs";
import * as A from "./auth.mjs";

const ROOT = import.meta.dirname;
const PORT = Number(process.env.PORT || 4100);
const HOST = process.env.HOST || "0.0.0.0";
const BACKUP_DIR = process.env.CRM_BACKUP_DIR || path.join(ROOT, "backups");
const KEEP_BACKUPS = 30;
const SETUP_CODE = process.env.SETUP_CODE || ""; // lets the first account be created from another computer

const needsSetup = () => !one("SELECT id FROM users LIMIT 1");
const isLocal = (req) => !A.ONLINE && ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(req.socket.remoteAddress) && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || "");
const adminOnly = (me) => { if (!me.admin) throw new Err(403, "Only an admin can do this"); };
const roleKeys = () => all("SELECT key FROM roles WHERE deleted=0").map((r) => r.key);

// Everything this person may see, and nothing else. Hidden fields are removed here, not in the browser.
function stateFor(me) {
  const p = me.perms, rows = (t) => all(`SELECT * FROM ${t} WHERE deleted=0 ORDER BY id DESC`);
  const own = (t) => rows(t).filter((r) => me.see(t, r)).map((r) => ({ ...r, can: (me.edit(t, r) ? 1 : 0) + (me.remove(t, r) ? 2 : 0) }));
  const s = { v: `${version()}.${me.id}`, me: { id: me.id, name: me.user.name, email: me.user.email, role: me.user.role, clusters: JSON.parse(me.user.clusters) }, perms: p,
    stages: R.STAGES, activityTypes: R.ACTIVITY.slice(0, -1), projectStatus: R.PROJECT_STATUS, taskStatus: R.TASK_STATUS, priorities: R.PRIORITY, methods: R.METHODS, clusterIcons: R.CLUSTER_ICONS,
    roles: all("SELECT id,rev,key,name,description,perms,builtin FROM roles WHERE deleted=0 ORDER BY builtin DESC, id").map((r) => ({ ...r, perms: me.admin ? (r.key === "admin" ? BUILTIN[0].perms : cleanPerms(JSON.parse(r.perms))) : undefined })),
    users: all("SELECT id,name,email,role,active,clusters,must_change,last_login FROM users ORDER BY name").map((u) => ({ ...u, clusters: JSON.parse(u.clusters), ...(me.admin ? {} : { last_login: "", must_change: 0 }) })),
    clusters: rows("clusters"), business: p.billing.view !== "none" || p.settings ? R.setting("business") : { name: R.setting("business").name },
    companies: own("companies"), deals: own("deals"), projects: own("projects"), tasks: own("tasks"), milestones: own("milestones"), invoices: own("invoices"), payments: own("payments"),
    notifications: all("SELECT id,at,text,link,seen FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 50", me.id) };
  const dealIds = new Set(s.deals.map((d) => d.id));
  s.activities = rows("activities").filter((a) => dealIds.has(a.deal_id));
  s.comments = rows("comments").filter((c) => me.see("comments", c));
  if (!p.money) {
    for (const d of s.deals) d.value = 0;
    for (const x of s.projects) x.amount = x.received = 0;
  }
  // A task or project may belong to something outside this person's access. They get its name only.
  const fill = (list, table, ids) => { const have = new Set(s[list].map((x) => x.id)); for (const id of new Set(ids)) if (id != null && !have.has(id)) { const r = one(`SELECT * FROM ${table} WHERE id=? AND deleted=0`, id); if (r) s[list].push({ ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "number" ? 0 : v === null ? null : ""])), id, name: r.name, cluster_id: r.cluster_id, ...(table === "projects" ? { company_id: r.company_id, members: "[]", status: r.status } : {}), limited: 1, can: 0 }); } };
  fill("projects", "projects", [...s.tasks.map((t) => t.project_id), ...s.invoices.map((i) => i.project_id)]);
  fill("companies", "companies", s.projects.map((x) => x.company_id));
  for (const x of s.projects) x.members = members(x);
  for (const i of s.invoices) i.items = JSON.parse(i.items);
  return s;
}

async function api(req, res, route, body, query) {
  const m = req.method;
  let user = A.currentUser(req);
  if (route === "session" && m === "GET") return { user: user ? { id: user.id, name: user.name, must_change: user.must_change } : null, setup: needsSetup(), local: isLocal(req), code: needsSetup() && !!SETUP_CODE };
  if (route === "setup" && m === "POST") {
    if (!isLocal(req)) {
      if (!SETUP_CODE) throw new Err(403, "Create the first account on the computer that runs the CRM");
      A.throttle("setup");
      if (!A.same(String(body.code || ""), SETUP_CODE)) { A.failed("setup"); throw new Err(403, "Wrong setup code"); }
    }
    const row = [R.text("Name", 80, true)(body.name), A.email(body.email), await A.hash(A.password(body.password))];
    return tx(() => {
      if (!needsSetup()) throw new Err(403, "Setup is already done");
      const id = Number(run("INSERT INTO users(name,email,pass,role,created_at) VALUES(?,?,?,'admin',?)", ...row, now()).lastInsertRowid);
      A.startSession(req, res, id); R.audit({ id }, "created", "Member", id, row[0]);
      return { ok: true };
    });
  }
  if (route === "login" && m === "POST") {
    const mail = String(body.email || "").trim().toLowerCase().slice(0, 200), key = A.ip(req) + "|" + mail;
    A.throttle(key);
    const u = one("SELECT * FROM users WHERE email=? AND active=1", mail), ok = await A.verify(String(body.password || "").slice(0, 200), u?.pass || A.DUMMY);
    if (!u || !ok) {
      A.failed(key);
      if (u) await tx(() => R.audit(u, "failed to log in", "Member", u.id, u.name)).catch(() => {});
      throw new Err(401, "Wrong email or password");
    }
    A.passed(key);
    return tx(() => { A.startSession(req, res, u.id, body.keep !== false); R.audit(u, "logged in", "Member", u.id, u.name); return { ok: true }; });
  }
  if (!user) throw new Err(401, "Please log in");
  // Rights are read again inside each save, so a change made by an admin a moment ago already counts.
  const write = (fn) => tx(() => { user = A.currentUser(req); if (!user) throw new Err(401, "Please log in"); return fn(R.actor(user)); });
  if (route === "logout" && m === "POST") return write((me) => { A.endSession(req, res); R.audit(me, "logged out", "Member", me.id, user.name); return { ok: true }; });
  if (route === "password" && m === "POST") {
    const key = "pw|" + user.id; A.throttle(key);
    if (!(await A.verify(String(body.current || ""), one("SELECT pass FROM users WHERE id=?", user.id).pass))) { A.failed(key); throw new Err(400, "Current password is wrong"); }
    const pass = await A.hash(A.password(body.password, body.current));
    return write((me) => {
      run("UPDATE users SET pass=?, must_change=0 WHERE id=?", pass, me.id);
      run("DELETE FROM sessions WHERE user_id=? AND token<>?", me.id, A.tokenOf(req));
      R.audit(me, "changed", "Password", me.id, user.name);
      return { ok: true };
    });
  }
  if (user.must_change) throw new Err(403, "Choose your own password first");

  // ---------- reading ----------
  if (route === "state" && m === "GET") {
    await sync();
    user = A.currentUser(req); if (!user) throw new Err(401, "Please log in");
    return query.get("v") === `${version()}.${user.id}` ? { same: true } : stateFor(R.actor(user));
  }
  if (route === "sessions" && m === "GET") return { sessions: A.sessions(req, user) };
  if (route === "audit" && m === "GET") {
    const me = R.actor(user); R.need(me.perms.audit);
    const where = ["1=1"], args = [];
    if (Number(query.get("before"))) { where.push("id<?"); args.push(Number(query.get("before"))); }
    if (Number(query.get("user"))) { where.push("user_id=?"); args.push(Number(query.get("user"))); }
    if (query.get("item")) { where.push("item=?"); args.push(query.get("item")); }
    return { rows: all(`SELECT * FROM audit WHERE ${where.join(" AND ")} ORDER BY id DESC LIMIT 100`, ...args).map((r) => (me.perms.money ? r : { ...r, detail: "", label: r.item === "Payment" ? "" : r.label })) };
  }
  if (route === "bin" && m === "GET") return { rows: R.binList(R.actor(user)) };

  // ---------- account ----------
  if (route === "sessions/end" && m === "POST") return write((me) => {
    const mine = all("SELECT token FROM sessions WHERE user_id=?", me.id).map((s) => s.token).filter((t) => t !== A.tokenOf(req) && (body.id === "others" || t.slice(0, 16) === body.id));
    for (const t of mine) run("DELETE FROM sessions WHERE token=?", t);
    if (mine.length) R.audit(me, "logged out", "Member", me.id, user.name, body.id === "others" ? "All other devices" : "One device");
    return { ok: true };
  });
  if (route === "profile" && m === "PATCH") return write((me) => { const name = R.text("Name", 80, true)(body.name); run("UPDATE users SET name=? WHERE id=?", name, me.id); R.audit(me, "changed", "Member", me.id, name, `Name: ${user.name} → ${name}`); return { ok: true }; });
  if (route === "notifications/seen" && m === "POST") return write((me) => { if (body.id) run("UPDATE notifications SET seen=1 WHERE user_id=? AND id=? AND seen=0", me.id, Number(body.id)); else run("UPDATE notifications SET seen=1 WHERE user_id=? AND seen=0", me.id); return { ok: true }; });

  // ---------- steps that save several records together ----------
  // New client: company + deal + first note, saved together or not at all.
  if (route === "intake" && m === "POST") return write((me) => {
    if (!body.company_id) { const n = R.text("Company name", 120, true)(body.company?.name), twin = one("SELECT name FROM companies WHERE deleted=0 AND lower(name)=lower(?)", n); if (twin) throw new Err(400, `${twin.name} is already in the CRM`); }
    const company_id = body.company_id ? R.get(me, "companies", body.company_id).id : R.createCompany(body.company || {}, me), id = R.createDeal({ ...body.deal, company_id }, me);
    const note = R.text("Meeting notes", 4000)(body.note);
    if (note) R.logActivity(id, R.pick("Type", R.ACTIVITY.slice(0, -1))(body.note_type || "Meeting"), note, me);
    return { id, company_id };
  });
  // Clients from an Excel file. One request is saved completely or not at all.
  if (route === "import" && m === "POST") {
    const rows = body.rows;
    if (!Array.isArray(rows) || !rows.length || rows.length > 50) throw new Err(400, "Send between 1 and 50 rows at a time");
    return write((me) => {
      R.need(me.perms.exchange && me.perms.sales.edit !== "none");
      const seen = new Set(all("SELECT name FROM companies WHERE deleted=0").map((c) => c.name.toLowerCase()));
      let added = 0, skipped = 0;
      R.quietly(() => {
        for (const r of rows) {
          try {
            const name = R.text("Company name", 120, true)(r?.company?.name);
            if (seen.has(name.toLowerCase())) { skipped++; continue; }
            seen.add(name.toLowerCase());
            const company_id = R.createCompany(r.company, me);
            if (r.deal) R.createDeal({ ...r.deal, company_id }, me);
            added++;
          } catch (e) { if (e.status) throw new Err(e.status, `Row ${Number(r?.line) || "?"}: ${e.message}`); throw e; }
        }
      });
      if (added) R.audit(me, "imported", "Client", null, `${added} clients`);
      return { added, skipped };
    });
  }
  // Puts several clients into clusters in one step.
  if (route === "clusters/assign" && m === "POST") return write((me) => {
    if (!Array.isArray(body.rows) || !body.rows.length || body.rows.length > 500) throw new Err(400, "Choose between 1 and 500 clients");
    let n = 0;
    for (const r of body.rows) { const c = R.get(me, "companies", r?.id, "edit"), cluster_id = R.ref("Cluster", "clusters", true)(r.cluster_id); if (c.cluster_id !== cluster_id) { R.update("companies", c, { cluster_id }, me); n++; } }
    return { changed: n };
  });
  if (route === "bin/restore" && m === "POST") return write((me) => { R.restore(body.table, body.id, me); return { ok: true }; });
  if (route === "settings/business" && m === "PATCH") return write((me) => { R.saveBusiness(body, me); return { ok: true }; });

  const [table, id, action] = route.split("/");
  // ---------- members and roles: admins only ----------
  if (table === "users") {
    adminOnly(R.actor(user));
    const role = (v) => R.pick("Role", roleKeys())(v), name = R.text("Name", 80, true), clusters = R.idList("Cluster", "clusters");
    if (m === "POST" && !id) {
      const pass = await A.hash(A.password(body.password));
      return write((me) => {
        adminOnly(me);
        const mail = A.email(body.email);
        if (one("SELECT id FROM users WHERE email=?", mail)) throw new Err(400, "This email already has an account");
        const nid = Number(run("INSERT INTO users(name,email,pass,role,clusters,must_change,created_at) VALUES(?,?,?,?,?,1,?)", name(body.name), mail, pass, role(body.role || "member"), clusters(body.clusters), now()).lastInsertRowid);
        R.audit(me, "created", "Member", nid, body.name, `Role: ${body.role || "member"}`);
        return { id: nid };
      });
    }
    if (m === "PATCH") {
      const pass = body.password ? await A.hash(A.password(body.password)) : null;
      return write((me) => {
        adminOnly(me);
        const u = one("SELECT * FROM users WHERE id=?", Number(id));
        if (!u) throw new Err(404, "Member not found");
        if (u.id === me.id) throw new Err(400, "You cannot change your own access. Ask another admin.");
        const n = { name: name(body.name ?? u.name), role: "role" in body ? role(body.role) : u.role, active: "active" in body ? (body.active ? 1 : 0) : u.active, clusters: "clusters" in body ? clusters(body.clusters, u.clusters) : u.clusters };
        run("UPDATE users SET name=?,role=?,active=?,clusters=?,pass=?,must_change=? WHERE id=?", n.name, n.role, n.active, n.clusters, pass || u.pass, pass ? 1 : u.must_change, u.id);
        if (pass || !n.active) run("DELETE FROM sessions WHERE user_id=?", u.id);
        R.audit(me, "changed", "Member", u.id, n.name, [n.role !== u.role && `Role: ${u.role} → ${n.role}`, n.active !== u.active && (n.active ? "Access given back" : "Access removed"), n.clusters !== u.clusters && "Clusters changed", pass && "New password set"].filter(Boolean).join("; "));
        return { ok: true };
      });
    }
  }
  if (table === "roles") return write((me) => {
    adminOnly(me);
    const old = id && one("SELECT * FROM roles WHERE id=? AND deleted=0", Number(id));
    if (id && !old) throw new Err(404, "Role not found");
    if (m === "DELETE" && old) {
      if (old.builtin) throw new Err(400, "A built-in role cannot be deleted");
      if (one("SELECT id FROM users WHERE role=?", old.key)) throw new Err(400, "Give its members another role first");
      R.update("roles", old, { deleted: 1 }, me, "deleted"); return { ok: true };
    }
    if (old?.key === "admin") throw new Err(400, "The Admin role always has full access");
    const row = { name: R.text("Role name", 40, true)(body.name), description: R.text("Description", 200)(body.description), perms: JSON.stringify(cleanPerms(body.perms)) };
    if (one("SELECT id FROM roles WHERE lower(name)=lower(?) AND deleted=0 AND id<>?", row.name, old?.id ?? 0)) throw new Err(400, "Another role has this name");
    if (m === "PATCH" && old) { R.checkRev(old, body); R.update("roles", old, row, me); return { ok: true }; }
    if (m === "POST" && !id) return { id: R.insert("roles", { ...row, key: "r-" + crypto.randomBytes(4).toString("hex") }, me) };
    throw new Err(405, "Not allowed");
  });

  // ---------- single records ----------
  // Follow-up done: note + stage + the next follow-up in one step.
  if (table === "deals" && action === "log" && m === "POST") return write((me) => {
    const old = R.get(me, "deals", id, "edit"); R.checkRev(old, body);
    R.logActivity(old.id, R.pick("Type", R.ACTIVITY.slice(0, -1))(body.type), R.text("What happened", 4000, true)(body.text), me);
    R.updateDeal(old, body.deal || {}, me);
    return { ok: true };
  });
  if (table === "projects" && action === "starter" && m === "POST") return write((me) => ({ added: R.addStarter(R.get(me, "projects", id), me) }));
  const create = {
    companies: (me) => R.createCompany(body, me),
    deals: (me) => { if (body.company_id) R.get(me, "companies", body.company_id); return R.createDeal(body, me); },
    projects: (me) => { R.need(me.perms.projects.edit !== "none"); const n = R.saveProject(null, body, me); if (body.starter) R.addStarter(R.get(me, "projects", n), me); return n; },
    tasks: (me) => { R.need(me.perms.tasks.edit !== "none"); return R.saveTask(null, body, me); },
    milestones: (me) => { R.get(me, "projects", body.project_id, "edit"); return R.insert("milestones", R.clean("milestones", body), me); },
    clusters: (me) => { R.need(me.perms.settings); return R.insert("clusters", R.clean("clusters", body), me); },
    invoices: (me) => R.saveInvoice(null, body, me), payments: (me) => R.addPayment(body, me), comments: (me) => R.addComment(body, me),
  };
  const change = {
    companies: (old, me) => R.update("companies", old, R.clean("companies", body, old), me),
    deals: (old, me) => { if ("company_id" in body) R.get(me, "companies", body.company_id); R.updateDeal(old, body, me); },
    projects: (old, me) => { if ("company_id" in body && body.company_id !== old.company_id) R.get(me, "companies", body.company_id); R.saveProject(old, body, me); },
    tasks: (old, me) => R.saveTask(old, body, me),
    milestones: (old, me) => { const { project_id, ...ch } = R.clean("milestones", body, old); R.update("milestones", old, ch, me); },
    clusters: (old, me) => R.update("clusters", old, R.clean("clusters", body, old), me),
    invoices: (old, me) => R.saveInvoice(old, body, me),
  };
  if (Object.hasOwn(create, table) && !action) return write((me) => {
    if (m === "POST" && !id) return { id: create[table](me) };
    if (m === "PATCH" && Object.hasOwn(change, table)) {
      const old = R.get(me, table, id, table === "clusters" ? "see" : "edit");
      if (table === "clusters") R.need(me.perms.settings);
      R.checkRev(old, body); change[table](old, me); return { ok: true };
    }
    if (m === "DELETE" && id) { R.remove(table, id, me); return { ok: true }; }
    throw new Err(405, "Not allowed");
  });
  throw new Err(404, "Not found");
}

function exportCsv(me) {
  const rows = all(`SELECT c.*,d.id did FROM companies c LEFT JOIN deals d ON d.company_id=c.id AND d.deleted=0 WHERE c.deleted=0 ORDER BY c.name`).filter((c) => me.see("companies", c));
  const names = (t) => new Map(all(`SELECT id,name FROM ${t}`).map((x) => [x.id, x.name])), users = names("users"), clusters = names("clusters"), deals = new Map(all("SELECT * FROM deals WHERE deleted=0").filter((d) => me.see("deals", d)).map((d) => [d.id, d]));
  const cell = (v) => { v = String(v ?? ""); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return `"${v.replaceAll('"', '""')}"`; };
  const head = ["Company", "Cluster", "Contact", "Role", "Phone", "Email", "City", "Industry", "Source", "Deal", "Need", "Stage", "Value", "Owner", "Next action", "Next date", "Lost reason"];
  const line = (c) => { const d = deals.get(c.did) || {}; return [c.name, clusters.get(c.cluster_id), c.contact, c.role, c.phone, c.email, c.city, c.industry, c.source, d.title, d.need, d.stage, me.perms.money ? d.value : "", users.get(d.owner_id), d.next_action, d.next_date, d.lost_reason]; };
  const seen = new Set(), list = rows.filter((c) => { const k = c.id + ":" + (deals.has(c.did) ? c.did : ""); return !seen.has(k) && seen.add(k); });
  return "\ufeff" + [head, ...list.map(line)].map((r) => r.map(cell).join(",")).join("\r\n");
}

// ---------- web server ----------
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/manifest+json", ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
const gzip = (b) => zlib.gzipSync(b, { level: 6 });
// Only the files that are in public/ at start can be served.
const FILES = new Map(fs.readdirSync(path.join(ROOT, "public")).filter((f) => TYPES[path.extname(f)]).map((f) => {
  const data = fs.readFileSync(path.join(ROOT, "public", f)), ext = path.extname(f);
  return [f === "index.html" ? "/" : "/" + f, { data, small: /^\.(html|js|css|svg|json)$/.test(ext) ? gzip(data) : null, type: TYPES[ext], tag: `"${A.sha(data).slice(0, 20)}"` }];
}));
async function readBody(req) {
  if (!(req.headers["content-type"] || "").startsWith("application/json")) throw new Err(415, "JSON expected");
  const chunks = []; let size = 0;
  for await (const c of req) { if ((size += c.length) > 1_000_000) throw new Err(413, "Too much data"); chunks.push(c); }
  let b;
  try { b = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch { throw new Err(400, "Invalid data"); }
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new Err(400, "Invalid data");
  return b;
}
const HEADERS = { "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "Cross-Origin-Opener-Policy": "same-origin", "Cross-Origin-Resource-Policy": "same-origin", "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Content-Security-Policy": "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'", "Cache-Control": "no-store", ...(A.ONLINE ? { "Strict-Transport-Security": "max-age=31536000" } : {}) };
const server = http.createServer(async (req, res) => {
  for (const [k, v] of Object.entries(HEADERS)) res.setHeader(k, v);
  const begun = Date.now(), zip = /\bgzip\b/.test(req.headers["accept-encoding"] || ""), [p, search = ""] = req.url.split("?");
  const send = (code, data) => {
    let b = Buffer.from(JSON.stringify(data)); const head = { "Content-Type": "application/json; charset=utf-8" };
    if (zip && b.length > 1400) { b = gzip(b); head["Content-Encoding"] = "gzip"; }
    res.writeHead(code, { ...head, "Content-Length": b.length }); res.end(b);
  };
  try {
    if (p.startsWith("/api/")) {
      A.limit(req);
      const write = req.method !== "GET";
      if (write && req.headers.origin && req.headers.origin.replace(/^https?:\/\//, "") !== req.headers.host) throw new Err(403, "Request blocked");
      if ((p === "/api/export.csv" || p === "/api/backup.db") && !write) {
        const u = A.currentUser(req);
        if (!u) throw new Err(401, "Please log in");
        if (u.must_change) throw new Err(403, "Choose your own password first");
        const me = R.actor(u);
        if (p === "/api/export.csv") {
          R.need(me.perms.exchange && me.perms.sales.view !== "none");
          const csv = exportCsv(me);
          await tx(() => R.audit(me, "exported", "Client", null, "Client list"));
          res.writeHead(200, { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="forgelayer-clients.csv"' });
          return res.end(csv);
        }
        adminOnly(me);
        const tmp = path.join(cloud ? os.tmpdir() : DATA_DIR, `download-${crypto.randomUUID()}.db`);
        let file;
        try { await locked(() => db.prepare("VACUUM INTO ?").run(tmp)); file = fs.readFileSync(tmp); }
        finally { fs.rmSync(tmp, { force: true }); } // gone before the reply is sent
        await tx(() => R.audit(me, "downloaded", "Backup", null, "Full backup"));
        res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": 'attachment; filename="crm-backup.db"' });
        return res.end(file);
      }
      const out = await api(req, res, p.slice(5), write ? await readBody(req) : {}, new URLSearchParams(search));
      if (write) console.log(`${req.method} ${p} ${Date.now() - begun}ms`);
      return send(200, out);
    }
    if (p === "/healthz") { one("SELECT 1"); return send(200, { ok: true }); }
    const f = FILES.get(p);
    if (!f || !["GET", "HEAD"].includes(req.method)) throw new Err(404, "Not found");
    const head = { "Content-Type": f.type, ETag: f.tag, Vary: "Accept-Encoding", "Cache-Control": f.type.startsWith("font") ? "public, max-age=31536000" : "no-cache" };
    if (req.headers["if-none-match"]?.includes(f.tag)) { res.writeHead(304, head); return res.end(); }
    const b = zip && f.small ? f.small : f.data;
    res.writeHead(200, { ...head, ...(b === f.small ? { "Content-Encoding": "gzip" } : {}), "Content-Length": b.length });
    res.end(req.method === "HEAD" ? undefined : b);
  } catch (e) {
    const ref = e.status ? "" : crypto.randomBytes(3).toString("hex");
    if (ref) console.error(`ERROR ${ref} ${req.method} ${p}`, e);
    if (!res.headersSent) res.removeHeader("Set-Cookie");
    if (res.headersSent) res.end(); else send(e.status || 500, { error: e.status ? e.message : `Something went wrong on the server. Error code ${ref}` });
  }
});

// ---------- daily backup ----------
function backup() {
  try {
    if (needsSetup()) return;
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const d = new Date(), pad = (n) => String(n).padStart(2, "0"), file = path.join(BACKUP_DIR, `crm-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.db`), tmp = file + ".tmp";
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
await open(R.seed);
server.listen(PORT, HOST, () => {
  console.log(`\n  ForgeLayer Team CRM is running. Keep this window open.\n\n  This computer:  http://localhost:${PORT}`);
  if (HOST === "0.0.0.0") for (const list of Object.values(os.networkInterfaces())) for (const i of list)
    if (i.family === "IPv4" && !i.internal) console.log(`  Same Wi-Fi:     http://${i.address}:${PORT}`);
  console.log(`\n  Database: ${cloud ? "online (Turso)" : DATA_DIR}\n  Backups:  ${cloud ? "Team > Download backup" : BACKUP_DIR}\n`);
  if (cloud) return; // this server's own disk may be temporary
  locked(backup);
  setInterval(() => locked(backup), 3600e3).unref();
});
// The host asks the server to stop before each update. Finish the save in progress first.
for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => { server.close(); server.closeIdleConnections(); setTimeout(() => process.exit(0), 8000).unref(); locked(() => process.exit(0)); });
