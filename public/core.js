// Shared by every screen: data, permissions, formatting, forms. Every value from the database goes through esc().
import { esc } from "/charts.js";
export { esc };

export const $ = (s, r = document) => r.querySelector(s);
export const app = $("#app"), dlg = $("#dlg"), cmd = $("#cmd");

// ---------- formatting ----------
export const rupee = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
export const compact = (n) => (n >= 1e7 ? "₹" + +(n / 1e7).toFixed(2) + " Cr" : n >= 1e5 ? "₹" + +(n / 1e5).toFixed(2) + " L" : rupee(n));
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const today = () => iso(new Date());
export const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
export const parse = (s) => new Date(s.length === 10 ? s + "T00:00" : s);
export const nice = (s) => (s ? parse(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(s.slice(0, 4) === today().slice(0, 4) ? {} : { year: "numeric" }) }) : "");
export const stamp = (s) => new Date(s).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
export const ago = (s) => { const m = Math.max(0, (Date.now() - new Date(s)) / 6e4); return m < 1 ? "just now" : m < 60 ? `${Math.floor(m)} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : m < 43200 ? `${Math.floor(m / 1440)} d ago` : nice(s); };
export const many = (n, w) => `${n} ${n === 1 ? w : w === "company" ? "companies" : w + "s"}`;

const ICONS = {
  Today: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>', Pipeline: '<rect x="3.500" y="4" width="5" height="16" rx="1.500"/><rect x="9.500" y="4" width="5" height="10" rx="1.500"/><rect x="15.500" y="4" width="5" height="13" rx="1.500"/>',
  Clients: '<path d="M5 21V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v16M14 10h4a1 1 0 0 1 1 1v10M3 21h18M8.500 8h2M8.500 12h2M8.500 16h2"/>', Projects: '<path d="M3 7a1.500 1.500 0 0 1 1.500-1.500H9l2 2.500h8.500A1.500 1.500 0 0 1 21 9.500v8a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 17.500z"/>',
  Tasks: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.500 12.200l2.400 2.400 4.600-5"/>', Reports: '<path d="M20.500 14A8.500 8.500 0 1 1 10 3.700V14z"/><path d="M14 3.500a8.500 8.500 0 0 1 6.500 6.500H14z"/>',
  Team: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c0-3.600 2.900-5.500 6.500-5.500s6.500 1.900 6.500 5.500M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.800c2.200.8 3.500 2.500 3.500 5.200"/>',
  Calendar: '<rect x="3.500" y="5" width="17" height="15.500" rx="2"/><path d="M3.500 10h17M8 3v4M16 3v4"/>', Clusters: '<rect x="3.500" y="3.500" width="7" height="7" rx="1.500"/><rect x="13.500" y="3.500" width="7" height="7" rx="1.500"/><rect x="3.500" y="13.500" width="7" height="7" rx="1.500"/><rect x="13.500" y="13.500" width="7" height="7" rx="1.500"/>',
  Invoices: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>', Settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', More: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>', plus: '<path d="M12 5v14M5 12h14"/>', up: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>', down: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  phone: '<path d="M5 4h4l1.500 5-2 1.500a12 12 0 0 0 5 5l1.500-2 5 1.500v4a1.500 1.500 0 0 1-1.600 1.500A16.500 16.500 0 0 1 3.500 5.600 1.500 1.500 0 0 1 5 4z"/>', chat: '<path d="M4 20l1.300-4A8 8 0 1 1 8.200 18.900z"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.500 7l8.500 6 8.500-6"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', edit: '<path d="M4 20l1-4L16.500 4.500l3 3L8 19z"/>', out: '<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>', key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>', go: '<path d="M9 6l6 6-6 6"/>', back: '<path d="M15 6l-6 6 6 6"/>', deal: '<path d="M4 8l8-4 8 4-8 4zM4 8v8l8 4 8-4V8M12 12v8"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 20.500h4"/>', flag: '<path d="M5 21V4M5 4h13l-2.500 4L18 12H5"/>', print: '<path d="M7 9V3.500h10V9M7 17H4.500v-6A1.500 1.500 0 0 1 6 9.500h12a1.500 1.500 0 0 1 1.500 1.500v6H17M7 14.500h10v6H7z"/>', undo: '<path d="M4 9h10a5 5 0 0 1 0 10H9M8 5L4 9l4 4"/>', lock: '<rect x="5" y="10.500" width="14" height="10" rx="2"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/>',
  code: '<path d="M8.500 7L4 12l4.500 5M15.500 7L20 12l-4.500 5M13.500 5l-3 14"/>', factory: '<path d="M3.500 20.500V9l5.500 4V9l5.500 4V4.500h4l2 16zM8 17h1M13 17h1"/>', spark: '<path d="M12 3.500l2 6.500 6.500 2-6.500 2-2 6.500-2-6.500L3.500 12l6.500-2z"/>', school: '<path d="M2.500 9.500L12 5l9.500 4.500L12 14zM6.500 11.500V17c3 2.500 8 2.500 11 0v-5.500M21.500 9.500V15"/>',
  health: '<path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z"/>', shop: '<path d="M4.500 10v10.500h15V10M3 9.500L5 4h14l2 5.500a2.500 2.500 0 0 1-4.500 1 2.700 2.700 0 0 1-4.500 0 2.700 2.700 0 0 1-4.500 0A2.500 2.500 0 0 1 3 9.500zM10 20.500V15h4v5.500"/>', truck: '<path d="M2.500 6h11v10.500h-11zM13.500 10h4l4 3.500v3h-8"/><circle cx="7" cy="17.500" r="2"/><circle cx="17" cy="17.500" r="2"/>', building: '<path d="M4 21V9l8-5 8 5v12M9.500 21v-5h5v5M9 11.500h.01M15 11.500h.01"/>', folder: '<path d="M3 7a1.500 1.500 0 0 1 1.500-1.500H9l2 2.500h8.500A1.500 1.500 0 0 1 21 9.500v8a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 17.500z"/>',
};
export const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ICONS.folder}</svg>`;

export const SOLUTIONS = ["ERP", "CRM", "Website", "SaaS product", "Custom software", "Other"];
export const SOURCES = ["Direct visit", "Referral", "Website", "WhatsApp", "Phone call", "Event", "Other"];
export const PROJECT_STEPS = { Building: (p) => !["Delivered", "Closed"].includes(p.status), Delivered: (p) => p.status === "Delivered", Closed: (p) => p.status === "Closed" };
export const active = PROJECT_STEPS.Building;

// ---------- data ----------
export let S = null;
let maps = {};
export function setState(s) {
  S = s; maps = {};
  if (!s) return;
  for (const k of ["users", "companies", "deals", "projects", "tasks", "clusters", "invoices", "roles"]) maps[k] = new Map(s[k].map((x) => [x.id, x]));
  const group = (list, key) => { const m = new Map(); for (const x of list) if (x[key] != null) (m.get(x[key]) || m.set(x[key], []).get(x[key])).push(x); return m; };
  maps.dealsOf = group(s.deals, "company_id"); maps.logOf = group(s.activities, "deal_id"); maps.projectsOf = group(s.projects, "company_id"); maps.tasksOf = group(s.tasks, "project_id");
  maps.milestonesOf = group(s.milestones, "project_id"); maps.invoicesOf = group(s.invoices, "project_id"); maps.paymentsOf = group(s.payments, "project_id"); maps.paidOn = group(s.payments, "invoice_id");
}
const of = (m) => (id) => maps[m]?.get(Number(id)) || [];
export const by = (list, id) => maps[list]?.get(Number(id));
export const dealsOf = of("dealsOf"), logOf = of("logOf"), projectsOf = of("projectsOf"), tasksOf = of("tasksOf"), milestonesOf = of("milestonesOf"), invoicesOf = of("invoicesOf"), paymentsOf = of("paymentsOf"), paidOn = of("paidOn");

// Filters and small choices that last while the page is open.
export const ui = { q: "", who: "", cluster: "", client: "all", task: "open", tasks: "list", project: "active", invoice: "all", period: "90", ptab: "board", month: "", sort: { key: "recent", dir: -1 }, shown: 50, demo: false, busy: false };
export const screens = {}, acts = {}, hooks = {};

export async function api(route, method = "GET", body) {
  if (ui.demo && method !== "GET") throw new Error("This is sample data, so nothing is saved. Click Exit preview to work with your own.");
  let r;
  try { r = await fetch("/api/" + route, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body && JSON.stringify(body) }); }
  catch { throw new Error("Cannot reach the CRM. Check your internet connection and try again."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && S) { setState(null); dlg.close(); hooks.boot(); }
    if (r.status === 409) load().catch(() => {});
    throw new Error(d.error || "Something went wrong. Please try again.");
  }
  return d;
}
export async function load() {
  if (!ui.demo) { const s = await api("state" + (S?.v ? "?v=" + encodeURIComponent(S.v) : "")); if (ui.demo) return; if (!s.same) setState(s); }
  hooks.render();
}
let timer;
export function toast(t) { const e = $("#toast"); e.textContent = t; e.classList.add("on"); clearTimeout(timer); timer = setTimeout(() => e.classList.remove("on"), 3500); }

// ---------- permissions, as sent by the server (which checks them again) ----------
export const can = (mod, what = "view") => { const p = S.perms[mod]; return typeof p === "object" ? (what === "remove" ? !!p.remove : p[what] !== "none") : !!p; };
export const isAdmin = () => S.me.role === "admin";
export const mayEdit = (x) => !!(x.can & 1);
export const mayDelete = (x) => !!(x.can & 2);
export const roleName = (key) => S.roles.find((r) => r.key === key)?.name || "Member";

// ---------- lookups ----------
export const uname = (id) => by("users", id)?.name || "Unassigned";
export const cname = (id) => by("companies", id)?.name || "";
const letters = (n) => esc(n.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase());
export const face = (id) => { const n = by("users", id)?.name; return n ? `<span class="face" title="${esc(n)}" aria-label="${esc(n)}">${letters(n)}</span>` : '<span class="face none" title="Unassigned" aria-label="Unassigned">?</span>'; };
export const faces = (ids) => `<span class="faces">${ids.slice(0, 4).map(face).join("")}${ids.length > 4 ? `<span class="face">+${ids.length - 4}</span>` : ""}</span>`;
export const logo = (c) => `<span class="logo-c" aria-hidden="true">${letters(c.name.replace(/[^\p{L}\p{N} ]/gu, "") || "?")}</span>`;
export const isOpen = (d) => d.stage !== "Won" && d.stage !== "Lost";
export function clusterOf(x) {
  if (x.project_id !== undefined) { const p = by("projects", x.project_id); return p ? clusterOf(p) : null; }
  if (x.company_id !== undefined) return x.cluster_id || by("companies", x.company_id)?.cluster_id || null;
  return x.cluster_id || null;
}
export const inCluster = (x) => !ui.cluster || (ui.cluster === "none" ? !clusterOf(x) : clusterOf(x) === Number(ui.cluster));
export const mine = (x) => (!ui.who || x.owner_id === Number(ui.who)) && inCluster(x);
export const clusterTag = (id) => { const c = by("clusters", id); return c ? `<span class="ctag">${icon(c.icon)}${esc(c.name)}</span>` : '<span class="muted">No cluster</span>'; };
export const stage = (s) => `<span class="pill p-${s}"><i></i>${esc(s)}</span>`;
export const status = (s) => `<span class="pill s-${esc(s.split(" ")[0])}"><i></i>${esc(s)}</span>`;
export const due = (d, plain) => `<span class="due ${!d || plain ? "" : d < today() ? "late" : d === today() ? "now" : ""}">${!d ? "No date" : d === today() ? "Today" : d === plus(1) ? "Tomorrow" : (d < today() && !plain ? "Overdue · " : "") + nice(d)}</span>`;
export const lastTouch = (dealId) => logOf(dealId)[0]?.created_at; // newest first
export const byDate = (k) => (a, b) => (a[k] || "9999").localeCompare(b[k] || "9999");
export const people = (sel) => S.users.filter((u) => u.active || u.id === sel).map((u) => [u.id, u.name + (u.active ? "" : " (removed)")]);
export const clusterList = () => S.clusters.map((c) => [c.id, c.name]).sort((a, b) => a[1].localeCompare(b[1]));

// ---------- pieces of a page ----------
export const act = (a, id, label, cls = "btn", ic = "") => `<button type="button" class="${cls}" data-act="${a}" data-id="${esc(id ?? "")}">${ic ? icon(ic) : ""}<span>${esc(label)}</span></button>`;
export const link = (a, id, label) => `<button type="button" class="link" data-act="${a}" data-id="${esc(id)}">${esc(label)}</button>`;
export const opts = (list, sel, blank) => (blank != null ? `<option value="">${esc(blank)}</option>` : "") + list.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(sel ?? "") ? "selected" : ""}>${esc(l)}</option>`; }).join("");
export const field = (label, name, val = "", attr = "", wide = "") => `<label class="${wide}">${label}<input name="${name}" value="${esc(val)}" ${attr}></label>`;
export const area = (label, name, val = "", attr = "") => `<label class="wide">${label}<textarea name="${name}" ${attr}>${esc(val)}</textarea></label>`;
export const select = (label, name, list, sel, blank, attr = "") => `<label>${label}<select name="${name}" ${attr}>${opts(list, sel, blank)}</select></label>`;
export const checks = (label, name, list, sel, note = "") => `<fieldset class="wide checks"><legend>${label}</legend>${note ? `<p class="muted">${note}</p>` : ""}<div>${list.map(([v, l]) => `<label><input type="checkbox" name="${name}" value="${esc(v)}" ${sel.includes(v) ? "checked" : ""}><span>${esc(l)}</span></label>`).join("") || '<span class="muted">None yet</span>'}</div></fieldset>`;
export const withCurrent = (list, v) => (v && !list.includes(v) ? [...list, v] : list);
export const head = (title, sub, buttons = "", back = "") => `<header class="head"><div>${back ? `<a class="backlink" href="#${back[0]}">${icon("back")}<span>${back[1]}</span></a>` : ""}<h1>${esc(title)}</h1>${sub ? `<p>${sub}</p>` : ""}</div><div class="row">${buttons}</div></header>`;
export const whoFilter = () => `<select class="filter" data-filter="who" aria-label="Show work for">${opts(S.users.filter((u) => u.active).map((u) => [u.id, u.name]), ui.who, "Everyone")}</select>`;
export const clusterFilter = () => (S.clusters.length ? `<select class="filter" data-filter="cluster" aria-label="Show cluster">${opts([...clusterList(), ["none", "No cluster"]], ui.cluster, "All clusters")}</select>` : "");
export const filters = () => clusterFilter() + whoFilter();
export const tabs = (name, list, on) => `<div class="tabs" role="group" aria-label="Filter">${list.map(([v, l, n]) => `<button type="button" data-tab="${name}:${v}" aria-pressed="${v === on}">${l}${n != null ? `<b>${n}</b>` : ""}</button>`).join("")}</div>`;
export const blank = (ic, title, text, buttons = "") => `<div class="blank">${icon(ic)}<h3>${title}</h3><p>${text}</p>${buttons ? `<div class="row">${buttons}</div>` : ""}</div>`;
export const kpi = (label, value, note, cls = "") => `<div class="${cls}"><span>${label}</span><b>${value}</b><small>${note}</small></div>`;
export const box = (title, note, body, cls = "", side = "") => `<section class="panel box ${cls}"><header><div><h2>${title}</h2>${note ? `<p>${note}</p>` : ""}</div>${side}</header>${body}</section>`;
export const group = (title, list, cls = "") => (list.length ? `<section class="group"><h2 class="${cls}">${title}<b>${list.length}</b></h2><ul class="list">${list.join("")}</ul></section>` : "");
export const table = (heads, rows, cls = "") => `<div class="tablewrap"><table class="data ${cls}"><thead><tr>${heads.map((h) => (h.startsWith("<th") ? h : h.startsWith("#") ? `<th class="num">${h.slice(1)}</th>` : `<th>${h}</th>`)).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div>`;
export const facts = (list) => `<dl>${list.map(([k, v]) => `<dt>${k}</dt><dd>${v ? (v.html ?? esc(v)) : '<span class="muted">Not set</span>'}</dd>`).join("")}</dl>`;
export const bar = (pct) => `<div class="prog"><svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="6" fill="var(--track)"/><rect width="${pct}" height="6" fill="var(--c2)"/></svg><span>${pct}%</span></div>`;
export const del = (tableName, x, label = "Delete") => act("del", `${tableName}/${x.id}`, label, "btn danger");
export const saysComment = (c) => `<li class="${c.type === "System" ? "sys" : ""}">${c.type === "System" ? "" : face(c.created_by)}<div><p class="muted"><b>${esc(uname(c.created_by))}</b> · ${ago(c.created_at)}${c.type !== "System" && (c.created_by === S.me.id || isAdmin()) && !ui.demo ? ` · ${act("del", `comments/${c.id}`, "Delete", "link quiet")}` : ""}</p><p>${c.type === "System" ? "Status: " : ""}${esc(c.text)}</p></div></li>`;
export const commentBox = (kind, id) => (can("projects", "edit") || can("tasks", "edit") ? `<form class="say" data-comment="${kind}:${id}"><textarea name="text" rows="2" maxlength="4000" required aria-label="Write a comment" placeholder="Write a comment. Use @name to tell someone."></textarea><p class="error" role="alert"></p><button class="btn primary">Comment</button></form>` : "");

// ---------- panels and forms ----------
let onSubmit = null;
export const submitForm = (f, form) => onSubmit(f, form);
export function show(title, body, submit, kind = "side") {
  onSubmit = submit?.run || null;
  const top = `<div class="dhead"><h2 id="dlg-title">${esc(title)}</h2><button type="button" class="iconbtn" data-act="close" aria-label="Close">${icon("x")}</button></div>`;
  dlg.className = kind;
  dlg.innerHTML = submit ? `<form>${top}<div class="dbody"><div class="grid">${body}</div></div><div class="dfoot"><p class="error" role="alert"></p><div class="actions">${submit.extra || ""}<button class="btn primary">${submit.label || "Save"}</button></div></div></form>` : `<div class="pane">${top}<div class="dbody">${body}</div></div>`;
  if (!dlg.open) dlg.showModal();
  $(".grid input:not([type=checkbox]), .grid textarea, .grid select", dlg)?.focus();
}
// After a save: refresh, then open the next panel or close. The record is already stored, so a refresh problem must not look like a failed save.
export async function saved(msg, after) {
  try { await load(); } catch { /* the next refresh will catch up */ }
  if (typeof after === "function") after(); else dlg.close();
  toast(msg);
}
// An input field that sends an id: "" means nobody.
export const idOf = (v) => (v ? Number(v) : null);
