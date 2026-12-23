// The business rules: what a valid record is, and what happens when one is saved.
import { all, Err, now, one, run } from "./db.mjs";
import { access, ADMIN, BUILTIN, cleanPerms, members } from "./access.mjs";

export const STAGES = ["New", "Met", "Qualified", "Demo", "Proposal", "Negotiation", "Won", "Lost"];
export const ACTIVITY = ["Meeting", "Call", "WhatsApp", "Email", "Demo", "Note", "System"];
export const PROJECT_STATUS = ["Not started", "In progress", "Waiting for client", "Delivered", "Closed"];
export const TASK_STATUS = ["To do", "In progress", "Review", "Done"];
export const PRIORITY = ["Low", "Normal", "High", "Urgent"];
export const INVOICE_STATUS = ["Draft", "Sent", "Cancelled"];
export const METHODS = ["UPI", "Bank transfer", "Cash", "Cheque", "Card", "Other"];
export const CLUSTER_ICONS = ["code", "factory", "spark", "school", "chat", "health", "shop", "truck", "building", "folder"];
const CLOSED = ["Won", "Lost"];

// ---------- validation ----------
export const text = (label, max = 200, req = false) => (v) => {
  if (v == null) v = "";
  if (typeof v !== "string") throw new Err(400, `${label} must be text`);
  v = v.trim();
  if (req && !v) throw new Err(400, `${label} is required`);
  if (v.length > max) throw new Err(400, `${label} is too long (maximum ${max} characters)`);
  return v;
};
const whole = (label, min = 0, max = 1e12) => (v) => {
  const n = v === "" || v == null ? 0 : Number(v);
  if (!Number.isSafeInteger(n) || n < min || n > max) throw new Err(400, `${label} must be a whole ${max === 1e12 ? "rupee amount" : `number from ${min} to ${max}`}`);
  return n;
};
export const date = (label, req = false) => (v) => {
  if (v == null || v === "") { if (req) throw new Err(400, `${label} is required`); return ""; }
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || !(new Date(v + "T00:00:00Z").toJSON()?.startsWith(v))) throw new Err(400, `${label} is not a valid date`);
  return v;
};
export const pick = (label, list) => (v) => { if (!list.includes(v)) throw new Err(400, `${label} is not valid`); return v; };
export const ref = (label, table, req = false) => (v) => {
  if (v == null || v === "") { if (req) throw new Err(400, `${label} is required`); return null; }
  const id = Number(v);
  if (!Number.isInteger(id) || !one(`SELECT id FROM ${table} WHERE id=? AND ${table === "users" ? "active=1" : "deleted=0"}`, id)) throw new Err(400, `${label} was not found`);
  return id;
};
// A list of ids, stored as JSON text. People who have left stay in an old list.
export const idList = (label, table) => (v, old) => {
  if (typeof v === "string") { try { v = JSON.parse(v || "[]"); } catch { v = null; } }
  if (v == null) v = [];
  if (!Array.isArray(v) || v.length > 200) throw new Err(400, `${label} is not valid`);
  const before = new Set(old ? JSON.parse(old) : []);
  return JSON.stringify([...new Set(v.map((x) => (before.has(Number(x)) ? Number(x) : ref(label, table, true)(x))))]);
};
const url = (label) => (v) => {
  v = text(label, 500)(v);
  if (v && !/^https?:\/\//i.test(v)) throw new Err(400, `${label} must start with http:// or https://`);
  return v;
};
const items = (v) => {
  if (!Array.isArray(v) || !v.length || v.length > 50) throw new Err(400, "Add between 1 and 50 invoice lines");
  return JSON.stringify(v.map((x) => {
    const qty = Number(x?.qty);
    if (!(qty > 0 && qty <= 1e5) || Math.abs(qty * 100 - Math.round(qty * 100)) > 1e-6) throw new Err(400, "Quantity must be more than 0, with at most 2 decimals");
    return { text: text("Invoice line", 200, true)(x.text), qty, rate: whole("Rate")(x.rate) };
  }));
};
const flag = (v) => (v ? 1 : 0);

export const TABLES = {
  companies: { name: text("Company name", 120, true), industry: text("Industry"), city: text("City"), contact: text("Contact person"), role: text("Contact role"), phone: text("Phone", 40),
    email: text("Email"), source: text("Source"), notes: text("Notes", 4000), cluster_id: ref("Cluster", "clusters"), gstin: text("GSTIN", 20), address: text("Address", 500) },
  deals: { company_id: ref("Company", "companies", true), title: text("Deal title", 160, true), need: text("Need", 4000), solution: text("Solution"), value: whole("Value"), timeline: text("Timeline"),
    decision_maker: text("Decision maker"), stage: pick("Stage", STAGES), owner_id: ref("Owner", "users"), next_action: text("Next action"), next_date: date("Next action date"), lost_reason: text("Reason for losing", 500) },
  projects: { company_id: ref("Company", "companies", true), name: text("Project name", 160, true), scope: text("Scope", 4000), status: pick("Status", PROJECT_STATUS), owner_id: ref("Owner", "users"),
    deadline: date("Deadline"), amount: whole("Amount"), received: whole("Amount received"), link: url("Link"), cluster_id: ref("Cluster", "clusters"), members: idList("Team member", "users") },
  tasks: { title: text("Task", 200, true), owner_id: ref("Owner", "users", true), due: date("Due date"), done: flag, project_id: ref("Project", "projects"), status: pick("Status", TASK_STATUS), priority: pick("Priority", PRIORITY), detail: text("Details", 4000) },
  milestones: { project_id: ref("Project", "projects", true), name: text("Milestone", 160, true), due: date("Due date"), done: flag },
  clusters: { name: text("Cluster name", 60, true), description: text("Description", 300), icon: pick("Icon", CLUSTER_ICONS), lead_id: ref("Lead", "users"), keywords: text("Keywords", 500), starter: text("Starter tasks", 4000) },
  invoices: { project_id: ref("Project", "projects", true), date: date("Invoice date", true), due: date("Due date"), items, gst: whole("GST %", 0, 40), status: pick("Status", INVOICE_STATUS), notes: text("Notes", 1000) },
};
const DEFAULTS = { deals: { stage: "New" }, projects: { status: "Not started" }, tasks: { status: "To do", priority: "Normal" }, clusters: { icon: "folder" }, invoices: { status: "Draft" } };
const MONEY = { deals: ["value"], projects: ["amount", "received"] };

export function clean(table, body, old) {
  const out = {};
  for (const [k, check] of Object.entries(TABLES[table])) {
    if (old && (!(k in body) || body[k] === old[k])) continue; // unchanged values stay, even if their owner has since left
    out[k] = check(k in body ? body[k] : DEFAULTS[table]?.[k], old?.[k]);
  }
  return out;
}

// ---------- who is asking ----------
export function permsOf(user) {
  if (user.role === "admin") return ADMIN;
  const r = one("SELECT perms FROM roles WHERE key=? AND deleted=0", user.role);
  let p = {}; try { p = JSON.parse(r?.perms || "{}"); } catch { /* no access */ }
  return cleanPerms(p);
}
export const actor = (user) => ({ ...access(user, permsOf(user), all), user, id: user.id, admin: user.role === "admin" });
const DENIED = "Your role does not allow this. Ask an admin.";
export const need = (ok) => { if (!ok) throw new Err(403, DENIED); };
// Reads one record. A record outside someone's access looks the same as one that does not exist.
export function get(me, table, id, right = "see") {
  const r = one(`SELECT * FROM ${table} WHERE id=? AND deleted=0`, Number(id));
  if (!r || (table !== "clusters" && !me.see(table, r))) throw new Err(404, "This record no longer exists");
  if (right !== "see") need(me[right](table, r));
  return r;
}
export const checkRev = (old, body) => { if (body.rev !== old.rev) throw new Err(409, "A teammate changed this record just now. The latest version has been loaded, please try again."); };

// ---------- saving, with the activity log ----------
let quiet = false; // an import is logged once, not once per row
export function audit(me, action, item = "", item_id = null, label = "", detail = "") {
  if (quiet) return;
  const id = Number(run("INSERT INTO audit(at,user_id,action,item,item_id,label,detail) VALUES(?,?,?,?,?,?,?)", now(), me?.id ?? null, action, item, item_id, String(label).slice(0, 200), detail.slice(0, 800)).lastInsertRowid);
  if (id % 500 === 0) run("DELETE FROM audit WHERE id<=?", id - 20000);
}
export const quietly = (fn) => { quiet = true; try { return fn(); } finally { quiet = false; } };
const ITEM = { companies: "Client", deals: "Deal", projects: "Project", tasks: "Task", milestones: "Milestone", clusters: "Cluster", invoices: "Invoice", payments: "Payment", roles: "Role" };
const title = (r) => r.name || r.title || r.number || "";
const shown = (k, v) => {
  if (v == null || v === "") return "empty";
  if (k === "owner_id" || k === "lead_id") return one("SELECT name FROM users WHERE id=?", v)?.name || "someone";
  if (k === "cluster_id") return one("SELECT name FROM clusters WHERE id=?", v)?.name || "a cluster";
  if (k === "company_id") return one("SELECT name FROM companies WHERE id=?", v)?.name || "a client";
  if (k === "project_id") return one("SELECT name FROM projects WHERE id=?", v)?.name || "a project";
  return k === "done" ? (v ? "yes" : "no") : String(v).replace(/\s+/g, " ").slice(0, 60);
};
const changed = (old, row) => Object.keys(row).filter((k) => row[k] !== old[k]).map((k) => {
  const name = k.replace(/_id$/, "").replaceAll("_", " "), label = name[0].toUpperCase() + name.slice(1);
  return ["members", "items", "scope", "notes", "need", "detail", "starter", "keywords", "perms"].includes(k) ? `${label} changed` : `${label}: ${shown(k, old[k])} → ${shown(k, row[k])}`;
}).join("; ");
export function insert(table, row, me, log = true) {
  const r = { ...row, created_at: now(), updated_at: now(), created_by: me?.id ?? null }, k = Object.keys(r);
  const id = Number(run(`INSERT INTO ${table}(${k}) VALUES(${k.map(() => "?")})`, ...Object.values(r)).lastInsertRowid);
  if (log && ITEM[table]) audit(me, "created", ITEM[table], id, title(row));
  return id;
}
export function update(table, old, row, me, action = "changed", at = now()) {
  const what = action === "changed" ? changed(old, row) : "";
  if (action === "changed" && !what) return;
  const r = { ...row, updated_at: at, rev: old.rev + 1 };
  run(`UPDATE ${table} SET ${Object.keys(r).map((k) => k + "=?")} WHERE id=?`, ...Object.values(r), old.id);
  if (me && ITEM[table]) audit(me, action, ITEM[table], old.id, title({ ...old, ...row }), what);
}
export function notify(me, ids, message, link) {
  for (const id of new Set(ids)) {
    if (!id || id === me.id || !one("SELECT id FROM users WHERE id=? AND active=1", id)) continue;
    run("INSERT INTO notifications(user_id,at,text,link) VALUES(?,?,?,?)", id, now(), message.slice(0, 300), link);
    const old = one("SELECT id FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 1 OFFSET 100", id);
    if (old) run("DELETE FROM notifications WHERE user_id=? AND id<=?", id, old.id);
  }
}
const hideMoney = (me, table, body) => { if (me.perms.money || !MONEY[table]) return body; const b = { ...body }; for (const k of MONEY[table]) delete b[k]; return b; };

// ---------- clients and deals ----------
export const logActivity = (deal_id, type, txt, me) => insert("activities", { deal_id, type, text: txt }, me, false);
export function createCompany(body, me) {
  need(me.perms.sales.edit !== "none");
  return insert("companies", clean("companies", body), me);
}
function checkDeal(d) {
  if (d.stage === "Lost" && !d.lost_reason) throw new Err(400, "Add the reason this deal was lost");
  if (CLOSED.includes(d.stage)) return;
  if (!d.owner_id) throw new Err(400, "Every open deal needs an owner");
  if (!d.next_action || !d.next_date) throw new Err(400, "Every open deal needs a next action and a date");
}
const clientOf = (id) => one("SELECT name FROM companies WHERE id=?", id)?.name || "";
export function createDeal(body, me) {
  need(me.perms.sales.edit !== "none");
  const d = clean("deals", hideMoney(me, "deals", body));
  checkDeal(d);
  const id = insert("deals", CLOSED.includes(d.stage) ? { ...d, next_action: "", next_date: "" } : d, me);
  logActivity(id, "System", `Deal created at ${d.stage}`, me);
  if (!quiet) notify(me, [d.owner_id], `${me.user.name} gave you a deal: ${clientOf(d.company_id)}, ${d.title}`, `deal/${id}`);
  if (d.stage === "Won") projectFor(id, me);
  return id;
}
function projectFor(dealId, me) {
  if (one("SELECT id FROM projects WHERE deal_id=? AND deleted=0", dealId)) return;
  const d = one("SELECT * FROM deals WHERE id=?", dealId), c = one("SELECT cluster_id FROM companies WHERE id=?", d.company_id);
  const id = insert("projects", { company_id: d.company_id, deal_id: d.id, name: d.title, scope: d.need, owner_id: d.owner_id, amount: d.value, cluster_id: c.cluster_id }, me);
  const lead = c.cluster_id && one("SELECT lead_id FROM clusters WHERE id=?", c.cluster_id)?.lead_id;
  notify(me, [d.owner_id, lead], `${clientOf(d.company_id)} said yes. Project created: ${d.title}`, `project/${id}`);
}
export function updateDeal(old, body, me) {
  const ch = clean("deals", hideMoney(me, "deals", body), old), next = { ...old, ...ch };
  checkDeal(next);
  if (CLOSED.includes(next.stage)) { ch.next_action = ""; ch.next_date = ""; }
  if (next.stage !== "Lost") ch.lost_reason = "";
  update("deals", old, ch, me);
  if (next.stage !== old.stage) logActivity(old.id, "System", `${old.stage} → ${next.stage}${next.stage === "Lost" ? ": " + next.lost_reason : ""}`, me);
  if (next.owner_id !== old.owner_id) notify(me, [next.owner_id], `${me.user.name} gave you a deal: ${clientOf(next.company_id)}, ${next.title}`, `deal/${old.id}`);
  if (next.stage === "Won") projectFor(old.id, me);
}

// ---------- projects, tasks, milestones, comments ----------
const note = (project_id, txt, me) => insert("comments", { project_id, type: "System", text: txt }, me, false);
export function saveProject(old, body, me) {
  body = hideMoney(me, "projects", body);
  if (old && one("SELECT id FROM payments WHERE project_id=? AND deleted=0", old.id)) delete body.received; // the payments decide it
  const p = clean("projects", body, old);
  if (p.company_id && !old && !canUseClient(me, p.company_id)) throw new Err(400, "Company was not found");
  if (!old) p.cluster_id ??= one("SELECT cluster_id FROM companies WHERE id=?", p.company_id).cluster_id;
  const id = old ? (update("projects", old, p, me), old.id) : insert("projects", p, me), next = { ...old, ...p };
  if (old && p.status && p.status !== old.status) note(id, `${old.status} → ${p.status}`, me);
  const before = new Set(old ? [old.owner_id, ...members(old)] : []);
  notify(me, [next.owner_id, ...members(next)].filter((x) => !before.has(x)), `${me.user.name} added you to the project ${next.name}`, `project/${id}`);
  return id;
}
const canUseClient = (me, id) => me.see("companies", one("SELECT * FROM companies WHERE id=?", id)) || all("SELECT * FROM projects WHERE company_id=? AND deleted=0", id).some((p) => me.see("projects", p));
export function saveTask(old, body, me) {
  if ("status" in body && body.status !== old?.status) body = { ...body, done: body.status === "Done" ? 1 : 0 };
  else if ("done" in body && !!body.done !== !!old?.done) body = { ...body, status: body.done ? "Done" : "To do" };
  const t = clean("tasks", body, old), next = { ...old, ...t };
  if (t.project_id && t.project_id !== old?.project_id) get(me, "projects", t.project_id);
  const id = old ? (update("tasks", old, t, me), old.id) : insert("tasks", t, me);
  if (next.owner_id !== old?.owner_id) notify(me, [next.owner_id], `${me.user.name} gave you a task: ${next.title}`, `task/${id}`);
  if (old && next.done && !old.done) notify(me, [old.created_by], `${me.user.name} finished: ${next.title}`, `task/${id}`);
  else if (old && next.status === "Review" && old.status !== "Review") { const p = next.project_id && one("SELECT owner_id FROM projects WHERE id=?", next.project_id); notify(me, [p?.owner_id || old.created_by], `Ready for review: ${next.title}`, `task/${id}`); }
  return id;
}
export function addComment(body, me) {
  need(me.perms.projects.edit !== "none" || me.perms.tasks.edit !== "none");
  const txt = text("Comment", 4000, true)(body.text), t = body.task_id ? get(me, "tasks", body.task_id) : null, pid = t ? t.project_id : body.project_id;
  const p = pid ? (t ? one("SELECT * FROM projects WHERE id=?", pid) : get(me, "projects", pid)) : null;
  if (!t && !p) throw new Err(400, "Choose a project or a task");
  const id = insert("comments", { project_id: p?.id ?? null, task_id: t?.id ?? null, text: txt }, me, false);
  const said = all("SELECT id,name FROM users WHERE active=1").filter((u) => txt.toLowerCase().includes("@" + u.name.toLowerCase().split(" ")[0])).map((u) => u.id);
  const able = (uid) => { const u = one("SELECT id,name,role,clusters FROM users WHERE id=?", uid); return u && actor(u).see(t ? "tasks" : "projects", t || p); };
  const who = t ? [t.owner_id, t.created_by, ...said] : [p.owner_id, ...members(p), ...said];
  notify(me, who.filter((x) => x && able(x)), `${me.user.name} on ${t ? t.title : p.name}: ${txt.replace(/\s+/g, " ").slice(0, 120)}`, t ? `task/${t.id}` : `project/${p.id}`);
  return id;
}
// Adds the cluster's usual first tasks. Tasks that are already in the project are not repeated.
export function addStarter(p, me) {
  need(me.perms.tasks.edit !== "none");
  const cid = p.cluster_id ?? one("SELECT cluster_id FROM companies WHERE id=?", p.company_id).cluster_id, c = cid && one("SELECT * FROM clusters WHERE id=? AND deleted=0", cid);
  const have = new Set(all("SELECT title FROM tasks WHERE project_id=? AND deleted=0", p.id).map((t) => t.title.toLowerCase()));
  const list = (c?.starter || "").split("\n").map((x) => x.trim().slice(0, 200)).filter((x) => x && !have.has(x.toLowerCase()));
  if (!list.length) throw new Err(400, c ? "This project already has all the starter tasks" : "Choose a cluster for this project first");
  const lead = p.owner_id && one("SELECT id FROM users WHERE id=? AND active=1", p.owner_id)?.id;
  for (const t of list) insert("tasks", { title: t, owner_id: lead || me.id, project_id: p.id }, me);
  notify(me, [lead], `${list.length} starter tasks were added to ${p.name}`, `project/${p.id}`);
  return list.length;
}

// ---------- invoices and payments ----------
const paidOn = (id) => one("SELECT coalesce(sum(amount),0) n FROM payments WHERE invoice_id=? AND deleted=0", id).n;
const totals = (i) => { const amount = JSON.parse(i.items).reduce((n, x) => n + Math.round(x.qty * x.rate), 0); return { amount, total: amount + Math.round((amount * i.gst) / 100) }; };
export function saveInvoice(old, body, me) {
  need(me.perms.billing.edit !== "none");
  const i = clean("invoices", body, old);
  if (!old) {
    get(me, "projects", i.project_id); need(me.edit("invoices", i));
    const base = `${setting("business").prefix || "INV"}-${i.date.slice(0, 4)}-`;
    const last = Math.max(0, ...all("SELECT number FROM invoices").filter((x) => x.number.startsWith(base)).map((x) => Number(x.number.slice(base.length)) || 0));
    return insert("invoices", { ...i, ...totals(i), number: base + String(last + 1).padStart(4, "0") }, me);
  }
  delete i.project_id;
  if (old.status === "Cancelled") throw new Err(400, "A cancelled invoice cannot be changed");
  if (old.status === "Sent" && ["items", "gst", "date"].some((k) => k in i && i[k] !== old[k])) throw new Err(400, "This invoice was already sent. Cancel it and make a new one.");
  if (i.status && i.status !== "Sent" && paidOn(old.id)) throw new Err(400, "This invoice has payments. Delete them first.");
  update("invoices", old, { ...i, ...totals({ ...old, ...i }) }, me);
  return old.id;
}
export function addPayment(body, me) {
  need(me.perms.billing.edit !== "none");
  const inv = body.invoice_id ? get(me, "invoices", body.invoice_id, "edit") : null, p = get(me, "projects", inv ? inv.project_id : body.project_id);
  need(me.edit("payments", { project_id: p.id }));
  const amount = whole("Amount", 0)(body.amount);
  if (!amount) throw new Err(400, "Enter the amount received");
  if (inv && inv.status !== "Sent") throw new Err(400, "Mark the invoice as sent before adding a payment");
  if (inv && amount > inv.total - paidOn(inv.id)) throw new Err(400, `This is more than the balance of ₹${(inv.total - paidOn(inv.id)).toLocaleString("en-IN")}`);
  const id = insert("payments", { project_id: p.id, invoice_id: inv?.id ?? null, date: date("Payment date", true)(body.date), amount, method: pick("Method", METHODS)(body.method || "UPI"), reference: text("Reference")(body.reference) }, me, false);
  audit(me, "created", "Payment", id, `₹${amount.toLocaleString("en-IN")} for ${p.name}`);
  update("projects", p, { received: p.received + amount });
  notify(me, [p.owner_id].filter((x) => { const u = x && one("SELECT id,role,clusters FROM users WHERE id=?", x); return u && permsOf(u).money; }), `₹${amount.toLocaleString("en-IN")} received for ${p.name}`, `project/${p.id}`);
  return id;
}

// ---------- deleting and restoring ----------
export function remove(table, id, me) {
  const old = get(me, table, id);
  if (table === "clusters") need(me.perms.settings);
  else if (table === "tasks") need(me.remove(table, old) || (me.edit(table, old) && old.created_by === me.id));
  else if (table === "milestones") need(me.edit(table, old));
  else if (table === "comments") need(old.type !== "System" && (old.created_by === me.id || me.admin));
  else need(me.remove(table, old));
  const at = now(), used = (sql) => one(sql, old.id);
  if (table === "companies" && (used("SELECT id FROM deals WHERE company_id=? AND deleted=0") || used("SELECT id FROM projects WHERE company_id=? AND deleted=0"))) throw new Err(400, "Delete this company's deals and projects first");
  if (table === "clusters" && (used("SELECT id FROM companies WHERE cluster_id=? AND deleted=0") || used("SELECT id FROM projects WHERE cluster_id=? AND deleted=0"))) throw new Err(400, "Move this cluster's clients and projects to another cluster first");
  if (table === "projects") {
    if (used("SELECT id FROM invoices WHERE project_id=? AND deleted=0") || used("SELECT id FROM payments WHERE project_id=? AND deleted=0")) throw new Err(400, "This project has invoices or payments. Set its status to Closed instead.");
    run("UPDATE tasks SET deleted=1, updated_at=?, rev=rev+1 WHERE project_id=? AND deleted=0", at, old.id);
  }
  if (table === "invoices" && old.status !== "Draft") throw new Err(400, "Only a draft can be deleted. Cancel this invoice instead.");
  if (table === "payments") { const p = one("SELECT * FROM projects WHERE id=?", old.project_id); update("projects", p, { received: Math.max(0, p.received - old.amount) }); }
  update(table, old, { deleted: 1 }, table === "comments" ? null : me, "deleted", at);
}
export const BIN = ["companies", "deals", "projects", "tasks"];
export function binList(me) {
  need(me.perms.bin);
  const found = BIN.flatMap((t) => all(`SELECT * FROM ${t} WHERE deleted=1 ORDER BY updated_at DESC LIMIT 200`).filter((r) => me.see(t, r)).map((r) => ({ table: t, item: ITEM[t], id: r.id, label: title(r), at: r.updated_at,
    by: one("SELECT user_id FROM audit WHERE item=? AND item_id=? AND action='deleted' ORDER BY id DESC LIMIT 1", ITEM[t], r.id)?.user_id ?? null })));
  return found.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200);
}
export function restore(table, id, me) {
  need(me.perms.bin && BIN.includes(table));
  const r = one(`SELECT * FROM ${table} WHERE id=? AND deleted=1`, Number(id));
  if (!r || !me.see(table, r)) throw new Err(404, "This record is not in the recycle bin");
  const gone = (t, x) => x != null && one(`SELECT deleted FROM ${t} WHERE id=?`, x)?.deleted;
  if (gone("companies", r.company_id)) throw new Err(400, "Restore the client first");
  if (gone("projects", r.project_id)) throw new Err(400, "Restore the project first");
  if (table === "projects") run("UPDATE tasks SET deleted=0, rev=rev+1 WHERE project_id=? AND deleted=1 AND updated_at=?", r.id, r.updated_at); // the ones deleted with it
  update(table, r, { deleted: 0 }, me, "restored");
}

// ---------- settings and starting data ----------
const BUSINESS = { name: text("Business name", 120), address: text("Address", 500), gstin: text("GSTIN", 20), phone: text("Phone", 40), email: text("Email"), bank: text("Payment details", 500), terms: text("Terms", 1000),
  prefix: (v) => { v = text("Invoice prefix", 10)(v).toUpperCase(); if (v && !/^[A-Z0-9]+$/.test(v)) throw new Err(400, "Invoice prefix can use letters and numbers only"); return v; }, gst: whole("GST %", 0, 40) };
export const setting = (name) => JSON.parse(one("SELECT value FROM settings WHERE name=?", name)?.value || "{}");
export function saveBusiness(body, me) {
  need(me.perms.settings);
  const v = JSON.stringify(Object.fromEntries(Object.entries(BUSINESS).map(([k, f]) => [k, f(body[k])])));
  if (one("SELECT id FROM settings WHERE name='business'")) run("UPDATE settings SET value=? WHERE name='business'", v); else run("INSERT INTO settings(name,value) VALUES('business',?)", v);
  audit(me, "changed", "Settings", null, "Business details");
}
const CLUSTERS = [
  ["IT & Software", "code", "Software companies, startups and IT service work.", "software, it, startup, saas, tech, technology, digital", "Collect requirements\nSet up the repository and hosting\nDesign the main screens\nBuild the first version\nTest with the client\nGo live"],
  ["Manufacturing", "factory", "Factories, textiles, foundries and engineering units.", "manufacturing, manufacturer, factory, textile, textiles, garment, garments, foundry, engineering, pump, mill, mills, machine", "Visit the factory and note the process\nList items, machines and units\nSet up stock and purchase\nSet up production and job work\nImport opening stock\nTrain the store and accounts team\nGo live"],
  ["AI & Automation", "spark", "Chatbots, document reading, prediction and workflow automation.", "ai, automation, chatbot, machine learning, data, analytics", "Write down the task to automate\nCollect sample data\nBuild a small working proof\nMeasure accuracy with real cases\nConnect it to the client's system\nSet limits, logs and monitoring"],
  ["School & Education", "school", "Schools, colleges, coaching and training centres.", "school, college, education, academy, institute, coaching, training, university, tuition", "List classes, sections and staff\nSet up admissions and student records\nSet up attendance\nSet up fees and receipts\nImport student data\nTrain office staff and teachers\nGo live"],
  ["CRM & Business Apps", "chat", "CRM, billing, HR and other office software.", "crm, services, service, agency, consultancy, consulting, finance, insurance, real estate", "Map the sales or office process\nAgree the stages and fields\nImport existing data\nSet up users and roles\nTrain the team\nReview after two weeks"],
  ["Healthcare", "health", "Clinics, hospitals, labs and pharmacies.", "healthcare, hospital, clinic, medical, pharmacy, lab, dental, doctor", "List departments and doctors\nSet up patient records\nSet up appointments and billing\nCheck data privacy and access\nTrain the front desk\nGo live"],
  ["Retail & Trading", "shop", "Shops, distributors, wholesale and online stores.", "retail, trading, trader, traders, distribution, distributor, wholesale, shop, store, supermarket, ecommerce", "List products and prices\nSet up billing and stock\nSet up purchase and suppliers\nImport opening balances\nTrain the counter team\nGo live"],
];
export function seed() {
  for (const r of BUILTIN) if (!one("SELECT id FROM roles WHERE key=?", r.key)) insert("roles", { key: r.key, name: r.name, description: r.description, perms: JSON.stringify(r.perms), builtin: 1 }, null, false);
  if (!one("SELECT id FROM clusters LIMIT 1")) for (const [name, icon, description, keywords, starter] of CLUSTERS) insert("clusters", { name, icon, description, keywords, starter }, null, false);
  if (one("SELECT id FROM tasks WHERE done=1 AND status<>'Done' LIMIT 1")) run("UPDATE tasks SET status='Done' WHERE done=1 AND status<>'Done'");
}
