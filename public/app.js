// ForgeLayer Team CRM: frontend. Every value from the database goes through esc() before it reaches the page.
import { esc, donut, funnel, line, trend } from "/charts.js";
import { sampleState } from "/sample.js";
import { FIELDS, guess, prepare, readCsv, readXlsx } from "/sheet.js";

const $ = (s, r = document) => r.querySelector(s);
const app = $("#app"), dlg = $("#dlg"), cmd = $("#cmd"), tipBox = $("#tip");
const rupee = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const compact = (n) => (n >= 1e7 ? "₹" + +(n / 1e7).toFixed(2) + " Cr" : n >= 1e5 ? "₹" + +(n / 1e5).toFixed(2) + " L" : rupee(n));
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = () => iso(new Date());
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const parse = (s) => new Date(s.length === 10 ? s + "T00:00" : s);
const nice = (s) => (s ? parse(s).toLocaleDateString("en-IN", { day: "numeric", month: "short", ...(s.slice(0, 4) === today().slice(0, 4) ? {} : { year: "numeric" }) }) : "");
const ago = (s) => { const m = Math.max(0, (Date.now() - new Date(s)) / 6e4); return m < 1 ? "just now" : m < 60 ? `${Math.floor(m)} min ago` : m < 1440 ? `${Math.floor(m / 60)} h ago` : m < 43200 ? `${Math.floor(m / 1440)} d ago` : nice(s); };
const many = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

const ICONS = {
  Today: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7.500V12l3 2"/>', Pipeline: '<rect x="3.500" y="4" width="5" height="16" rx="1.500"/><rect x="9.500" y="4" width="5" height="10" rx="1.500"/><rect x="15.500" y="4" width="5" height="13" rx="1.500"/>',
  Clients: '<path d="M5 21V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v16M14 10h4a1 1 0 0 1 1 1v10M3 21h18M8.500 8h2M8.500 12h2M8.500 16h2"/>', Projects: '<path d="M3 7a1.500 1.500 0 0 1 1.500-1.500H9l2 2.500h8.500A1.500 1.500 0 0 1 21 9.500v8a1.500 1.500 0 0 1-1.500 1.500h-15A1.500 1.500 0 0 1 3 17.500z"/>',
  Tasks: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.500 12.200l2.400 2.400 4.600-5"/>', Reports: '<path d="M20.500 14A8.500 8.500 0 1 1 10 3.700V14z"/><path d="M14 3.500a8.500 8.500 0 0 1 6.500 6.500H14z"/>',
  Team: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c0-3.600 2.900-5.500 6.500-5.500s6.500 1.900 6.500 5.500M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.800c2.200.8 3.500 2.500 3.500 5.200"/>',
  search: '<circle cx="11" cy="11" r="6.500"/><path d="M16 16l4.500 4.500"/>', plus: '<path d="M12 5v14M5 12h14"/>', up: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>', down: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  phone: '<path d="M5 4h4l1.500 5-2 1.500a12 12 0 0 0 5 5l1.500-2 5 1.500v4a1.500 1.500 0 0 1-1.600 1.500A16.500 16.500 0 0 1 3.500 5.600 1.500 1.500 0 0 1 5 4z"/>', chat: '<path d="M4 20l1.300-4A8 8 0 1 1 8.200 18.900z"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.500 7l8.500 6 8.500-6"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', edit: '<path d="M4 20l1-4L16.500 4.500l3 3L8 19z"/>', alert: '<path d="M12 4l9 16H3zM12 10v4.500M12 17.300v.2"/>', out: '<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>', key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>', go: '<path d="M9 6l6 6-6 6"/>', deal: '<path d="M4 8l8-4 8 4-8 4zM4 8v8l8 4 8-4V8M12 12v8"/>',
};
const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
const VIEWS = ["Today", "Pipeline", "Clients", "Projects", "Tasks", "Reports", "Team"];
const SOLUTIONS = ["ERP", "CRM", "Website", "SaaS product", "Custom software", "Other"];
const SOURCES = ["Direct visit", "Referral", "Website", "WhatsApp", "Phone call", "Event", "Other"];
const PROJECT_STEPS = { Building: (p) => !["Delivered", "Closed"].includes(p.status), Delivered: (p) => p.status === "Delivered", Closed: (p) => p.status === "Closed" };

let S = null, q = "", who = "", tab = "all", taskTab = "open", sort = { key: "recent", dir: -1 }, shown = 50, busy = false, demo = false, period = "90";
const view = () => VIEWS.find((v) => v.toLowerCase() === location.hash.slice(1)) || "Today";

async function api(route, method = "GET", body) {
  if (demo && method !== "GET") throw new Error("This is sample data, so nothing is saved. Click Exit preview to work with your own.");
  let r;
  try { r = await fetch("/api/" + route, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body && JSON.stringify(body) }); }
  catch { throw new Error("Cannot reach the CRM. Check your internet connection and try again."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && S) { S = null; dlg.close(); boot(); }
    if (r.status === 409) load().catch(() => {});
    throw new Error(d.error || "Something went wrong. Please try again.");
  }
  return d;
}
let timer;
function toast(t) { const e = $("#toast"); e.textContent = t; e.classList.add("on"); clearTimeout(timer); timer = setTimeout(() => e.classList.remove("on"), 3500); }
const load = async () => { if (!demo) S = await api("state"); render(); };

// ---------- lookups ----------
const by = (list, id) => S[list].find((x) => x.id === Number(id));
const uname = (id) => by("users", id)?.name || "Unassigned";
const cname = (id) => by("companies", id)?.name || "";
const letters = (n) => esc(n.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase());
const face = (id) => { const n = by("users", id)?.name; return n ? `<span class="face f${id % 6}" title="${esc(n)}" aria-label="${esc(n)}">${letters(n)}</span>` : '<span class="face none" title="Unassigned" aria-label="Unassigned">?</span>'; };
const logo = (c) => `<span class="logo-c f${c.id % 6}" aria-hidden="true">${letters(c.name.replace(/[^\p{L}\p{N} ]/gu, "") || "?")}</span>`;
const isOpen = (d) => d.stage !== "Won" && d.stage !== "Lost";
const mine = (x) => !who || x.owner_id === Number(who);
const stage = (s) => `<span class="pill p-${s}"><i></i>${esc(s)}</span>`;
const due = (d, plain) => `<span class="due ${!d || plain ? "" : d < today() ? "late" : d === today() ? "now" : ""}">${!d ? "No date" : d === today() ? "Today" : d === plus(1) ? "Tomorrow" : (d < today() && !plain ? "Overdue · " : "") + nice(d)}</span>`;
const act = (a, id, label, cls = "btn", ic = "") => `<button type="button" class="${cls}" data-act="${a}" data-id="${esc(id ?? "")}">${ic ? icon(ic) : ""}<span>${esc(label)}</span></button>`;
const opts = (list, sel, blank) => (blank != null ? `<option value="">${esc(blank)}</option>` : "") + list.map((o) => {
  const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(sel ?? "") ? "selected" : ""}>${esc(l)}</option>`; }).join("");
const people = (sel) => S.users.filter((u) => u.active || u.id === sel).map((u) => [u.id, u.name + (u.active ? "" : " (removed)")]);
const field = (label, name, val = "", attr = "", wide = "") => `<label class="${wide}">${label}<input name="${name}" value="${esc(val)}" ${attr}></label>`;
const area = (label, name, val = "", attr = "") => `<label class="wide">${label}<textarea name="${name}" ${attr}>${esc(val)}</textarea></label>`;
const select = (label, name, list, sel, blank, attr = "") => `<label>${label}<select name="${name}" ${attr}>${opts(list, sel, blank)}</select></label>`;
const withCurrent = (list, v) => (v && !list.includes(v) ? [...list, v] : list);
const waLink = (p) => { const d = p.replace(/\D/g, "").replace(/^0/, ""); return d.length >= 10 ? `https://wa.me/${d.length === 10 ? "91" + d : d}` : ""; };
const lastTouch = (dealId) => S.activities.find((a) => a.deal_id === dealId)?.created_at; // newest first
const byDate = (k) => (a, b) => (a[k] || "9999").localeCompare(b[k] || "9999");
const say = (a) => (a.type === "System" ? a.text.startsWith("Deal created") ? "added the deal" : `moved it: ${a.text}` : `${{ Meeting: "had a meeting", Call: "called", WhatsApp: "sent a WhatsApp", Email: "sent an email", Demo: "gave a demo", Note: "added a note" }[a.type]}`);

// ---------- screens ----------
const head = (title, sub, buttons = "") => `<header class="head"><div><h1>${title}</h1><p>${sub}</p></div><div class="row">${buttons}</div></header>`;
const whoFilter = () => `<select class="filter" data-filter="who" aria-label="Show work for">${opts(S.users.filter((u) => u.active).map((u) => [u.id, u.name]), who, "Everyone")}</select>`;
const newClient = () => act("intake", "", "New client", "btn primary", "plus");
const tabs = (name, list, on) => `<div class="tabs" role="group" aria-label="Filter">${list.map(([v, l, n]) => `<button type="button" data-tab="${name}:${v}" aria-pressed="${v === on}">${l}${n != null ? `<b>${n}</b>` : ""}</button>`).join("")}</div>`;
const blank = (ic, title, text, buttons = "") => `<div class="blank">${icon(ic)}<h3>${title}</h3><p>${text}</p><div class="row">${buttons}</div></div>`;
const kpi = (label, value, note, cls = "") => `<div class="${cls}"><span>${label}</span><b>${value}</b><small>${note}</small></div>`;
const delta = (now, before, days) => { if (!days) return "All time"; if (!before) return now ? "None in the period before" : `Last ${days} days`; const p = Math.round(((now - before) / before) * 100); return `<i class="${p > 0 ? "up" : p < 0 ? "dn" : ""}">${p > 0 ? "↑" : p < 0 ? "↓" : ""} ${Math.abs(p)}%</i> vs previous ${days} days`; };
const box = (title, note, body, cls = "", side = "") => `<section class="panel box ${cls}"><header><div><h2>${title}</h2>${note ? `<p>${note}</p>` : ""}</div>${side}</header>${body}</section>`;
const previewBtn = () => act("preview", "", "Preview with sample data");
// What the history says about each deal: how far it got, and when it was won or lost.
function journeys() {
  const m = new Map(S.deals.map((d) => [d.id, { d, reach: 0, from: 0, end: null }]));
  for (let i = S.activities.length - 1; i >= 0; i--) { // oldest first
    const a = S.activities[i], j = a.type === "System" && m.get(a.deal_id); if (!j) continue;
    const made = a.text.match(/^Deal created at (\w+)/), mv = a.text.match(/^(\w+) → (\w+)/), to = made?.[1] || mv?.[2], k = S.stages.indexOf(to);
    if (k >= 0 && k < 6) { j.reach = Math.max(j.reach, k); j.from = k; j.end = null; }
    if (k >= 6) j.end = a.created_at;
  }
  for (const j of m.values()) { if (j.d.stage === "Won") j.reach = 6; if (!isOpen(j.d) && !j.end) j.end = j.d.updated_at; }
  return [...m.values()];
}
const followUp = (d) => `<li class="line">${face(d.owner_id)}<div class="grow"><button type="button" class="link" data-act="deal" data-id="${d.id}">${esc(cname(d.company_id))}</button><p>${esc(d.next_action)}</p></div>${stage(d.stage)}${due(d.next_date)}${act("log", d.id, "Log", "btn small")}</li>`;
const taskRow = (t) => `<li class="line ${t.done ? "done" : ""}"><input type="checkbox" data-done="${t.id}" ${t.done ? "checked" : ""} aria-label="Mark done: ${esc(t.title)}"><div class="grow"><button type="button" class="link" data-act="task" data-id="${t.id}">${esc(t.title)}</button>${t.project_id && by("projects", t.project_id) ? `<p>${esc(by("projects", t.project_id).name)}</p>` : ""}</div>${due(t.due, t.done)}${face(t.owner_id)}</li>`;
const group = (title, items, cls = "") => (items.length ? `<section class="group"><h2 class="${cls}">${title}<b>${items.length}</b></h2><ul class="list">${items.join("")}</ul></section>` : "");

const screens = {
  Today() {
    const t = today(), open = S.deals.filter((d) => isOpen(d) && mine(d)).sort(byDate("next_date")), tasks = S.tasks.filter((x) => !x.done && mine(x)).sort(byDate("due"));
    const month = t.slice(0, 7), won = S.projects.filter((p) => p.deal_id && mine(p) && iso(new Date(p.created_at)).startsWith(month));
    const owed = S.projects.filter((p) => mine(p) && p.amount > p.received), sum = (l, k) => l.reduce((n, x) => n + x[k], 0);
    const pick = (f) => [...open.filter((d) => f(d.next_date)).map(followUp), ...tasks.filter((x) => x.due && f(x.due)).map(taskRow)];
    const late = pick((d) => d < t), now = pick((d) => d === t), soon = pick((d) => d > t && d <= plus(7));
    const quiet = open.filter((d) => { const a = lastTouch(d.id); return a && Date.now() - new Date(a) > 14 * 864e5; }).slice(0, 5);
    const feed = S.activities.filter((a) => by("deals", a.deal_id)).slice(0, 7), day = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
    if (!S.deals.length) {
      const step = (done, title, text, btn) => `<li class="${done ? "ok" : ""}"><span class="tick">${done ? icon("check") : ""}</span><div class="grow"><b>${title}</b><p>${text}</p></div>${done ? '<span class="muted">Done</span>' : btn}</li>`;
      return head("Today", day) + `<div class="start"><h2>Set up your workspace</h2><p>Three steps, then this page shows what needs your attention each day.</p><ul>${step(S.companies.length > 0, "Add your clients", "Import your Excel list, or enter one by hand.", act("importer", "", "Import from Excel", "btn primary", "up"))}${step(false, "Create your first deal", "A deal has a stage, an owner and a next action.", S.companies.length ? `<a class="btn" href="#clients">Open clients</a>` : act("intake", "", "New client"))}${step(S.users.filter((u) => u.active).length > 1, "Invite your team", "Each member gets their own login.", S.me.role === "admin" ? act("member", "", "Add member") : '<span class="muted">Ask an admin</span>')}</ul><footer><span>Want to see how it looks when it is in use?</span>${previewBtn()}</footer></div>`;
    }
    const max = Math.max(1, ...S.stages.slice(0, 6).map((s) => open.filter((d) => d.stage === s).length));
    return head("Today", day, whoFilter() + newClient()) +
      `<div class="kpis">${kpi("Needs action", late.length + now.length, late.length ? `<i class="dn">${late.length} overdue</i>` : "Nothing overdue")}${kpi("Open pipeline", compact(sum(open, "value")), many(open.length, "deal"))}${kpi("Won this month", compact(sum(won, "amount")), many(won.length, "deal"))}${kpi("To collect", compact(owed.reduce((n, p) => n + p.amount - p.received, 0)), `From ${many(owed.length, "project")}`)}</div>
      <div class="split"><div>${group("Overdue", late, "late") + group("Today", now) + group("Next 7 days", soon) || `<div class="panel">${blank("Tasks", "All clear", "No follow-ups or tasks for the next 7 days.")}</div>`}</div>
      <aside>${box("Open deals by stage", "", S.stages.slice(0, 6).map((s) => { const n = open.filter((d) => d.stage === s).length; return `<button type="button" class="stagerow" data-act="step" data-id="${s}"><span>${s}</span>${line((n / max) * 100)}<b>${n}</b></button>`; }).join(""))}
      ${quiet.length ? box("Gone quiet", "No update for more than 14 days", quiet.map((d) => `<p class="mini"><button type="button" class="link" data-act="deal" data-id="${d.id}">${esc(cname(d.company_id))}</button><span>${ago(lastTouch(d.id))}</span></p>`).join("")) : ""}
      ${box("Recent activity", "", feed.length ? `<ul class="feed">${feed.map((a) => { const d = by("deals", a.deal_id); return `<li>${face(a.created_by)}<div><p><b>${esc(uname(a.created_by))}</b> ${esc(say(a))}</p><p class="muted"><button type="button" class="link" data-act="deal" data-id="${d.id}">${esc(cname(d.company_id))}</button> · ${ago(a.created_at)}</p></div></li>`; }).join("")}</ul>` : '<p class="none">Updates from your team will show here.</p>')}</aside></div>`;
  },
  Pipeline() {
    const deals = S.deals.filter(mine), open = deals.filter(isOpen);
    return head("Pipeline", `${many(open.length, "open deal")} worth ${compact(open.reduce((n, d) => n + d.value, 0))}`, whoFilter() + newClient()) + `<div class="board">` + S.stages.map((s) => {
      const list = deals.filter((d) => d.stage === s).sort(byDate("next_date"));
      return `<section class="col" data-stage="${s}" aria-label="${s}"><header>${stage(s)}<b>${list.length}</b><span>${list.length ? compact(list.reduce((n, d) => n + d.value, 0)) : ""}</span></header>${list.slice(0, 60).map((d) => `<article class="deal" draggable="true" data-deal="${d.id}"><button type="button" class="link" data-act="deal" data-id="${d.id}">${esc(cname(d.company_id))}</button><p>${esc(d.title)}</p>${isOpen(d) ? `<p class="todo">${icon("go")}${esc(d.next_action)}</p>` : ""}<footer>${isOpen(d) ? due(d.next_date).replace("Overdue", "Late") : `<span class="due">${ago(lastTouch(d.id) || d.updated_at)}</span>`}<strong>${d.value ? compact(d.value) : ""}</strong>${face(d.owner_id)}</footer><select data-move="${d.id}" aria-label="Stage for ${esc(d.title)}">${opts(S.stages, d.stage)}</select></article>`).join("") || '<p class="drop">Drop a deal here</p>'}${list.length > 60 ? `<p class="drop">and ${list.length - 60} more. Filter by member, or use Clients.</p>` : ""}</section>`;
    }).join("") + "</div>";
  },
  Clients() {
    const all = S.companies.map((c) => {
      const deals = S.deals.filter((d) => d.company_id === c.id), d = deals.find(isOpen) || deals[0];
      return { c, deals, d, open: deals.some(isOpen), won: deals.some((x) => x.stage === "Won"), value: deals.filter(isOpen).reduce((n, x) => n + x.value, 0), touch: deals.map((x) => lastTouch(x.id)).filter(Boolean).sort().at(-1) || c.created_at };
    }).filter((r) => !who || r.deals.some(mine));
    const kinds = { all: () => true, open: (r) => r.open, won: (r) => r.won, none: (r) => !r.deals.length };
    const key = { name: (r) => r.c.name.toLowerCase(), stage: (r) => (r.d ? S.stages.indexOf(r.d.stage) : 99), value: (r) => r.value, next: (r) => (r.d && isOpen(r.d) ? r.d.next_date : "9999"), recent: (r) => r.touch }[sort.key];
    const rows = all.filter(kinds[tab]).filter((r) => [r.c.name, r.c.contact, r.c.phone, r.c.city, r.c.industry, r.c.email].join(" ").toLowerCase().includes(q.toLowerCase())).sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) * sort.dir);
    const th = (k, l, cls = "") => `<th class="${cls}" aria-sort="${sort.key === k ? (sort.dir > 0 ? "ascending" : "descending") : "none"}"><button type="button" data-sort="${k}">${l}<i>${sort.key === k ? (sort.dir > 0 ? "↑" : "↓") : ""}</i></button></th>`;
    const tools = `<div class="tools">${tabs("client", [["all", "All", all.length], ["open", "Open deals", all.filter(kinds.open).length], ["won", "Won", all.filter(kinds.won).length], ["none", "No deal", all.filter(kinds.none).length]], tab)}<div class="find">${icon("search")}<input type="search" data-filter="q" value="${esc(q)}" placeholder="Search name, phone, city" aria-label="Search clients"></div></div>`;
    return head("Clients", many(S.companies.length, "company").replace("companys", "companies"), whoFilter() + `<a class="btn" href="/api/export.csv">${icon("down")}<span>Export</span></a>` + act("importer", "", "Import", "btn", "up") + newClient()) + tools +
      `<div class="panel flush">${rows.length ? `<div class="tablewrap"><table class="data"><thead><tr>${th("name", "Company")}<th>Contact</th>${th("stage", "Stage")}${th("value", "Open value", "num")}${th("next", "Next action")}<th>Owner</th>${th("recent", "Last update")}</tr></thead><tbody>${rows.slice(0, shown).map(({ c, d, value, touch, deals }) => `<tr data-act="company" data-id="${c.id}"><td><div class="who">${logo(c)}<div><button type="button" class="link" data-act="company" data-id="${c.id}">${esc(c.name)}</button><p>${esc([c.industry, c.city].filter(Boolean).join(" · "))}</p></div></div></td><td data-l="Contact">${c.contact || c.phone ? `<div>${esc(c.contact)}<p>${c.phone ? `<a href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}">${esc(c.phone)}</a>` : ""}</p></div>` : '<span class="muted">Not set</span>'}</td><td data-l="Stage">${d ? stage(d.stage) + (deals.length > 1 ? ` <span class="muted">+${deals.length - 1}</span>` : "") : '<span class="muted">No deal</span>'}</td><td data-l="Open value" class="num">${value ? rupee(value) : '<span class="muted">0</span>'}</td><td data-l="Next action">${d && isOpen(d) ? `<div><span class="clip">${esc(d.next_action)}</span><p>${due(d.next_date)}</p></div>` : '<span class="muted">None</span>'}</td><td data-l="Owner">${d ? face(d.owner_id) : ""}</td><td data-l="Last update" class="muted">${ago(touch)}</td></tr>`).join("")}</tbody></table></div>${rows.length > shown ? `<div class="more">${act("more", "", `Show more (${rows.length - shown} left)`)}</div>` : ""}` : S.companies.length ? blank("search", "No clients match", "Try another word, or change the filter above.") : blank("Clients", "No clients yet", "Bring your list from Excel, or add the first one by hand.", act("importer", "", "Import from Excel", "btn", "up") + newClient())}</div>`;
  },
  Projects() {
    const list = S.projects.filter(mine);
    return head("Projects", "Created automatically when a deal is won", whoFilter() + (S.companies.length ? act("project", "", "New project", "btn primary", "plus") : "")) + `<div class="panel flush">` + (list.length ? `<div class="tablewrap"><table class="data"><thead><tr><th>Project</th><th>Status</th><th>Deadline</th><th>Tasks</th><th class="num">Amount</th><th>Received</th><th>Owner</th></tr></thead><tbody>${list.map((p) => {
      const t = S.tasks.filter((x) => x.project_id === p.id), done = t.filter((x) => x.done).length, pct = p.amount ? Math.min(100, Math.round((p.received / p.amount) * 100)) : 0, over = ["Delivered", "Closed"].includes(p.status);
      return `<tr data-act="project" data-id="${p.id}"><td><div class="who"><div><button type="button" class="link" data-act="project" data-id="${p.id}">${esc(p.name)}</button><p>${esc(cname(p.company_id))}</p></div></div></td><td data-l="Status"><span class="pill s-${p.status.split(" ")[0]}"><i></i>${esc(p.status)}</span></td><td data-l="Deadline">${p.deadline ? due(p.deadline, over) : '<span class="muted">Not set</span>'}</td><td data-l="Tasks">${t.length ? `${done} of ${t.length}` : '<span class="muted">None</span>'}</td><td data-l="Amount" class="num">${rupee(p.amount)}</td><td data-l="Received"><div class="prog"><svg viewBox="0 0 100 6" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="6" fill="var(--track)"/><rect width="${pct}" height="6" fill="var(--c2)"/></svg><span>${pct}%</span></div></td><td data-l="Owner">${face(p.owner_id)}</td></tr>`;
    }).join("")}</tbody></table></div>` : blank("Projects", "No projects yet", "Move a deal to Won and its project appears here.")) + "</div>";
  },
  Tasks() {
    const t = today(), list = S.tasks.filter(mine).sort(byDate("due")), open = list.filter((x) => !x.done), done = list.filter((x) => x.done);
    const body = taskTab === "done" ? group("Done", done.map(taskRow)) : group("Overdue", open.filter((x) => x.due && x.due < t).map(taskRow), "late") + group("Today", open.filter((x) => x.due === t).map(taskRow)) + group("Upcoming", open.filter((x) => x.due > t).map(taskRow)) + group("No date", open.filter((x) => !x.due).map(taskRow));
    return head("Tasks", "Who does what, and by when", whoFilter() + act("task", "", "New task", "btn primary", "plus")) + `<div class="tools">${tabs("task", [["open", "Open", open.length], ["done", "Done", done.length]], taskTab)}</div>` + (body || `<div class="panel">${blank("Tasks", taskTab === "done" ? "Nothing finished yet" : "No open tasks", taskTab === "done" ? "Tasks you tick off will show here." : "Add a task and give it an owner and a date.")}</div>`);
  },
  Reports() {
    if (!S.deals.length) return head("Reports", "") + `<div class="panel">${blank("Reports", "Reports start with your first deal", "You will see conversion between stages, value won over time, where clients come from and how each member is doing.", previewBtn() + act("importer", "", "Import from Excel", "btn primary", "up"))}</div>`;
    const days = Number(period), ms = days * 864e5, now = Date.now(), within = (t, back = 0) => !days ? !back : now - new Date(t) < ms * (back + 1) && now - new Date(t) >= ms * back;
    const all = journeys().filter((j) => mine(j.d)), made = (b) => all.filter((j) => within(j.d.created_at, b)), ended = (b, s) => all.filter((j) => j.d.stage === s && within(j.end, b)), val = (l) => l.reduce((n, j) => n + j.d.value, 0);
    const cur = made(0), won = ended(0, "Won"), lost = ended(0, "Lost"), wonB = ended(1, "Won"), lostB = ended(1, "Lost"), rate = (w, l) => (w.length + l.length ? (w.length / (w.length + l.length)) * 100 : null), r = rate(won, lost), rb = days ? rate(wonB, lostB) : null;
    const spent = won.map((j) => (new Date(j.end) - new Date(j.d.created_at)) / 864e5), avg = spent.length ? Math.round(spent.reduce((a, b) => a + b, 0) / spent.length) : null, projects = S.projects.filter(mine), open = all.filter((j) => isOpen(j.d));
    // funnel: deals created in the period, by the furthest step they reached
    const steps = [...S.stages.slice(0, 6), "Won"], reached = steps.map((_, i) => cur.filter((j) => j.reach >= i).length);
    const cells = steps.map((s, i) => { const here = cur.filter((j) => j.d.stage === s), pct = i && reached[i - 1] ? Math.round((reached[i] / reached[i - 1]) * 100) : null; return `<button type="button" data-act="step" data-id="${s}"><span>${s}</span><b>${reached[i]}</b><small>${i ? (pct === null ? "No deals before" : `${pct}% of ${steps[i - 1]}`) : "Entered pipeline"}</small><small class="now">${s === "Won" ? compact(val(here)) : `${here.length} here now`}</small></button>`; }).join("");
    const nLost = cur.filter((j) => j.d.stage === "Lost"), flowBit = (name, n, note) => `<button type="button" data-act="step" data-id="${name}"><span>${name}</span><b>${n}</b><small>${note}</small></button>`;
    const P = Object.fromEntries(Object.entries(PROJECT_STEPS).map(([k, f]) => [k, projects.filter(f)])), amt = (l) => compact(l.reduce((n, p) => n + p.amount, 0));
    // trend buckets: days, weeks or months
    const unit = days === 30 ? 1 : days === 90 ? 7 : 0, n = unit ? Math.ceil(days / unit) : 12, buckets = [...Array(n)].map((_, i) => { if (unit) { const e = new Date(now - (n - 1 - i) * unit * 864e5), b = new Date(e - (unit - 1) * 864e5); return { l: b.toLocaleDateString("en-IN", { day: "numeric", month: "short" }), a: iso(b), z: iso(e) }; } const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - n + 1 + i); return { l: d.toLocaleDateString("en-IN", { month: "short" }), a: iso(d), z: iso(new Date(d.getFullYear(), d.getMonth() + 1, 0)) }; });
    const inB = (t, b) => { const x = iso(new Date(t)); return x >= b.a && x <= b.z; }, rows = buckets.map((b) => [b.l, val(all.filter((j) => inB(j.d.created_at, b))), val(all.filter((j) => j.d.stage === "Won" && inB(j.end, b)))]);
    const team = S.users.filter((u) => (u.active || all.some((j) => j.d.owner_id === u.id)) && (!who || u.id === Number(who))).map((u) => { const m = (l) => l.filter((j) => j.d.owner_id === u.id), w = m(won), o = m(open); return { u, o, w, r: rate(w, m(lost)), late: o.filter((j) => j.d.next_date < today()).length + S.tasks.filter((t) => !t.done && t.owner_id === u.id && t.due && t.due < today()).length }; }).sort((a, b) => val(b.w) - val(a.w));
    const why = Object.entries(lost.reduce((m, j) => { const k = j.d.lost_reason || "Not recorded"; m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 5), owed = projects.filter((p) => p.amount > p.received).sort((a, b) => b.amount - b.received - a.amount + a.received).slice(0, 6);
    return head("Reports", "", tabs("period", [["30", "30 days"], ["90", "90 days"], ["365", "12 months"], ["0", "All time"]], period) + whoFilter()) +
      `<div class="kpis five">${kpi("New deals", cur.length, delta(cur.length, made(1).length, days))}${kpi("Value won", compact(val(won)), delta(val(won), val(wonB), days))}${kpi("Win rate", r === null ? "–" : Math.round(r) + "%", r === null ? "No closed deals" : rb === null ? `${won.length} won, ${lost.length} lost` : `<i class="${r > rb ? "up" : r < rb ? "dn" : ""}">${r > rb ? "↑" : r < rb ? "↓" : ""} ${Math.abs(Math.round(r - rb))} pts</i> vs previous ${days} days`)}${kpi("Average time to win", avg === null ? "–" : many(avg, "day"), avg === null ? "No deals won" : `From ${many(won.length, "won deal")}`)}${kpi("Open pipeline", compact(val(open)), `${many(open.length, "deal")} today`)}</div>
      <div class="report">` +
      box("Pipeline flow", `Deals created ${days ? `in the last ${days === 365 ? "12 months" : days + " days"}` : "so far"}, and how far they got`, `<div class="scroll"><div class="flowgrid"><div class="cells">${cells}</div>${funnel(reached)}</div></div><div class="after"><div><h3>Dropped out</h3><div class="chain">${flowBit("Lost", nLost.length, nLost.length ? compact(val(nLost)) : "None")}</div></div><div><h3>Delivery of won work</h3><div class="chain">${flowBit("Building", P.Building.length, amt(P.Building))}${icon("go")}${flowBit("Delivered", P.Delivered.length, amt(P.Delivered))}${icon("go")}${flowBit("Closed", P.Closed.length, amt(P.Closed))}</div></div></div>`, "full flush") +
      box("Value created and won", unit === 1 ? "By day" : unit ? "By week" : "By month, last 12 months", trend(rows, ["New deals", "Won"], compact, innerWidth < 820 ? 350 : 760), "two") +
      box("Why deals are lost", "", why.length ? why.map(([k, v]) => `<div class="rank"><p><span>${esc(k)}</span><b>${v}</b></p>${line((v / why[0][1]) * 100, "var(--c-grey)")}</div>`).join("") : '<p class="none">No deals were lost in this period.</p>') +
      box("Team performance", "", `<div class="tablewrap"><table class="data plain"><thead><tr><th>Member</th><th class="num">Open deals</th><th class="num">Open value</th><th class="num">Won</th><th class="num">Value won</th><th class="num">Win rate</th><th class="num">Overdue</th></tr></thead><tbody>${team.map((x) => `<tr><td><div class="who">${face(x.u.id)}<span>${esc(x.u.name)}</span></div></td><td class="num">${x.o.length}</td><td class="num">${compact(val(x.o))}</td><td class="num">${x.w.length}</td><td class="num">${compact(val(x.w))}</td><td class="num">${x.r === null ? "–" : Math.round(x.r) + "%"}</td><td class="num ${x.late ? "bad" : ""}">${x.late}</td></tr>`).join("")}</tbody></table></div>`, "full flush") +
      box("Where clients come from", "New deals by source", donut(SOURCES, cur.map((j) => by("companies", j.d.company_id)?.source), "deals")) + box("What clients want", "New deals by solution", donut(SOLUTIONS, cur.map((j) => j.d.solution), "deals")) +
      box("Payments to collect", "Largest balances", owed.length ? owed.map((p) => `<div class="rank"><p><button type="button" class="link" data-act="project" data-id="${p.id}">${esc(cname(p.company_id))}</button><b>${compact(p.amount - p.received)}</b></p>${line((p.received / p.amount) * 100, "var(--c2)")}<small>${Math.round((p.received / p.amount) * 100)}% of ${compact(p.amount)} received</small></div>`).join("") : '<p class="none">Nothing is pending.</p>') + "</div>";
  },
  Team() {
    const admin = S.me.role === "admin";
    return head("Team", "Each member logs in with their own account", (admin ? `<a class="btn" href="/api/backup.db">${icon("down")}<span>Download backup</span></a>` : "") + act("password", "", "Change password", "btn", "key") + act("logout", "", "Log out", "btn", "out") + (admin ? act("member", "", "Add member", "btn primary", "plus") : "")) +
      `<ul class="list">${S.users.map((u) => `<li class="line">${face(u.id)}<div class="grow"><b>${esc(u.name)}</b><p>${esc(u.email)}</p></div><span class="muted wideonly">${many(S.deals.filter((d) => isOpen(d) && d.owner_id === u.id).length, "open deal")}, ${many(S.tasks.filter((t) => !t.done && t.owner_id === u.id).length, "task")}</span><span class="chip">${u.active ? (u.role === "admin" ? "Admin" : "Member") : "Removed"}</span>${admin && u.id !== S.me.id ? act("member", u.id, "Edit", "btn small") : ""}</li>`).join("")}</ul>`;
  },
};
const GROUPS = [["Sales", ["Today", "Pipeline", "Clients"]], ["Delivery", ["Projects", "Tasks"]], ["Company", ["Reports", "Team"]]];
function render() {
  if (!S) return;
  const v = view(), a = document.activeElement, keep = a?.dataset?.filter, pos = keep === "q" ? a.selectionStart : 0, left = $(".board")?.scrollLeft, t = today();
  const n = S.deals.filter((d) => isOpen(d) && d.owner_id === S.me.id && d.next_date <= t).length + S.tasks.filter((x) => !x.done && x.owner_id === S.me.id && x.due && x.due <= t).length;
  app.innerHTML = `<div class="shell"><nav aria-label="Main"><div class="brand"><img src="/icon.svg" alt=""><span>ForgeLayer</span></div>
    <button type="button" class="jump" data-act="search">${icon("search")}<span>Search</span><kbd>Ctrl K</kbd></button>
    <div class="nav">${GROUPS.map(([g, l]) => `<p>${g}</p>${l.map((x) => `<button type="button" data-view="${x}" ${x === v ? 'aria-current="page"' : ""}>${icon(x)}<span>${x}</span>${x === "Today" && n ? `<b class="count" aria-label="${n} due">${n}</b>` : ""}</button>`).join("")}`).join("")}</div>
    <div class="foot"><div class="me">${face(S.me.id)}<div><b>${esc(S.me.name)}</b><small>${S.me.role === "admin" ? "Admin" : "Member"}</small></div></div><button type="button" class="iconbtn" data-act="theme" aria-label="Switch light or dark mode" title="Light or dark mode">${icon("sun")}</button></div></nav>
    <main>${demo ? `<div class="demo"><span><b>Sample data.</b> Nothing is saved<i class="wideonly">, and these clients and numbers are made up</i>.</span>${act("exitPreview", "", "Exit preview", "btn small")}</div>` : ""}<div class="phonebar"><img src="/icon.svg" alt=""><b>ForgeLayer</b><button type="button" class="iconbtn" data-act="search" aria-label="Search">${icon("search")}</button><button type="button" class="iconbtn" data-act="theme" aria-label="Switch light or dark mode">${icon("sun")}</button></div>${screens[v]()}</main></div>`;
  document.title = `${v} · ForgeLayer CRM`;
  if (left && $(".board")) $(".board").scrollLeft = left;
  if (keep) { const e = $(`[data-filter="${keep}"]`); e?.focus(); if (keep === "q") e?.setSelectionRange(pos, pos); }
}

// ---------- panels and forms ----------
let onSubmit = null;
function show(title, body, submit, kind = "side") {
  onSubmit = submit?.run || null;
  const top = `<div class="dhead"><h2 id="dlg-title">${esc(title)}</h2><button type="button" class="iconbtn" data-act="close" aria-label="Close">${icon("x")}</button></div>`;
  dlg.className = kind;
  dlg.innerHTML = submit ? `<form>${top}<div class="dbody"><div class="grid">${body}</div></div><div class="dfoot"><p class="error" role="alert"></p><div class="actions">${submit.extra || ""}<button class="btn primary">${submit.label || "Save"}</button></div></div></form>` : `<div class="pane">${top}<div class="dbody">${body}</div></div>`;
  if (!dlg.open) dlg.showModal();
  $(".grid input, .grid textarea, .grid select", dlg)?.focus();
}
const saved = async (msg, after) => { await load(); if (after) after(); else dlg.close(); toast(msg); };
const nextFields = (d = {}) => field("Next action *", "next_action", d.next_action, 'required maxlength="200" placeholder="Example: send demo link"') + field("Date *", "next_date", d.next_date || plus(1), 'type="date" required');
const qualify = (d = {}) => select("Solution", "solution", withCurrent(SOLUTIONS, d.solution), d.solution, "Not decided") + field("Expected value (₹)", "value", d.value || "", 'type="number" min="0" step="1"') + field("Timeline", "timeline", d.timeline) + field("Decision maker", "decision_maker", d.decision_maker);
const companyFields = (c = {}) => field("Company name *", "name", c.name, 'required maxlength="120"', "wide") + field("Contact person", "contact", c.contact) + field("Contact role", "role", c.role) + field("Phone", "phone", c.phone, 'type="tel"') + field("Email", "email", c.email, 'type="email"') + field("City", "city", c.city) + field("Industry", "industry", c.industry) + select("How we met", "source", withCurrent(SOURCES, c.source), c.source, "Not set");
const del = (table, id) => (table === "tasks" || S.me.role === "admin" ? act("del", `${table}/${id}`, "Delete", "btn danger") : "");
const facts = (list) => `<dl>${list.map(([k, v]) => `<dt>${k}</dt><dd>${v ? esc(v) : '<span class="muted">Not set</span>'}</dd>`).join("")}</dl>`;
const contactBar = (c) => { const w = waLink(c.phone); return `<div class="row quick">${c.phone ? `<a class="btn small" href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}">${icon("phone")}<span>Call</span></a>` : ""}${w ? `<a class="btn small" target="_blank" rel="noopener" href="${w}">${icon("chat")}<span>WhatsApp</span></a>` : ""}${/^\S+@\S+$/.test(c.email) ? `<a class="btn small" href="mailto:${esc(c.email)}">${icon("mail")}<span>Email</span></a>` : ""}</div>`; };
const history = (list, withDeal) => `<h3>History</h3><ol class="log">${list.map((a) => `<li class="${a.type === "System" ? "sys" : ""}"><p class="muted"><b>${a.type === "System" ? "Update" : esc(a.type)}</b> · ${esc(uname(a.created_by))} · ${ago(a.created_at)}${withDeal ? ` · ${esc(by("deals", a.deal_id)?.title)}` : ""}</p><p>${esc(a.text)}</p></li>`).join("")}</ol>`;
const steps = (d) => `<ol class="steps">${S.stages.slice(0, 6).concat(d.stage === "Lost" ? "Lost" : "Won").map((s) => `<li class="${s === d.stage ? "now" : d.stage !== "Lost" && S.stages.indexOf(s) < S.stages.indexOf(d.stage) ? "past" : ""}"><button type="button" data-act="to" data-id="${d.id}:${s}" ${s === d.stage ? 'aria-current="step"' : ""} title="Move to ${s}">${s}</button></li>`).join("")}</ol>`;

const acts = {
  close: () => dlg.close(),
  preview() { demo = true; who = ""; tab = "all"; q = ""; S = sampleState(S.me, S); render(); scrollTo(0, 0); },
  async exitPreview() { demo = false; who = ""; await load(); },
  more() { shown += 100; render(); },
  theme() { const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = t; try { localStorage.setItem("theme", t); } catch { /* private mode */ } },
  search: () => openSearch(),
  to(key) { const [id, s] = key.split(":"); return move(id, s, () => acts.deal(id)); },
  step(name) {
    const f = PROJECT_STEPS[name], list = f ? S.projects.filter((p) => mine(p) && f(p)) : S.deals.filter((d) => mine(d) && d.stage === name);
    show(f ? `Projects: ${name}` : `Deals: ${name}`, list.length ? `<ul class="list bare">${list.map((x) => `<li class="line">${face(x.owner_id)}<div class="grow"><button type="button" class="link" data-act="${f ? "project" : "deal"}" data-id="${x.id}">${esc(f ? x.name : cname(x.company_id))}</button><p>${esc(f ? cname(x.company_id) : x.title)}</p></div><b>${rupee(f ? x.amount : x.value)}</b></li>`).join("")}</ul>` : '<p class="muted">Nothing is at this step.</p>');
  },
  async intake(companyId) {
    if (demo) { await acts.exitPreview(); companyId = null; }
    const c = companyId && by("companies", companyId);
    show(c ? `New deal for ${c.name}` : "New client", (c ? "" : "<h3>Company</h3>" + companyFields()) + `<h3>What they need</h3>` + field("Short title *", "title", "", 'required maxlength="160" placeholder="Example: Stock and billing software"', "wide") + area("Need", "need") + qualify() +
      `<h3>Follow-up</h3>` + select("Stage", "stage", S.stages.slice(0, 6), "Met") + select("Owner *", "owner_id", people(), S.me.id, null, "required") + nextFields() + area("Meeting notes", "note"), { label: c ? "Add deal" : "Add client", async run(f) {
      const { name, contact, phone, role, email, city, industry, source, note, ...deal } = f;
      if (!c) { const same = S.companies.find((x) => x.name.toLowerCase() === name.trim().toLowerCase()); if (same) throw new Error(`${same.name} is already in Clients. Open it there and click New deal.`); }
      const r = await api("intake", "POST", { company_id: c?.id, company: { name, contact, phone, role, email, city, industry, source }, deal, note });
      await saved(c ? "Deal added" : "Client added", () => acts.deal(r.id));
    } });
  },
  company(id) {
    const c = by("companies", id); if (!c) return;
    const deals = S.deals.filter((d) => d.company_id === c.id), ids = new Set(deals.map((d) => d.id)), log = S.activities.filter((a) => ids.has(a.deal_id)).slice(0, 40);
    show(c.name, `<p class="sub">${esc([c.industry, c.city].filter(Boolean).join(" · ") || "Client")}</p>${contactBar(c)}${facts([["Contact", [c.contact, c.role].filter(Boolean).join(", ")], ["Phone", c.phone], ["Email", c.email], ["How we met", c.source], ...(c.notes ? [["Notes", c.notes]] : [])])}
      <h3>Deals</h3>${deals.length ? `<ul class="list">${deals.map((d) => `<li class="line"><div class="grow"><button type="button" class="link" data-act="deal" data-id="${d.id}">${esc(d.title)}</button><p>${d.value ? rupee(d.value) : "Value not set"}</p></div>${stage(d.stage)}</li>`).join("")}</ul>` : '<p class="muted">No deals yet.</p>'}
      <div class="actions">${act("editCompany", c.id, "Edit", "btn", "edit")}${act("intake", c.id, "New deal", "btn primary", "plus")}</div>${log.length ? history(log, deals.length > 1) : ""}`);
  },
  editCompany(id) {
    const c = by("companies", id);
    show("Edit client", companyFields(c) + area("Notes", "notes", c.notes), { extra: del("companies", c.id), async run(f) { await api("companies/" + c.id, "PATCH", { ...f, rev: by("companies", c.id).rev }); await saved("Client saved", () => acts.company(c.id)); } });
  },
  deal(id) {
    const d = by("deals", id); if (!d) return;
    const c = by("companies", d.company_id), p = S.projects.find((x) => x.deal_id === d.id);
    show(d.title, `<p class="sub"><button type="button" class="link" data-act="company" data-id="${c.id}">${esc(c.name)}</button>${d.value ? ` · ${rupee(d.value)}` : ""} · ${esc(uname(d.owner_id))}</p>${contactBar(c)}${steps(d)}
      ${isOpen(d) ? `<div class="next"><div class="grow"><small>Next action</small><b>${esc(d.next_action)}</b></div>${due(d.next_date)}${act("log", d.id, "Log update", "btn primary")}</div>` : d.stage === "Won" ? `<div class="next won"><div class="grow"><small>Won</small><b>${p ? esc(p.name) : "Deal won"}</b></div>${p ? act("project", p.id, "Open project") : ""}</div>` : `<div class="next lost"><div class="grow"><small>Lost because</small><b>${esc(d.lost_reason)}</b></div></div>`}
      ${facts([["Contact", [c.contact, c.phone].filter(Boolean).join(", ")], ["Need", d.need], ["Solution", d.solution], ["Timeline", d.timeline], ["Decision maker", d.decision_maker]])}<div class="actions">${act("editDeal", d.id, "Edit deal", "btn", "edit")}</div>${history(S.activities.filter((a) => a.deal_id === d.id))}`);
  },
  editDeal(id) {
    const d = by("deals", id);
    show("Edit deal", field("Title *", "title", d.title, 'required maxlength="160"', "wide") + area("Need", "need", d.need) + qualify(d) + select("Owner *", "owner_id", people(d.owner_id), d.owner_id, null, "required") + (isOpen(d) ? "<h3>Follow-up</h3>" + nextFields(d) : ""), { extra: del("deals", d.id), async run(f) { f.owner_id = Number(f.owner_id); await api("deals/" + d.id, "PATCH", { ...f, rev: by("deals", d.id).rev }); await saved("Deal saved", () => acts.deal(d.id)); } });
  },
  log(id, to, after) {
    const d = by("deals", id), s = to || d.stage;
    show(to ? `Move to ${to}` : `Log update: ${cname(d.company_id)}`, (to ? "" : select("Type", "type", S.activityTypes, "Call")) + select("Stage", "stage", S.stages, s, null, "data-stagepick") +
      (to ? "" : area("What happened? *", "text", "", "required")) + `<div class="wide grid" data-open><h3>What happens next</h3>${nextFields({ next_date: to ? d.next_date : "", next_action: to ? d.next_action : "" })}</div><div class="wide" data-lost>${field("Why was it lost? *", "lost_reason", d.lost_reason, "required")}</div><p class="wide muted" data-won>A project will be created for this client.</p>`, { async run(f) {
      const { type, text, ...deal } = f, rev = by("deals", d.id).rev;
      if (to) await api("deals/" + d.id, "PATCH", { ...deal, rev }); else await api(`deals/${d.id}/log`, "POST", { type, text, deal, rev });
      await saved(f.stage === "Won" ? "Deal won. Project created." : "Update saved", after);
    } });
    stageFields(); $("textarea", dlg)?.focus();
  },
  project(id) {
    const p = id ? by("projects", id) : {}; if (!p) return;
    show(id ? p.name : "New project", field("Project name *", "name", p.name, 'required maxlength="160"', "wide") + select("Client *", "company_id", S.companies.map((c) => [c.id, c.name]).sort((a, b) => a[1].localeCompare(b[1])), p.company_id, null, "required") + select("Status", "status", S.projectStatus, p.status) + select("Owner", "owner_id", people(p.owner_id), id ? p.owner_id : S.me.id, "Unassigned") + field("Deadline", "deadline", p.deadline, 'type="date"') + field("Amount (₹)", "amount", p.amount || "", 'type="number" min="0" step="1"') + field("Received (₹)", "received", p.received || "", 'type="number" min="0" step="1"') + area("Scope", "scope", p.scope) + field("Link to files or code", "link", p.link, 'type="url" placeholder="https://"', "wide") +
      (id ? `<div class="wide"><h3>Tasks</h3><ul class="list">${S.tasks.filter((t) => t.project_id === p.id).map((t) => `<li class="line ${t.done ? "done" : ""}"><div class="grow"><button type="button" class="link" data-act="task" data-id="${t.id}">${esc(t.title)}</button></div>${due(t.due, t.done)}${face(t.owner_id)}</li>`).join("") || '<li class="line muted">No tasks yet</li>'}</ul><div class="row quick">${act("projectTask", p.id, "Add task", "btn small", "plus")}${/^https?:\/\//i.test(p.link) ? `<a class="btn small" href="${esc(p.link)}" target="_blank" rel="noopener">Open link</a>` : ""}</div></div>` : ""), { extra: id ? del("projects", p.id) : "", async run(f) {
      f.company_id = Number(f.company_id); f.owner_id = f.owner_id ? Number(f.owner_id) : null;
      if (id) await api("projects/" + id, "PATCH", { ...f, rev: by("projects", id).rev }); else await api("projects", "POST", f);
      await saved("Project saved");
    } });
  },
  projectTask: (id) => acts.task(null, id),
  task(id, projectId) {
    const t = id ? by("tasks", id) : { project_id: Number(projectId) || null }; if (!t) return;
    show(id ? "Edit task" : "New task", field("Task *", "title", t.title, 'required maxlength="200"', "wide") + select("Owner *", "owner_id", people(t.owner_id), t.owner_id || S.me.id, null, "required") + field("Due date", "due", t.due, 'type="date"') + select("Project", "project_id", S.projects.map((p) => [p.id, p.name]), t.project_id, "None"), { extra: id ? del("tasks", t.id) : "", async run(f) {
      f.owner_id = Number(f.owner_id); f.project_id = f.project_id ? Number(f.project_id) : null;
      if (id) await api("tasks/" + id, "PATCH", { ...f, rev: by("tasks", id).rev }); else await api("tasks", "POST", f);
      await saved("Task saved");
    } });
  },
  member(id) {
    const u = id ? by("users", id) : {};
    show(id ? `Edit ${u.name}` : "Add member", field("Name *", "name", u.name, "required") + (id ? "" : field("Email *", "email", "", 'type="email" required autocomplete="off"')) + select("Access", "role", [["member", "Member"], ["admin", "Admin"]], u.role || "member") + field(id ? "New password (leave empty to keep)" : "Temporary password *", "password", "", `type="password" minlength="8" autocomplete="new-password" ${id ? "" : "required"}`) + (id ? select("Can log in", "active", [[1, "Yes"], [0, "No, remove access"]], u.active) : ""), { async run(f) {
      if (id) await api("users/" + id, "PATCH", { ...f, active: Number(f.active) }); else await api("users", "POST", f);
      await saved(id ? "Member saved" : "Member added");
    } });
  },
  password: () => show("Change my password", field("Current password", "current", "", 'type="password" required autocomplete="current-password"', "wide") + field("New password (8 or more characters)", "password", "", 'type="password" minlength="8" required autocomplete="new-password"', "wide"), { async run(f) { await api("password", "POST", f); dlg.close(); toast("Password changed"); } }),
  async logout() { await api("logout", "POST", {}); S = null; boot(); },
  async del(key, _x, btn) {
    if (!btn.dataset.sure) { btn.dataset.sure = 1; btn.textContent = "Click again to delete"; return; }
    await api(key, "DELETE", {}); await saved("Deleted");
  },
  async importer() { if (demo) await acts.exitPreview(); importer(); },
  importBack: () => importStep(),
  importRun: () => importRun(),
};
function stageFields() {
  const s = $("[data-stagepick]", dlg)?.value; if (!s) return;
  const set = (sel, on) => { const e = $(sel, dlg); e.hidden = !on; e.querySelectorAll("input").forEach((i) => (i.disabled = !on)); };
  set("[data-open]", s !== "Won" && s !== "Lost"); set("[data-lost]", s === "Lost"); set("[data-won]", s === "Won");
}
async function move(id, to, after) {
  const d = by("deals", id); if (!d || d.stage === to) return;
  if (to === "Lost" || to === "Won" || !isOpen(d)) return acts.log(id, to, after);
  await api("deals/" + id, "PATCH", { stage: to, rev: d.rev }); await load(); after?.(); toast(`Moved to ${to}`);
}

// ---------- import from Excel ----------
let imp = null;
function importer() {
  imp = null;
  show("Import clients", `<ol class="wizard"><li class="now">Choose file</li><li>Match columns</li><li>Check and import</li></ol>
    <label class="dropzone" data-dropzone>${icon("up")}<b>Drop your Excel file here, or click to choose</b><span>.xlsx or .csv, up to 5,000 rows</span><input type="file" accept=".xlsx,.csv,.txt" data-file></label>
    <p class="error" role="alert"></p><div class="note"><div class="grow"><b>Not sure about the format?</b><p>Your own columns are fine. You will match them in the next step. Or start from our template.</p></div><a class="btn" href="/client-template.xlsx" download>${icon("down")}<span>Template</span></a></div>`, null, "wide-dlg");
}
async function openFile(file) {
  const err = $(".error", dlg); err.textContent = "";
  try {
    if (/\.xls$/i.test(file.name)) throw new Error("This is the old .xls format. In Excel, use File > Save As, choose .xlsx, and try again.");
    if (file.size > 15e6) throw new Error("This file is too large. The limit is 15 MB.");
    const sheets = (/\.(csv|txt)$/i.test(file.name) ? readCsv(await file.text()) : await readXlsx(await file.arrayBuffer())).filter((s) => s.rows.some((r) => r.some(Boolean)));
    if (!sheets.length) throw new Error("This file has no data in it.");
    imp = { file: file.name, sheets, i: 0, def: { stage: "New", owner_id: S.me.id, next_action: "Call to introduce ForgeLayer", next_date: plus(1) } };
    pickSheet(0); importStep();
  } catch (e) { err.textContent = e.message; }
}
function pickSheet(i) { const s = imp.sheets[i], g = guess(s.rows); Object.assign(imp, { i, at: g.at, map: g.map }); imp.def.deals = ["title", "need", "solution", "value", "stage", "next_action"].some((f) => f in g.map); }
const letter = (i) => (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : "") + String.fromCharCode(65 + (i % 26));
function importStep() {
  const s = imp.sheets[imp.i], heads = s.rows[imp.at] || [], width = Math.max(...s.rows.slice(0, 50).map((r) => r.length)), cols = [...Array(width)].map((_, i) => [i, heads[i] || `Column ${letter(i)}`]);
  const sample = (f) => (imp.map[f] == null ? "" : s.rows.slice(imp.at + 1).map((r) => r[imp.map[f]]).find(Boolean) || "");
  const fields = (list) => list.map(([f, l]) => `<label>${l}${f === "name" ? " *" : ""}<select data-map="${f}">${opts(cols, imp.map[f], "Not in my file")}</select><small>${sample(f) ? "Example: " + esc(sample(f)) : "&nbsp;"}</small></label>`).join("");
  show("Import clients", `<ol class="wizard"><li class="past">Choose file</li><li class="now">Match columns</li><li>Check and import</li></ol>
    <p class="muted">${esc(imp.file)}, ${many(Math.max(0, s.rows.length - imp.at - 1), "row")}. We matched the columns we recognised. Check them below.</p>
    <div class="grid three">${imp.sheets.length > 1 ? `<label>Sheet<select data-sheet>${opts(imp.sheets.map((x, i) => [i, x.name]), imp.i)}</select></label>` : ""}<label>Row with the headings<input type="number" min="1" max="${s.rows.length}" value="${imp.at + 1}" data-headrow></label></div>
    <h3>Client</h3><div class="grid three">${fields(FIELDS.slice(0, 9))}</div>
    <h3>Deal</h3><label class="check"><input type="checkbox" data-deals ${imp.def.deals ? "checked" : ""}> Also create a deal for each client, so it shows in Pipeline and Today</label>
    ${imp.def.deals ? `<div class="grid three">${fields(FIELDS.slice(9))}</div><h3>Use this when a row is empty</h3><div class="grid four">${select("Stage", "", S.stages.slice(0, 6), imp.def.stage, null, 'data-def="stage"')}${select("Owner", "", people(), imp.def.owner_id, null, 'data-def="owner_id"')}<label>Next action<input data-def="next_action" value="${esc(imp.def.next_action)}" maxlength="200"></label><label>Next action date<input type="date" data-def="next_date" value="${imp.def.next_date}"></label></div>` : ""}
    <p class="error" role="alert"></p><div class="actions">${act("importer", "", "Back")}${act("importCheck", "", "Check rows", "btn primary")}</div>`, null, "wide-dlg");
}
acts.importCheck = () => {
  const s = imp.sheets[imp.i];
  if (imp.map.name == null) throw new Error("Choose the column that has the company name");
  if (imp.def.deals && (!imp.def.next_action.trim() || !imp.def.next_date)) throw new Error("Enter a next action and a date to use for empty rows");
  imp.out = prepare({ ...s, at: imp.at, map: imp.map }, S, { ...imp.def, owner_id: Number(imp.def.owner_id) });
  if (!imp.out.length) throw new Error("There are no rows below the headings");
  const n = (k) => imp.out.filter((r) => r.status === k).length, ok = n("ok"), order = { error: 0, skip: 1, ok: 2 };
  const list = [...imp.out].sort((a, b) => order[a.status] - order[b.status] || a.line - b.line);
  show("Import clients", `<ol class="wizard"><li class="past">Choose file</li><li class="past">Match columns</li><li class="now">Check and import</li></ol>
    <div class="kpis three">${kpi("Ready to import", ok, "New clients")}${kpi("Already there", n("skip"), "Will be skipped")}${kpi("Need fixing", n("error"), "Will not be imported", n("error") ? "warn" : "")}</div>
    <div class="tablewrap preview"><table class="data plain"><thead><tr><th>Row</th><th>Company</th><th>Contact</th><th>Phone</th>${imp.def.deals ? "<th>Stage</th><th class=\"num\">Value</th>" : "<th>City</th>"}<th>Result</th></tr></thead><tbody>${list.slice(0, 100).map((r) => `<tr><td>${r.line}</td><td>${esc(r.company.name)}</td><td>${esc(r.company.contact)}</td><td>${esc(r.company.phone)}</td>${imp.def.deals ? `<td>${esc(r.deal?.stage || "")}</td><td class="num">${r.deal?.value ? rupee(r.deal.value) : ""}</td>` : `<td>${esc(r.company.city)}</td>`}<td><span class="res r-${r.status}">${r.status === "ok" ? "Ready" : esc(r.why)}</span></td></tr>`).join("")}</tbody></table></div>
    ${list.length > 100 ? `<p class="muted">Showing the first 100 of ${list.length} rows.</p>` : ""}<p class="error" role="alert"></p><p class="muted" data-progress></p><div class="actions">${act("importBack", "", "Back")}<button type="button" class="btn primary" data-act="importRun" ${ok ? "" : "disabled"}><span>Import ${many(ok, "client")}</span></button></div>`, null, "wide-dlg");
};
async function importRun() {
  if (busy) return;
  const rows = imp.out.filter((r) => r.status === "ok").map(({ line, company, deal }) => ({ line, company, deal }));
  let added = 0, skipped = 0; busy = true;
  dlg.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try {
    for (let i = 0; i < rows.length; i += 50) {
      $("[data-progress]", dlg).textContent = `Importing ${Math.min(i + 50, rows.length)} of ${rows.length}. Keep this page open.`;
      const r = await api("import", "POST", { rows: rows.slice(i, i + 50) }); added += r.added; skipped += r.skipped;
    }
    q = ""; tab = "all"; sort = { key: "recent", dir: -1 }; location.hash = "clients";
    await saved(`${many(added, "client")} imported${skipped ? `, ${skipped} already there` : ""}`);
  } catch (e) {
    if (!S) throw e;
    await load().catch(() => {});
    dlg.querySelectorAll("button").forEach((b) => (b.disabled = b.dataset.act === "importRun"));
    $("[data-progress]", dlg).textContent = "";
    throw new Error(`${e.message}. ${added ? `${many(added, "client")} were imported before this.` : "Nothing was imported."} Go back and check the rows again; clients already imported will be skipped.`);
  } finally { busy = false; }
}

// ---------- search (Ctrl K) ----------
let hits = [], at = 0;
function openSearch() {
  if (!S || dlg.open) return;
  cmd.innerHTML = `<div class="cmdin">${icon("search")}<input type="text" placeholder="Search clients, deals, projects, or type a command" aria-label="Search" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="hits"><kbd>Esc</kbd></div><ul id="hits" role="listbox"></ul>`;
  cmd.showModal(); find("");
}
function find(text) {
  const t = text.trim().toLowerCase(), has = (...v) => v.join(" ").toLowerCase().includes(t);
  const cmds = [["plus", "New client", "Create", () => acts.intake()], ["up", "Import clients from Excel", "Create", () => acts.importer()], ["plus", "New task", "Create", () => acts.task()], ...VIEWS.map((v) => [v, `Go to ${v}`, "Screen", () => { location.hash = v.toLowerCase(); }]), ["sun", "Switch light or dark mode", "Setting", acts.theme]].filter((c) => has(c[1]));
  hits = t ? [...S.companies.filter((c) => has(c.name, c.contact, c.phone, c.city)).slice(0, 6).map((c) => ["Clients", c.name, [c.contact, c.phone].filter(Boolean).join(" · ") || "Client", () => acts.company(c.id)]),
    ...S.deals.filter((d) => has(d.title, d.need)).slice(0, 5).map((d) => ["deal", d.title, cname(d.company_id), () => acts.deal(d.id)]), ...S.projects.filter((p) => has(p.name)).slice(0, 4).map((p) => ["Projects", p.name, cname(p.company_id), () => acts.project(p.id)]), ...S.tasks.filter((x) => !x.done && has(x.title)).slice(0, 4).map((x) => ["Tasks", x.title, uname(x.owner_id), () => acts.task(x.id)]), ...cmds] : cmds;
  at = 0; drawHits();
}
function drawHits() {
  $("#hits").innerHTML = hits.map(([ic, l, sub], i) => `<li role="option" data-hit="${i}" aria-selected="${i === at}">${icon(ic)}<span>${esc(l)}</span><small>${esc(sub)}</small></li>`).join("") || '<li class="muted">Nothing found</li>';
  $('#hits [aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
}
const choose = (i) => { const h = hits[i]; if (h) { cmd.close(); h[3](); } };
cmd.addEventListener("input", (e) => find(e.target.value));
cmd.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = (at + (e.key === "ArrowDown" ? 1 : -1) + hits.length) % (hits.length || 1); drawHits(); }
  if (e.key === "Enter") { e.preventDefault(); choose(at); }
});
cmd.addEventListener("click", (e) => { const h = e.target.closest("[data-hit]"); if (h) choose(Number(h.dataset.hit)); else if (e.target === cmd) cmd.close(); });

// ---------- events ----------
const guard = (p) => Promise.resolve(p).catch((e) => { const x = dlg.open && $(".error", dlg); if (x) x.textContent = e.message; else { render(); toast(e.message); } });
document.addEventListener("click", (e) => {
  const el = e.target, v = el.closest("[data-view]"), t = el.closest("[data-tab]"), s = el.closest("[data-sort]");
  if (v) { q = ""; shown = 50; if (view() === v.dataset.view) render(); location.hash = v.dataset.view.toLowerCase(); return; }
  if (t) { const [k, x] = t.dataset.tab.split(":"); if (k === "client") { tab = x; shown = 50; } else if (k === "period") period = x; else taskTab = x; return render(); }
  if (s) { const k = s.dataset.sort; sort = { key: k, dir: sort.key === k ? -sort.dir : k === "value" || k === "recent" ? -1 : 1 }; return render(); }
  if (el === dlg && dlg.className === "side" && !$("form", dlg)) return dlg.close(); // click outside a panel closes it; forms stay
  const b = el.closest("[data-act]");
  if (b && !(b.matches("tr") && (el.closest("a") || String(getSelection())))) guard((async () => acts[b.dataset.act](b.dataset.id, undefined, b))());
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target)), b = $("button:not([type=button])", e.target), err = $(".error", e.target);
  b.disabled = true; b.classList.add("busy"); err.textContent = "";
  try { if (e.target.dataset.auth) { await api(e.target.dataset.auth, "POST", f); await load(); } else await onSubmit(f); }
  catch (x) { err.textContent = x.message; }
  b.disabled = false; b.classList.remove("busy");
});
document.addEventListener("input", (e) => { const d = e.target.dataset; if (d.filter === "q") { q = e.target.value; shown = 50; render(); } else if (d.def) imp.def[d.def] = e.target.value; });
document.addEventListener("change", (e) => {
  const d = e.target.dataset, v = e.target.value;
  if (d.filter === "who") { who = v; render(); }
  else if ("stagepick" in d) stageFields();
  else if (d.move) guard(move(d.move, v));
  else if (d.done) guard((async () => { await api("tasks/" + d.done, "PATCH", { done: e.target.checked ? 1 : 0, rev: by("tasks", d.done).rev }); await load(); toast(e.target.checked ? "Task done" : "Task reopened"); })());
  else if ("file" in d) { if (e.target.files[0]) openFile(e.target.files[0]); }
  else if ("sheet" in d) { pickSheet(Number(v)); importStep(); }
  else if ("headrow" in d) { const s = imp.sheets[imp.i], at = Math.min(s.rows.length, Math.max(1, Number(v) || 1)) - 1; imp.at = at; imp.map = guess(s.rows.slice(at, at + 1)).map; importStep(); }
  else if ("deals" in d) { imp.def.deals = e.target.checked; importStep(); }
  else if (d.map) { if (v === "") delete imp.map[d.map]; else imp.map[d.map] = Number(v); const y = $(".dbody", dlg).scrollTop; importStep(); $(".dbody", dlg).scrollTop = y; $(`[data-map="${d.map}"]`, dlg).focus({ preventScroll: true }); }
});
dlg.addEventListener("close", render);
dlg.addEventListener("cancel", (e) => { if (busy) e.preventDefault(); });
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (cmd.open) cmd.close(); else openSearch(); }
  if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("g[data-act]")) { e.preventDefault(); guard((async () => acts[e.target.dataset.act](e.target.dataset.id))()); }
});
const showTip = (e) => { const m = e.target.closest?.("[data-tip]"); if (!m) { tipBox.hidden = true; return; } const r = m.getBoundingClientRect(), x = e.clientX || r.left + r.width / 2, y = e.clientY || r.top; tipBox.textContent = m.dataset.tip; tipBox.hidden = false; tipBox.style.left = Math.max(8, Math.min(x + 12, innerWidth - tipBox.offsetWidth - 8)) + "px"; tipBox.style.top = Math.max(8, y - tipBox.offsetHeight - 10) + "px"; };
document.addEventListener("pointermove", showTip); document.addEventListener("focusin", showTip);
document.addEventListener("scroll", () => { tipBox.hidden = true; }, true);
let dragging = null;
const unmark = (x) => document.querySelectorAll(".over").forEach((o) => o !== x && o.classList.remove("over"));
document.addEventListener("dragstart", (e) => { dragging = e.target.dataset?.deal || null; });
document.addEventListener("dragend", () => { dragging = null; unmark(); });
document.addEventListener("dragover", (e) => { const zone = e.target.closest?.("[data-dropzone]"), c = zone || (dragging && e.target.closest?.(".col")); if (!c) { unmark(); if (dlg.open) e.preventDefault(); return; } e.preventDefault(); unmark(c); c.classList.add("over"); });
document.addEventListener("drop", (e) => {
  const c = e.target.closest?.(".col");
  if (e.target.closest?.("[data-dropzone]")) { e.preventDefault(); unmark(); if (e.dataTransfer.files[0]) openFile(e.dataTransfer.files[0]); }
  else if (c && dragging) { e.preventDefault(); guard(move(dragging, c.dataset.stage)); }
  else if (dlg.open) e.preventDefault();
});
let narrow = innerWidth < 820;
addEventListener("resize", () => { if (narrow !== innerWidth < 820) { narrow = !narrow; if (!dlg.open && !cmd.open) render(); } });
addEventListener("hashchange", () => { render(); scrollTo(0, 0); });
setInterval(() => { if (S && !dlg.open && !cmd.open && !dragging && !document.hidden && document.activeElement?.tagName !== "SELECT") load().catch(() => {}); }, 20000);

async function boot() {
  const s = await api("session");
  if (s.user) return load();
  const setup = s.setup;
  document.title = "Log in · ForgeLayer CRM";
  app.innerHTML = `<div class="auth"><div class="login"><img src="/icon.svg" alt=""><h1>${setup ? "Set up your CRM" : "Welcome back"}</h1>${setup && !s.local && !s.code ? "<p>The CRM is not set up yet. Create the first account on the computer that runs it.</p>" :
    `<p>${setup ? "Create the first admin account" : "Log in to ForgeLayer CRM"}</p><form data-auth="${setup ? "setup" : "login"}">${setup && !s.local ? field("Setup code", "code", "", 'required autocomplete="off"') : ""}${setup ? field("Your name", "name", "", "required") : ""}${field("Email", "email", "", 'type="email" required autocomplete="username"')}${field(setup ? "Password (8 or more characters)" : "Password", "password", "", `type="password" required ${setup ? 'minlength="8" autocomplete="new-password"' : 'autocomplete="current-password"'}`)}<p class="error" role="alert"></p><button class="btn primary">${setup ? "Create account" : "Log in"}</button></form>`}</div></div>`;
}
boot().catch((e) => { app.innerHTML = `<div class="auth"><div class="login"><img src="/icon.svg" alt=""><h1>CRM not reachable</h1><p>${esc(e.message)}</p></div></div>`; });
