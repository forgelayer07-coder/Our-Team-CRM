// ForgeLayer Team CRM: frontend. Every value from the database goes through esc() before it reaches the page.
import { esc, pie, bars, stacked, columns, meters, flow, card } from "/charts.js";
const $ = (s, r = document) => r.querySelector(s);
const app = $("#app"), dlg = $("#dlg");
const rupee = (n) => "₹" + Number(n || 0).toLocaleString("en-IN");
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = () => iso(new Date());
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d); };
const nice = (s) => (s ? new Date(s.length === 10 ? s + "T00:00" : s).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "No date");
const VIEWS = ["Today", "Pipeline", "Clients", "Projects", "Tasks", "Reports", "Team"];
const ICONS = {
  Today: '<circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/>', Pipeline: '<rect x="4" y="4" width="4.5" height="16" rx="1"/><rect x="10" y="4" width="4.5" height="10" rx="1"/><rect x="16" y="4" width="4.5" height="13" rx="1"/>',
  Clients: '<path d="M4 20V6l8-3v17M12 9h8v11M3 20h18M8 8v0M8 12v0M8 16v0M16 13v0M16 17v0"/>', Projects: '<path d="M3 7h6l2 2h10v10H3z"/>', Tasks: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>',
  Reports: '<path d="M12 3a9 9 0 1 0 9 9h-9z"/><path d="M16 3.5A9 9 0 0 1 20.500 8H16z"/>', Team: '<circle cx="9" cy="8" r="3.500"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M16 5a3.500 3.500 0 0 1 0 6M18 14.500c2 1 3 3 3 5.500"/>',
};
const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
const SOLUTIONS = ["ERP", "CRM", "Website", "SaaS product", "Custom software", "Other"];
const SOURCES = ["Direct visit", "Referral", "Website", "WhatsApp", "Phone call", "Event", "Other"];
let S = null, q = "", who = "", showDone = false;
const view = () => VIEWS.find((v) => v.toLowerCase() === location.hash.slice(1)) || "Today";

async function api(route, method = "GET", body) {
  let r;
  try { r = await fetch("/api/" + route, { method, headers: body ? { "Content-Type": "application/json" } : {}, body: body && JSON.stringify(body) }); }
  catch { throw new Error("Cannot reach the CRM. Check that it is running and you are on the same Wi-Fi."); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    if (r.status === 401 && S) { S = null; dlg.close(); boot(); }
    if (r.status === 409) load().catch(() => {});
    throw new Error(d.error || "Something went wrong");
  }
  return d;
}
let timer;
function toast(t) { const e = $("#toast"); e.textContent = t; e.classList.add("on"); clearTimeout(timer); timer = setTimeout(() => e.classList.remove("on"), 3500); }
const load = async () => { S = await api("state"); render(); };

const PROJECT_STEPS = { Building: (p) => !["Delivered", "Closed"].includes(p.status), Delivered: (p) => p.status === "Delivered", Closed: (p) => p.status === "Closed" };
// ---------- lookups ----------
const by = (list, id) => S[list].find((x) => x.id === Number(id));
const uname = (id) => by("users", id)?.name || "Unassigned";
const cname = (id) => by("companies", id)?.name || "";
const face = (id) => { const n = by("users", id)?.name; return n ? `<span class="face f${id % 6}" title="${esc(n)}" aria-label="${esc(n)}">${esc(n.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase())}</span>` : ""; };
const steps = (d) => `<ol class="steps" aria-label="Stage: ${d.stage}">${S.stages.slice(0, 6).concat(d.stage === "Lost" ? "Lost" : "Won").map((s) => `<li class="${s === d.stage ? "now" : S.stages.indexOf(s) < S.stages.indexOf(d.stage) && d.stage !== "Lost" ? "past" : ""}">${s}</li>`).join("")}</ol>`;
const isOpen = (d) => d.stage !== "Won" && d.stage !== "Lost";
const mine = (x) => !who || x.owner_id === Number(who);
const match = (...v) => v.join(" ").toLowerCase().includes(q.toLowerCase());
const dueTag = (d) => `<span class="tag ${!d ? "" : d < today() ? "late" : d === today() ? "today" : ""}">${!d ? "No date" : d < today() ? "Overdue, " + nice(d) : d === today() ? "Today" : nice(d)}</span>`;
const act = (a, id, label, cls = "btn small") => `<button type="button" class="${cls}" data-act="${a}" data-id="${id ?? ""}">${esc(label)}</button>`;
const opts = (list, sel, blank) => (blank != null ? `<option value="">${esc(blank)}</option>` : "") + list.map((o) => {
  const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(sel ?? "") ? "selected" : ""}>${esc(l)}</option>`; }).join("");
const people = (sel) => S.users.filter((u) => u.active || u.id === sel).map((u) => [u.id, u.name + (u.active ? "" : " (removed)")]);
const field = (label, name, val = "", attr = "", wide = "") => `<label class="${wide}">${label}<input name="${name}" value="${esc(val)}" ${attr}></label>`;
const area = (label, name, val = "", attr = "") => `<label class="wide">${label}<textarea name="${name}" ${attr}>${esc(val)}</textarea></label>`;
const select = (label, name, list, sel, blank, attr = "") => `<label>${label}<select name="${name}" ${attr}>${opts(list, sel, blank)}</select></label>`;
const withCurrent = (list, v) => (v && !list.includes(v) ? [...list, v] : list);

// ---------- screens ----------
const head = (title, sub, buttons = "") => `<div class="head"><div><h1>${title}</h1><p>${sub}</p></div><div class="row">${buttons}</div></div>`;
const whoFilter = () => `<select class="filter" data-filter="who" aria-label="Show work for">${opts(S.users.filter((u) => u.active).map((u) => [u.id, u.name]), who, "Everyone")}</select>`;
const search = (hint) => `<input class="search" type="search" data-filter="q" value="${esc(q)}" placeholder="${hint}" aria-label="${hint}">`;
const newClient = () => act("intake", "", "New client", "btn primary");
const section = (title, items, empty) => `<section class="section"><h2>${title}</h2><div class="card">${items.length ? items.join("") : `<p class="empty">${empty}</p>`}</div></section>`;
const followUp = (d) => `<div class="item">${face(d.owner_id)}<div class="grow">${act("deal", d.id, cname(d.company_id), "link")}<p>${esc(d.next_action)}</p><p class="muted">${esc(d.stage)}, ${esc(uname(d.owner_id))}</p></div><div class="row">${dueTag(d.next_date)}${act("log", d.id, "Log update")}</div></div>`;
const taskRow = (t) => `<div class="item"><input type="checkbox" data-done="${t.id}" ${t.done ? "checked" : ""} aria-label="Mark done: ${esc(t.title)}"><div class="grow">${act("task", t.id, t.title, "link")}<p class="muted">${esc(uname(t.owner_id))}${t.project_id && by("projects", t.project_id) ? ", " + esc(by("projects", t.project_id).name) : ""}</p></div>${t.done ? '<span class="tag Won">Done</span>' : dueTag(t.due)}</div>`;
const byDate = (k) => (a, b) => (a[k] || "9999").localeCompare(b[k] || "9999");

const screens = {
  Today() {
    const open = S.deals.filter(isOpen), deals = open.filter(mine).sort(byDate("next_date")), t = today();
    const tasks = S.tasks.filter((x) => !x.done && mine(x)).sort(byDate("due"));
    const due = S.projects.reduce((n, p) => n + Math.max(0, p.amount - p.received), 0);
    const hour = new Date().getHours();
    return head(`Good ${hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}, ${esc(S.me.name.split(" ")[0])}`, new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" }), whoFilter() + newClient()) +
      `<div class="stats"><div><b>${open.length}</b><span>Open deals</span></div><div><b>${rupee(open.reduce((n, d) => n + d.value, 0))}</b><span>Open deal value</span></div><div><b>${S.projects.filter((p) => !["Delivered", "Closed"].includes(p.status)).length}</b><span>Active projects</span></div><div><b>${rupee(due)}</b><span>Balance to collect</span></div></div>` +
      section("Follow-ups due", deals.filter((d) => d.next_date <= t).map(followUp), S.deals.length ? "No follow-ups are due today." : "No clients yet. Click New client to add the first company you met.") +
      section("Tasks due", tasks.filter((x) => x.due && x.due <= t).map(taskRow), "No tasks are due today.") +
      section("Coming up in the next 7 days", [...deals.filter((d) => d.next_date > t && d.next_date <= plus(7)).map(followUp), ...tasks.filter((x) => x.due > t && x.due <= plus(7)).map(taskRow)], "Nothing is planned for the next 7 days.");
  },
  Pipeline() {
    return head("Pipeline", "Drag a deal, or change its stage on the card", whoFilter() + newClient()) + `<div class="board">` + S.stages.map((s) => {
      const list = S.deals.filter((d) => d.stage === s && mine(d));
      return `<section class="col" data-stage="${s}"><header><span>${s} (${list.length})</span><span class="muted">${rupee(list.reduce((n, d) => n + d.value, 0))}</span></header>${list.map((d) => `<article class="deal" draggable="true" data-deal="${d.id}">${act("deal", d.id, cname(d.company_id), "link")}<p>${esc(d.title)}</p><p class="muted">${d.value ? rupee(d.value) : "Value not set"}</p><div class="row between">${isOpen(d) ? dueTag(d.next_date) : "<span></span>"}${face(d.owner_id)}</div><select data-move="${d.id}" aria-label="Stage for ${esc(d.title)}">${opts(S.stages, d.stage)}</select></article>`).join("")}</section>`;
    }).join("") + "</div>";
  },
  Clients() {
    const rows = S.companies.filter((c) => match(c.name, c.contact, c.phone, c.city, c.industry)).map((c) => {
      const deals = S.deals.filter((d) => d.company_id === c.id);
      return `<tr><td>${act("company", c.id, c.name, "link")}<div class="muted">${esc([c.industry, c.city].filter(Boolean).join(", "))}</div></td><td data-l="Contact">${esc(c.contact)}<div class="muted">${esc(c.role)}</div></td><td data-l="Phone">${c.phone ? `<a href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}">${esc(c.phone)}</a>` : ""}</td><td data-l="Deals">${deals.map((d) => `<div>${act("deal", d.id, d.title, "link")} <span class="tag ${d.stage}">${d.stage}</span></div>`).join("") || '<span class="muted">No deals</span>'}</td></tr>`;
    });
    return head("Clients", `${S.companies.length} companies`, search("Search clients") + `<a class="btn" href="/api/export.csv">Export</a>` + newClient()) +
      `<div class="card tablewrap">${rows.length ? `<table><thead><tr><th>Company</th><th>Contact</th><th>Phone</th><th>Deals</th></tr></thead><tbody>${rows.join("")}</tbody></table>` : `<p class="empty item">&nbsp; ${q ? "No clients match your search." : "No clients yet. Click New client to add one."}</p>`}</div>`;
  },
  Projects() {
    const rows = S.projects.filter(mine).map((p) => {
      const t = S.tasks.filter((x) => x.project_id === p.id);
      return `<tr><td>${act("project", p.id, p.name, "link")}<div class="muted">${esc(cname(p.company_id))}</div></td><td data-l="Status"><span class="tag">${esc(p.status)}</span></td><td data-l="Owner">${esc(uname(p.owner_id))}</td><td data-l="Deadline">${p.deadline ? (["Delivered", "Closed"].includes(p.status) ? nice(p.deadline) : dueTag(p.deadline)) : '<span class="muted">Not set</span>'}</td><td data-l="Tasks done">${t.filter((x) => x.done).length} of ${t.length}</td><td class="num" data-l="Amount">${rupee(p.amount)}</td><td class="num" data-l="Balance">${rupee(p.amount - p.received)}</td></tr>`;
    });
    return head("Projects", "A project is created automatically when a deal is won", whoFilter() + (S.companies.length ? act("project", "", "New project", "btn primary") : "")) +
      `<div class="card tablewrap">${rows.length ? `<table><thead><tr><th>Project</th><th>Status</th><th>Owner</th><th>Deadline</th><th>Tasks done</th><th class="num">Amount</th><th class="num">Balance</th></tr></thead><tbody>${rows.join("")}</tbody></table>` : '<p class="empty item">&nbsp; No projects yet.</p>'}</div>`;
  },
  Tasks() {
    const list = S.tasks.filter((t) => mine(t) && (showDone || !t.done)).sort((a, b) => a.done - b.done || byDate("due")(a, b));
    return head("Tasks", "Who does what, and by when", `<label class="row"><input type="checkbox" data-filter="done" ${showDone ? "checked" : ""}> Show done</label>` + whoFilter() + act("task", "", "New task", "btn primary")) + section("", list.map(taskRow), "No open tasks.");
  },
  Reports() {
    const deals = S.deals.filter(mine), projects = S.projects.filter(mine), open = deals.filter(isOpen), n = {};
    for (const s of S.stages) n[s] = deals.filter((d) => d.stage === s).length;
    for (const [s, f] of Object.entries(PROJECT_STEPS)) n[s] = projects.filter(f).length;
    const done = n.Won + n.Lost, months = [...Array(6)].map((_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i); return d; });
    const unpaid = projects.filter((p) => p.amount > p.received).sort((a, b) => b.amount - b.received - a.amount + a.received).slice(0, 6);
    return head("Reports", "Live numbers from your team's work", whoFilter()) +
      `<div class="stats"><div><b>${deals.length}</b><span>Total deals</span></div><div><b>${done ? Math.round((n.Won / done) * 100) + "%" : "None yet"}</b><span>Win rate (won of won and lost)</span></div><div><b>${rupee(open.reduce((t, d) => t + d.value, 0))}</b><span>Open deal value</span></div><div><b>${rupee(projects.reduce((t, p) => t + p.received, 0))}</b><span>Received from projects</span></div></div><div class="charts">` +
      card("Work flowchart", "From first contact to finished project, with how many are at each step now", flow(n), "full") +
      card("Where clients come from", "Deals by how we met the client", pie(SOURCES, deals.map((d) => by("companies", d.company_id)?.source), "deals", "Add a client to see this chart.")) +
      card("What clients want", "Deals by solution", pie(SOLUTIONS, deals.map((d) => d.solution), "deals", "Add a client to see this chart.")) +
      card("Open deal value by stage", "Expected rupees at each stage", bars(S.stages.slice(0, 6).map((s) => { const v = open.filter((d) => d.stage === s).reduce((t, d) => t + d.value, 0); return [s, v, `${s}: ${rupee(v)} from ${n[s]} deals`]; }), rupee, ["Stage", "Value"])) +
      card("New deals per month", "Last 6 months", columns(months.map((m) => [m.toLocaleDateString("en-IN", { month: "short" }), deals.filter((d) => iso(new Date(d.created_at)).slice(0, 7) === iso(m).slice(0, 7)).length]), "new deals")) +
      card("Team workload", "Open deals and open tasks for each member", stacked(S.users.filter((u) => !who || u.id === Number(who)).map((u) => [u.name, S.deals.filter((d) => isOpen(d) && d.owner_id === u.id).length, S.tasks.filter((t) => !t.done && t.owner_id === u.id).length]), ["Deals", "Tasks"], "No open work yet.")) +
      card("Project payments", "Projects with the most left to collect", meters(unpaid.map((p) => [p.id, p.name, p.received, p.amount]), rupee, "No payments are pending.")) + "</div>";
  },
  Team() {
    const admin = S.me.role === "admin";
    return head("Team", "Each member logs in with their own account", act("password", "", "Change my password", "btn") + act("logout", "", "Log out", "btn") + (admin ? '<a class="btn" href="/api/backup.db">Download backup</a>' + act("member", "", "Add member", "btn primary") : "")) +
      section("", S.users.map((u) => `<div class="item">${face(u.id)}<div class="grow"><b>${esc(u.name)}</b><p class="muted">${esc(u.email)}</p></div><div class="row"><span class="tag">${u.active ? (u.role === "admin" ? "Admin" : "Member") : "Removed"}</span>${admin && u.id !== S.me.id ? act("member", u.id, "Edit") : ""}</div></div>`), "");
  },
};
function render() {
  if (!S) return;
  const v = view(), a = document.activeElement, keep = a?.dataset?.filter, pos = keep === "q" ? a.selectionStart : 0, left = $(".board")?.scrollLeft;
  const due = S.deals.filter((d) => isOpen(d) && d.owner_id === S.me.id && d.next_date <= today()).length + S.tasks.filter((t) => !t.done && t.owner_id === S.me.id && t.due && t.due <= today()).length;
  app.innerHTML = `<div class="shell"><nav aria-label="Main"><div class="logo"><img src="/icon.svg" alt="">ForgeLayer</div>${VIEWS.map((x) => `<button data-view="${x}" ${x === v ? 'aria-current="page"' : ""}>${icon(x)}<span>${x}</span>${x === "Today" && due ? `<span class="count">${due}</span>` : ""}</button>`).join("")}<div class="me">${face(S.me.id)} ${esc(S.me.name)}</div></nav><main>${screens[v]()}</main></div>`;
  if (left && $(".board")) $(".board").scrollLeft = left;
  if (keep) { const e = $(`[data-filter="${keep}"]`); e?.focus(); if (keep === "q") e?.setSelectionRange(pos, pos); }
}

// ---------- dialogs ----------
let onSubmit = null;
function show(title, body, submit) {
  onSubmit = submit?.run || null;
  const top = `<div class="dhead"><h2 id="dlg-title">${esc(title)}</h2>${act("close", "", "Close")}</div>`;
  dlg.innerHTML = submit ? `<form>${top}<div class="grid">${body}</div><p class="error" role="alert"></p><div class="actions">${submit.extra || ""}<button class="btn primary">${submit.label || "Save"}</button></div></form>` : `<div class="pane">${top}${body}</div>`;
  if (!dlg.open) dlg.showModal();
  $(".grid input, .grid textarea, .grid select", dlg)?.focus();
  dlg.scrollTop = 0;
}
const saved = async (msg, after) => { await load(); if (after) after(); else dlg.close(); toast(msg); };
const nextFields = (d = {}) => field("Next action *", "next_action", d.next_action, 'required maxlength="200" placeholder="Example: send demo link"') + field("Next action date *", "next_date", d.next_date || plus(1), 'type="date" required');
const qualify = (d = {}) => select("Solution", "solution", withCurrent(SOLUTIONS, d.solution), d.solution, "Not decided") + field("Expected value (₹)", "value", d.value || "", 'type="number" min="0" step="1"') + field("Timeline", "timeline", d.timeline) + field("Decision maker", "decision_maker", d.decision_maker);
const companyFields = (c = {}) => field("Company name *", "name", c.name, 'required maxlength="120"') + field("Contact person", "contact", c.contact) + field("Phone", "phone", c.phone, 'type="tel"') + field("Contact role", "role", c.role) + field("Email", "email", c.email, 'type="email"') + field("City", "city", c.city) + field("Industry", "industry", c.industry) + select("How we met", "source", withCurrent(SOURCES, c.source), c.source, "Not set");

const acts = {
  close: () => dlg.close(),
  step(name) {
    const f = PROJECT_STEPS[name], list = f ? S.projects.filter((p) => mine(p) && f(p)) : S.deals.filter((d) => mine(d) && d.stage === name);
    show(f ? `Projects: ${name}` : `Deals: ${name}`, list.map((x) => `<div class="item">${face(x.owner_id)}<div class="grow">${act(f ? "project" : "deal", x.id, f ? x.name : cname(x.company_id), "link")}<p class="muted">${esc(f ? cname(x.company_id) : x.title)}</p></div><b>${rupee(f ? x.amount : x.value)}</b></div>`).join("") || '<p class="empty">Nothing is at this step.</p>');
  },
  intake(companyId) {
    const c = companyId && by("companies", companyId);
    show(c ? `New deal for ${c.name}` : "New client", (c ? "" : "<h3>Company</h3>" + companyFields()) + `<h3>What they need</h3>` + field("Short title *", "title", "", 'required maxlength="160" placeholder="Example: Stock and billing software"', "wide") + area("Need", "need") + qualify() +
      `<h3>Follow-up</h3>` + select("Stage", "stage", S.stages.slice(0, 6), "Met") + select("Owner *", "owner_id", people(), S.me.id, null, "required") + nextFields() + area("Meeting notes", "note"), { label: "Save client", async run(f) {
      const { name, contact, phone, role, email, city, industry, source, note, ...deal } = f;
      if (!c) {
        const same = S.companies.find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
        if (same) throw new Error(`${same.name} is already in Clients. Open it there and click New deal.`);
      }
      await api("intake", "POST", { company_id: c?.id, company: { name, contact, phone, role, email, city, industry, source }, deal, note });
      await saved(c ? "Deal added" : "Client added");
    } });
  },
  company(id) {
    const c = by("companies", id); if (!c) return;
    const wa = c.phone.replace(/\D/g, "").replace(/^0/, "");
    show(c.name, `<dl><dt>Contact</dt><dd>${esc([c.contact, c.role].filter(Boolean).join(", ") || "Not set")}</dd><dt>Phone</dt><dd>${esc(c.phone || "Not set")}</dd><dt>Email</dt><dd>${esc(c.email || "Not set")}</dd><dt>City</dt><dd>${esc(c.city || "Not set")}</dd><dt>Industry</dt><dd>${esc(c.industry || "Not set")}</dd><dt>How we met</dt><dd>${esc(c.source || "Not set")}</dd>${c.notes ? `<dt>Notes</dt><dd>${esc(c.notes)}</dd>` : ""}</dl>
      <div class="next"><h3>Deals</h3>${S.deals.filter((d) => d.company_id === c.id).map((d) => `<p>${act("deal", d.id, d.title, "link")} <span class="tag ${d.stage}">${d.stage}</span></p>`).join("") || '<p class="muted">No deals yet</p>'}</div>
      <div class="actions">${wa.length >= 10 ? `<a class="btn" target="_blank" rel="noopener" href="https://wa.me/${wa.length === 10 ? "91" + wa : wa}">WhatsApp</a>` : ""}${act("editCompany", c.id, "Edit", "btn")}${act("intake", c.id, "New deal", "btn primary")}</div>`);
  },
  editCompany(id) {
    const c = by("companies", id);
    show("Edit company", companyFields(c) + area("Notes", "notes", c.notes), { extra: del("companies", c.id), async run(f) { await api("companies/" + c.id, "PATCH", { ...f, rev: by("companies", c.id).rev }); await saved("Company saved", () => acts.company(c.id)); } });
  },
  deal(id) {
    const d = by("deals", id); if (!d) return;
    const c = by("companies", d.company_id), p = S.projects.find((x) => x.deal_id === d.id);
    show(d.title, `<p class="row">${act("company", c.id, c.name, "link")}</p>${steps(d)}
      ${isOpen(d) ? `<div class="next"><h3>Next: ${esc(d.next_action)}</h3><p class="row">${dueTag(d.next_date)} ${esc(uname(d.owner_id))}</p></div>` : `<div class="next">${d.stage === "Won" ? (p ? `Project: ${act("project", p.id, p.name, "link")}` : "Won") : "Lost: " + esc(d.lost_reason)}</div>`}
      <dl><dt>Contact</dt><dd>${esc([c.contact, c.phone].filter(Boolean).join(", ") || "Not set")}</dd><dt>Need</dt><dd>${esc(d.need || "Not set")}</dd><dt>Solution</dt><dd>${esc(d.solution || "Not decided")}</dd><dt>Value</dt><dd>${d.value ? rupee(d.value) : "Not set"}</dd><dt>Timeline</dt><dd>${esc(d.timeline || "Not asked")}</dd><dt>Decision maker</dt><dd>${esc(d.decision_maker || "Not asked")}</dd><dt>Owner</dt><dd>${esc(uname(d.owner_id))}</dd></dl>
      <div class="actions">${act("editDeal", d.id, "Edit", "btn")}${act("log", d.id, "Log update", "btn primary")}</div>
      <h3>History</h3><br>${S.activities.filter((a) => a.deal_id === d.id).map((a) => `<div class="log"><p class="muted">${a.type === "System" ? "Update" : esc(a.type)}, ${esc(uname(a.created_by))}, ${nice(a.created_at)}</p><p>${esc(a.text)}</p></div>`).join("")}`);
  },
  editDeal(id) {
    const d = by("deals", id);
    show("Edit deal", field("Title *", "title", d.title, 'required maxlength="160"', "wide") + area("Need", "need", d.need) + qualify(d) + select("Owner *", "owner_id", people(d.owner_id), d.owner_id, null, "required") + (isOpen(d) ? nextFields(d) : ""), { extra: del("deals", d.id), async run(f) { f.owner_id = Number(f.owner_id); await api("deals/" + d.id, "PATCH", { ...f, rev: by("deals", d.id).rev }); await saved("Deal saved", () => acts.deal(d.id)); } });
  },
  log(id, stage) {
    const d = by("deals", id), to = stage || d.stage;
    show(stage ? `Move to ${stage}` : `Log update: ${cname(d.company_id)}`, (stage ? "" : select("Type", "type", S.activityTypes, "Meeting")) + select("Stage", "stage", S.stages, to, null, "data-stagepick") +
      (stage ? "" : area("What happened? *", "text", "", "required")) + `<div class="wide grid" data-open>${nextFields({ next_date: stage ? d.next_date : "", next_action: stage ? d.next_action : "" })}</div><div class="wide" data-lost>${field("Why was it lost? *", "lost_reason", d.lost_reason, "required")}</div><p class="wide muted" data-won>A project will be created for this client.</p>`, { async run(f) {
      const { type, text, ...deal } = f, rev = by("deals", d.id).rev;
      if (stage) await api("deals/" + d.id, "PATCH", { ...deal, rev }); else await api(`deals/${d.id}/log`, "POST", { type, text, deal, rev });
      await saved(f.stage === "Won" ? "Deal won. Project created." : "Update saved");
    } });
    stageFields();
  },
  project(id) {
    const p = id ? by("projects", id) : {}; if (!p) return;
    show(id ? p.name : "New project", field("Project name *", "name", p.name, 'required maxlength="160"', "wide") + select("Client *", "company_id", S.companies.map((c) => [c.id, c.name]), p.company_id, null, "required") + select("Status", "status", S.projectStatus, p.status) + select("Owner", "owner_id", people(p.owner_id), id ? p.owner_id : S.me.id, "Unassigned") + field("Deadline", "deadline", p.deadline, 'type="date"') + field("Amount (₹)", "amount", p.amount || "", 'type="number" min="0" step="1"') + field("Received (₹)", "received", p.received || "", 'type="number" min="0" step="1"') + area("Scope", "scope", p.scope) + field("Link to files or code", "link", p.link, 'type="url" placeholder="https://"', "wide") +
      (id ? `<div class="wide next"><h3>Tasks</h3>${S.tasks.filter((t) => t.project_id === p.id).map((t) => `<p>${t.done ? "✓ " : ""}${act("task", t.id, t.title, "link")} <span class="muted">${esc(uname(t.owner_id))}${t.due ? ", " + nice(t.due) : ""}</span></p>`).join("") || '<p class="muted">No tasks yet</p>'}<br>${act("projectTask", p.id, "Add task")}${/^https?:\/\//i.test(p.link) ? ` <a class="btn small" href="${esc(p.link)}" target="_blank" rel="noopener">Open link</a>` : ""}</div>` : ""), { extra: id ? del("projects", p.id) : "", async run(f) {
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
  password: () => show("Change my password", field("Current password", "current", "", 'type="password" required autocomplete="current-password"') + field("New password (8 or more characters)", "password", "", 'type="password" minlength="8" required autocomplete="new-password"'), { async run(f) { await api("password", "POST", f); dlg.close(); toast("Password changed"); } }),
  async logout() { await api("logout", "POST", {}); S = null; boot(); },
  async del(key, _x, btn) {
    if (!btn.dataset.sure) { btn.dataset.sure = 1; btn.textContent = "Click again to delete"; return; }
    await api(key, "DELETE", {}); await saved("Deleted");
  },
};
const del = (table, id) => (table === "tasks" || S.me.role === "admin" ? act("del", `${table}/${id}`, "Delete", "btn danger") : "");
function stageFields() {
  const s = $("[data-stagepick]", dlg)?.value; if (!s) return;
  const set = (sel, on) => { const e = $(sel, dlg); e.hidden = !on; e.style.display = on ? "" : "none"; e.querySelectorAll("input").forEach((i) => (i.disabled = !on)); };
  set("[data-open]", s !== "Won" && s !== "Lost"); set("[data-lost]", s === "Lost"); set("[data-won]", s === "Won");
}
async function move(id, stage) {
  const d = by("deals", id); if (!d || d.stage === stage) return;
  if (stage === "Lost" || stage === "Won" || !isOpen(d)) return acts.log(id, stage);
  await api("deals/" + id, "PATCH", { stage, rev: d.rev }); await load(); toast(`Moved to ${stage}`);
}
const guard = (p) => Promise.resolve(p).catch((e) => { const x = dlg.open && $(".error", dlg); if (x) x.textContent = e.message; else { render(); toast(e.message); } });

// ---------- events ----------
document.addEventListener("click", (e) => {
  const v = e.target.closest("[data-view]"); if (v) { q = ""; location.hash = v.dataset.view.toLowerCase(); return; }
  const b = e.target.closest("[data-act]"); if (b) guard((async () => acts[b.dataset.act](b.dataset.id, undefined, b))());
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target)), b = $("button:not([type=button])", e.target), err = $(".error", e.target);
  b.disabled = true; err.textContent = "";
  try { if (e.target.dataset.auth) { await api(e.target.dataset.auth, "POST", f); await load(); } else await onSubmit(f); }
  catch (x) { err.textContent = x.message; }
  b.disabled = false;
});
document.addEventListener("input", (e) => { if (e.target.dataset.filter === "q") { q = e.target.value; render(); } });
document.addEventListener("change", (e) => {
  const d = e.target.dataset;
  if (d.filter === "who") { who = e.target.value; render(); }
  else if (d.filter === "done") { showDone = e.target.checked; render(); }
  else if ("stagepick" in d) stageFields();
  else if (d.move) guard(move(d.move, e.target.value));
  else if (d.done) guard((async () => { await api("tasks/" + d.done, "PATCH", { done: e.target.checked ? 1 : 0, rev: by("tasks", d.done).rev }); await load(); toast(e.target.checked ? "Task done" : "Task reopened"); })());
});
dlg.addEventListener("close", render);
// chart tooltips and keyboard use of the flowchart
const tipBox = $("#tip");
const showTip = (e) => { const m = e.target.closest?.("[data-tip]"); if (!m) { tipBox.hidden = true; return; } const r = m.getBoundingClientRect(), x = e.clientX || r.left + r.width / 2, y = e.clientY || r.top; tipBox.textContent = m.dataset.tip; tipBox.hidden = false; tipBox.style.left = Math.max(8, Math.min(x + 12, innerWidth - tipBox.offsetWidth - 8)) + "px"; tipBox.style.top = Math.max(8, y - tipBox.offsetHeight - 10) + "px"; };
document.addEventListener("pointermove", showTip); document.addEventListener("focusin", showTip);
document.addEventListener("scroll", () => { tipBox.hidden = true; }, true);
document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches?.("g[data-act]")) { e.preventDefault(); guard((async () => acts[e.target.dataset.act](e.target.dataset.id))()); } });
let dragging = null;
document.addEventListener("dragstart", (e) => { dragging = e.target.dataset?.deal || null; });
document.addEventListener("dragend", () => { dragging = null; document.querySelectorAll(".over").forEach((x) => x.classList.remove("over")); });
document.addEventListener("dragover", (e) => { const c = e.target.closest?.(".col"); if (!c || !dragging) return; e.preventDefault(); document.querySelectorAll(".over").forEach((x) => x !== c && x.classList.remove("over")); c.classList.add("over"); });
document.addEventListener("drop", (e) => { const c = e.target.closest?.(".col"); if (c && dragging) { e.preventDefault(); guard(move(dragging, c.dataset.stage)); } });
addEventListener("hashchange", () => { render(); scrollTo(0, 0); });
setInterval(() => { if (S && !dlg.open && !dragging && !document.hidden && document.activeElement?.tagName !== "SELECT") load().catch(() => {}); }, 20000);

async function boot() {
  const s = await api("session");
  if (s.user) return load();
  const setup = s.setup;
  app.innerHTML = `<div class="login card section"><img src="/icon.svg" alt=""><h1>ForgeLayer Team CRM</h1>${setup && !s.local && !s.code ? "<p>The CRM is not set up yet. Create the first account on the computer that runs it.</p>" :
    `<p class="muted">${setup ? "Create the first admin account" : "Log in to continue"}</p><form data-auth="${setup ? "setup" : "login"}">${setup && !s.local ? field("Setup code", "code", "", 'required autocomplete="off"') : ""}${setup ? field("Your name", "name", "", "required") : ""}${field("Email", "email", "", 'type="email" required autocomplete="username"')}${field(setup ? "Password (8 or more characters)" : "Password", "password", "", `type="password" required ${setup ? 'minlength="8" autocomplete="new-password"' : 'autocomplete="current-password"'}`)}<p class="error" role="alert"></p><button class="btn primary">${setup ? "Create account" : "Log in"}</button></form>`}</div>`;
}
boot().catch((e) => { app.innerHTML = `<div class="login card"><h1>CRM not reachable</h1><p>${esc(e.message)}</p></div>`; });
