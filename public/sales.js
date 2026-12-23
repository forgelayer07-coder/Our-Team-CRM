// Today, Calendar, Pipeline and Clients.
import { line } from "/charts.js";
import * as C from "/core.js";
const { $, act, acts, ago, api, area, blank, box, by, byDate, can, clusterList, clusterTag, cname, compact, dealsOf, dlg, due, esc, face, facts, field, filters, group, head, icon, inCluster, isOpen, kpi, lastTouch, link, logOf, logo, many, mayDelete, mayEdit, mine, nice, people, plus, projectsOf, rupee, saved, screens, select, show, stage, tabs, toast, today, ui, uname, withCurrent, iso } = C;

const newClient = () => (can("sales", "edit") ? act("intake", "", "New client", "btn primary", "plus") : "");
const importBtn = (cls = "btn", label = "Import") => (can("exchange") && can("sales", "edit") ? act("importer", "", label, cls, "up") : "");
export const previewBtn = () => (C.isAdmin() ? act("preview", "", "Preview with sample data") : "");
const waLink = (p) => { const d = p.replace(/\D/g, "").replace(/^0/, ""); return d.length >= 10 ? `https://wa.me/${d.length === 10 ? "91" + d : d}` : ""; };
const say = (a) => (a.type === "System" ? (a.text.startsWith("Deal created") ? "added the deal" : `moved it: ${a.text}`) : { Meeting: "had a meeting", Call: "called", WhatsApp: "sent a WhatsApp", Email: "sent an email", Demo: "gave a demo", Note: "added a note" }[a.type]);
const followUp = (d) => `<li class="line">${face(d.owner_id)}<div class="grow">${link("deal", d.id, cname(d.company_id))}<p>${esc(d.next_action)}</p></div>${stage(d.stage)}${due(d.next_date)}${mayEdit(d) ? act("log", d.id, "Log", "btn small") : ""}</li>`;
export const taskRow = (t) => { const p = t.project_id && by("projects", t.project_id); return `<li class="line ${t.done ? "done" : ""}"><input type="checkbox" data-done="${t.id}" ${t.done ? "checked" : ""} ${mayEdit(t) ? "" : "disabled"} aria-label="Mark done: ${esc(t.title)}"><div class="grow">${link("task", t.id, t.title)}${p ? `<p>${esc(p.name)}</p>` : ""}</div>${t.priority === "High" || t.priority === "Urgent" ? `<span class="prio ${t.priority}">${t.priority}</span>` : ""}${t.done || t.status === "To do" ? "" : C.status(t.status)}${due(t.due, t.done)}${face(t.owner_id)}</li>`; };

function setup(day) {
  const step = (done, title, text, btn) => `<li class="${done ? "ok" : ""}"><span class="tick">${done ? icon("check") : ""}</span><div class="grow"><b>${title}</b><p>${text}</p></div>${done ? '<span class="muted">Done</span>' : btn}</li>`;
  return head("Today", day) + `<div class="start"><h2>Set up your workspace</h2><p>Three steps, then this page shows what needs your attention each day.</p><ul>
    ${step(C.S.companies.length > 0, "Add your clients", "Import your Excel list, or enter one by hand.", importBtn("btn primary", "Import from Excel"))}
    ${step(false, "Create your first deal", "A deal has a stage, an owner and a next action.", C.S.companies.length ? '<a class="btn" href="#clients">Open clients</a>' : act("intake", "", "New client"))}
    ${step(C.S.users.filter((u) => u.active).length > 1, "Invite your team", "Give each member a role, so they see only what they need.", act("member", "", "Add member"))}</ul>
    <footer><span>Want to see how it looks when it is in use?</span>${previewBtn()}</footer></div>`;
}

screens.Today = () => {
  const { S } = C, t = today(), day = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  if (!S.deals.length && !S.projects.length && !S.tasks.length && C.isAdmin()) return setup(day);
  const sales = can("sales"), money = can("money"), sum = (l, k) => l.reduce((n, x) => n + x[k], 0);
  const open = S.deals.filter((d) => isOpen(d) && mine(d)).sort(byDate("next_date")), tasks = S.tasks.filter((x) => !x.done && mine(x)).sort(byDate("due")), projects = S.projects.filter((p) => !p.limited && mine(p));
  const pick = (f) => [...open.filter((d) => f(d.next_date)).map(followUp), ...tasks.filter((x) => x.due && f(x.due)).map(taskRow)];
  const late = pick((d) => d < t), now = pick((d) => d === t), soon = pick((d) => d > t && d <= plus(7));
  const wonNow = projects.filter((p) => p.deal_id && iso(new Date(p.created_at)).startsWith(t.slice(0, 7))), owed = projects.filter((p) => p.amount > p.received);
  const live = projects.filter(C.active), slipping = live.filter((p) => p.deadline && p.deadline < t);
  const tiles = [kpi("Needs action", late.length + now.length, late.length ? `<i class="dn">${late.length} overdue</i>` : "Nothing overdue")];
  if (sales) tiles.push(kpi("Open pipeline", money ? compact(sum(open, "value")) : open.length, money ? many(open.length, "deal") : "Open deals"), kpi("Won this month", money ? compact(sum(wonNow, "amount")) : wonNow.length, many(wonNow.length, "deal")));
  if (can("projects")) tiles.push(kpi("Active projects", live.length, slipping.length ? `<i class="dn">${slipping.length} past deadline</i>` : "All within deadline"));
  if (!sales) tiles.push(kpi("Open tasks", tasks.length, "Assigned or on your projects"));
  if (money && can("projects")) tiles.push(kpi("To collect", compact(owed.reduce((n, p) => n + p.amount - p.received, 0)), `From ${many(owed.length, "project")}`));
  const quiet = open.filter((d) => { const a = lastTouch(d.id); return a && Date.now() - new Date(a) > 14 * 864e5; }).slice(0, 5), feed = S.activities.filter((a) => mine(by("deals", a.deal_id))).slice(0, 7);
  const max = Math.max(1, ...S.stages.slice(0, 6).map((s) => open.filter((d) => d.stage === s).length));
  const side = [sales && box("Open deals by stage", "", S.stages.slice(0, 6).map((s) => { const n = open.filter((d) => d.stage === s).length; return `<button type="button" class="stagerow" data-act="step" data-id="${s}"><span>${s}</span>${line((n / max) * 100)}<b>${n}</b></button>`; }).join("")),
    live.length && box("Active projects", "", live.sort(byDate("deadline")).slice(0, 5).map((p) => { const l = C.tasksOf(p.id), done = l.filter((x) => x.done).length; return `<div class="rank"><p><a href="#project/${p.id}">${esc(p.name)}</a>${p.deadline ? due(p.deadline) : ""}</p>${line(l.length ? (done / l.length) * 100 : 0)}<small>${l.length ? `${done} of ${many(l.length, "task")} done` : "No tasks yet"}</small></div>`; }).join("")),
    quiet.length && box("Gone quiet", "No update for more than 14 days", quiet.map((d) => `<p class="mini">${link("deal", d.id, cname(d.company_id))}<span>${ago(lastTouch(d.id))}</span></p>`).join("")),
    sales && box("Recent activity", "", feed.length ? `<ul class="feed">${feed.map((a) => { const d = by("deals", a.deal_id); return `<li>${face(a.created_by)}<div><p><b>${esc(uname(a.created_by))}</b> ${esc(say(a))}</p><p class="muted">${link("deal", d.id, cname(d.company_id))} · ${ago(a.created_at)}</p></div></li>`; }).join("")}</ul>` : '<p class="none">Updates from your team will show here.</p>')].filter(Boolean).join("");
  return head("Today", day, filters() + newClient()) + `<div class="kpis n${tiles.length}">${tiles.join("")}</div>
    <div class="${side ? "split" : ""}"><div>${group("Overdue", late, "late") + group("Today", now) + group("Next 7 days", soon) || `<div class="panel">${blank("Tasks", "All clear", "No follow-ups or tasks for the next 7 days.")}</div>`}</div>${side ? `<aside>${side}</aside>` : ""}</div>`;
};

screens.Calendar = () => {
  const { S } = C, month = ui.month || today().slice(0, 7), first = new Date(month + "-01T00:00"), start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7)); // weeks start on Monday
  const items = new Map(), add = (d, cls, a, id, text) => d && (items.get(d) || items.set(d, []).get(d)).push(`<button type="button" class="ev ${cls}" data-act="${a}" data-id="${id}" title="${esc(text)}">${esc(text)}</button>`);
  for (const d of S.deals) if (isOpen(d) && mine(d)) add(d.next_date, "e-deal", "deal", d.id, `${cname(d.company_id)}: ${d.next_action}`);
  for (const t of S.tasks) if (!t.done && mine(t)) add(t.due, "e-task", "task", t.id, t.title);
  for (const p of S.projects) if (!p.limited && C.active(p) && mine(p)) add(p.deadline, "e-project", "goProject", p.id, `Deadline: ${p.name}`);
  for (const m of S.milestones) { const p = by("projects", m.project_id); if (!m.done && p && mine(p)) add(m.due, "e-project", "goProject", p.id, `${m.name}, ${p.name}`); }
  for (const i of S.invoices) if (i.status === "Sent" && i.total > C.paidOn(i.id).reduce((n, x) => n + x.amount, 0) && inCluster(i)) add(i.due, "e-money", "invoice", i.id, `${i.number} due`);
  const move = (n) => { const d = new Date(first); d.setMonth(d.getMonth() + n); return iso(d).slice(0, 7); }, weeks = Math.ceil(((new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()) + ((first.getDay() + 6) % 7)) / 7);
  const days = [...Array(weeks * 7)].map((_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); const k = iso(d), l = items.get(k) || []; return `<div class="day ${k.startsWith(month) ? "" : "off"} ${k === today() ? "is-today" : ""} ${l.length ? "" : "empty"}"><h3><span class="dayname">${d.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</span><span class="dayno">${d.getDate()}</span></h3>${l.slice(0, 4).join("")}${l.length > 4 ? `<button type="button" class="link quiet" data-act="day" data-id="${k}">${l.length - 4} more</button>` : ""}</div>`; });
  acts.day = (k) => show(nice(k), `<div class="daylist">${(items.get(k) || []).join("")}</div>`);
  return head("Calendar", first.toLocaleDateString("en-IN", { month: "long", year: "numeric" }), `<div class="pager">${act("month", move(-1), "Previous month", "iconbtn", "back")}${act("month", "", "Today")}${act("month", move(1), "Next month", "iconbtn", "go")}</div>` + filters()) +
    `<p class="legend keys"><span class="k e-deal"></span>Follow-ups<span class="k e-task"></span>Tasks<span class="k e-project"></span>Deadlines and milestones${can("billing") ? '<span class="k e-money"></span>Invoices' : ""}</p><div class="cal"><div class="dow">${["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => `<span>${d}</span>`).join("")}</div><div class="days">${days.join("")}</div></div>`;
};
acts.month = (m) => { ui.month = m; C.hooks.render(); };

screens.Pipeline = () => {
  const { S } = C, deals = S.deals.filter(mine), open = deals.filter(isOpen), money = can("money");
  return head("Pipeline", `${many(open.length, "open deal")}${money ? ` worth ${compact(open.reduce((n, d) => n + d.value, 0))}` : ""}`, filters() + newClient()) + `<div class="board">` + S.stages.map((s) => {
    const list = deals.filter((d) => d.stage === s).sort(byDate("next_date"));
    return `<section class="col" data-drop="deal:${s}" aria-label="${s}"><header>${stage(s)}<b>${list.length}</b><span>${list.length && money ? compact(list.reduce((n, d) => n + d.value, 0)) : ""}</span></header>${list.slice(0, 60).map((d) => `<article class="card" ${mayEdit(d) ? `draggable="true" data-drag="deal:${d.id}"` : ""}>${link("deal", d.id, cname(d.company_id))}<p>${esc(d.title)}</p>${isOpen(d) ? `<p class="todo">${icon("go")}${esc(d.next_action)}</p>` : ""}<footer>${isOpen(d) ? due(d.next_date).replace("Overdue", "Late") : `<span class="due">${ago(lastTouch(d.id) || d.updated_at)}</span>`}<strong>${d.value ? compact(d.value) : ""}</strong>${face(d.owner_id)}</footer>${mayEdit(d) ? `<select data-move="${d.id}" aria-label="Stage for ${esc(d.title)}">${C.opts(S.stages, d.stage)}</select>` : ""}</article>`).join("") || `<p class="drop">${can("sales", "edit") ? "Drop a deal here" : "No deals"}</p>`}${list.length > 60 ? `<p class="drop">and ${list.length - 60} more. Filter by member or cluster, or use Clients.</p>` : ""}</section>`;
  }).join("") + "</div>";
};

screens.Clients = () => {
  const { S } = C, { sort } = ui, real = S.companies.filter((c) => !c.limited), money = can("money");
  const all = real.filter(inCluster).map((c) => { const deals = dealsOf(c.id), d = deals.find(isOpen) || deals[0]; return { c, deals, d, open: deals.some(isOpen), won: deals.some((x) => x.stage === "Won"), value: deals.filter(isOpen).reduce((n, x) => n + x.value, 0), touch: deals.map((x) => lastTouch(x.id)).filter(Boolean).sort().at(-1) || c.created_at }; })
    .filter((r) => !ui.who || r.deals.some((d) => d.owner_id === Number(ui.who)));
  const kinds = { all: () => true, open: (r) => r.open, won: (r) => r.won, none: (r) => !r.deals.length };
  const key = { name: (r) => r.c.name.toLowerCase(), cluster: (r) => by("clusters", r.c.cluster_id)?.name || "~", stage: (r) => (r.d ? S.stages.indexOf(r.d.stage) : 99), value: (r) => r.value, next: (r) => (r.d && isOpen(r.d) ? r.d.next_date : "9999"), recent: (r) => r.touch }[sort.key];
  const rows = all.filter(kinds[ui.client]).filter((r) => [r.c.name, r.c.contact, r.c.phone, r.c.city, r.c.industry, r.c.email].join(" ").toLowerCase().includes(ui.q.toLowerCase())).sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) * sort.dir);
  const th = (k, l, cls = "") => `<th class="${cls}" aria-sort="${sort.key === k ? (sort.dir > 0 ? "ascending" : "descending") : "none"}"><button type="button" data-sort="${k}">${l}<i>${sort.key === k ? (sort.dir > 0 ? "↑" : "↓") : ""}</i></button></th>`;
  const tools = `<div class="tools">${tabs("client", [["all", "All", all.length], ["open", "Open deals", all.filter(kinds.open).length], ["won", "Won", all.filter(kinds.won).length], ["none", "No deal", all.filter(kinds.none).length]], ui.client)}<div class="find">${icon("search")}<input type="search" data-filter="q" value="${esc(ui.q)}" placeholder="Search name, phone, city" aria-label="Search clients"></div></div>`;
  const body = rows.slice(0, ui.shown).map(({ c, d, value, touch, deals }) => `<tr data-act="company" data-id="${c.id}"><td><div class="who">${logo(c)}<div>${link("company", c.id, c.name)}<p>${esc([c.industry, c.city].filter(Boolean).join(" · "))}</p></div></div></td><td data-l="Cluster">${clusterTag(c.cluster_id)}</td><td data-l="Contact">${c.contact || c.phone ? `<div>${esc(c.contact)}<p>${c.phone ? `<a href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}">${esc(c.phone)}</a>` : ""}</p></div>` : '<span class="muted">Not set</span>'}</td><td data-l="Stage">${d ? stage(d.stage) + (deals.length > 1 ? ` <span class="muted">+${deals.length - 1}</span>` : "") : '<span class="muted">No deal</span>'}</td>${money ? `<td data-l="Open value" class="num">${value ? rupee(value) : '<span class="muted">0</span>'}</td>` : ""}<td data-l="Next action">${d && isOpen(d) ? `<div><span class="clip">${esc(d.next_action)}</span><p>${due(d.next_date)}</p></div>` : '<span class="muted">None</span>'}</td><td data-l="Owner">${d ? face(d.owner_id) : ""}</td><td data-l="Last update" class="muted">${ago(touch)}</td></tr>`);
  return head("Clients", many(real.length, "company"), filters() + (can("exchange") ? `<a class="btn" href="/api/export.csv">${icon("down")}<span>Export</span></a>` : "") + importBtn() + newClient()) + tools +
    `<div class="panel flush">${rows.length ? C.table([th("name", "Company"), th("cluster", "Cluster"), "Contact", th("stage", "Stage"), ...(money ? [th("value", "Open value", "num")] : []), th("next", "Next action"), "Owner", th("recent", "Last update")], body) + (rows.length > ui.shown ? `<div class="more">${act("more", "", `Show more (${rows.length - ui.shown} left)`)}</div>` : "") : real.length ? blank("search", "No clients match", "Try another word, or change the filters above.") : blank("Clients", "No clients yet", can("sales", "edit") ? "Bring your list from Excel, or add the first one by hand." : "Clients you may see will show here.", importBtn("btn", "Import from Excel") + newClient())}</div>`;
};

// ---------- panels ----------
const nextFields = (d = {}) => field("Next action *", "next_action", d.next_action, 'required maxlength="200" placeholder="Example: send demo link"') + field("Date *", "next_date", d.next_date || plus(1), 'type="date" required');
const qualify = (d = {}) => select("Solution", "solution", withCurrent(C.SOLUTIONS, d.solution), d.solution, "Not decided") + (can("money") ? field("Expected value (₹)", "value", d.value || "", 'type="number" min="0" step="1"') : "") + field("Timeline", "timeline", d.timeline) + field("Decision maker", "decision_maker", d.decision_maker);
const companyFields = (c = {}) => field("Company name *", "name", c.name, 'required maxlength="120"', "wide") + select("Cluster", "cluster_id", clusterList(), c.cluster_id, "Not set") + field("Industry", "industry", c.industry) + field("Contact person", "contact", c.contact) + field("Contact role", "role", c.role) + field("Phone", "phone", c.phone, 'type="tel"') + field("Email", "email", c.email, 'type="email"') + field("City", "city", c.city) + select("How we met", "source", withCurrent(C.SOURCES, c.source), c.source, "Not set");
const contactBar = (c) => { const w = waLink(c.phone); return `<div class="row quick">${c.phone ? `<a class="btn small" href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}">${icon("phone")}<span>Call</span></a>` : ""}${w ? `<a class="btn small" target="_blank" rel="noopener" href="${w}">${icon("chat")}<span>WhatsApp</span></a>` : ""}${/^\S+@\S+$/.test(c.email) ? `<a class="btn small" href="mailto:${esc(c.email)}">${icon("mail")}<span>Email</span></a>` : ""}</div>`; };
const history = (list, withDeal) => (list.length ? `<h3>History</h3><ol class="log">${list.map((a) => `<li class="${a.type === "System" ? "sys" : ""}"><p class="muted"><b>${a.type === "System" ? "Update" : esc(a.type)}</b> · ${esc(uname(a.created_by))} · ${ago(a.created_at)}${withDeal ? ` · ${esc(by("deals", a.deal_id)?.title)}` : ""}</p><p>${esc(a.text)}</p></li>`).join("")}</ol>` : "");
const steps = (d) => { const { stages } = C.S; return `<ol class="steps">${stages.slice(0, 6).concat(d.stage === "Lost" ? "Lost" : "Won").map((s) => `<li class="${s === d.stage ? "now" : d.stage !== "Lost" && stages.indexOf(s) < stages.indexOf(d.stage) ? "past" : ""}"><button type="button" data-act="to" data-id="${d.id}:${s}" ${s === d.stage ? 'aria-current="step"' : ""} ${mayEdit(d) ? "" : "disabled"} title="Move to ${s}">${s}</button></li>`).join("")}</ol>`; };

Object.assign(acts, {
  more() { ui.shown += 100; C.hooks.render(); },
  to(key) { const [id, s] = key.split(":"); return move(id, s, () => acts.deal(id)); },
  step(name) {
    const { S } = C, f = C.PROJECT_STEPS[name], list = f ? S.projects.filter((p) => !p.limited && mine(p) && f(p)) : S.deals.filter((d) => mine(d) && d.stage === name), money = can("money");
    show(f ? `Projects: ${name}` : `Deals: ${name}`, list.length ? `<ul class="list bare">${list.map((x) => `<li class="line">${face(x.owner_id)}<div class="grow">${f ? link("goProject", x.id, x.name) : link("deal", x.id, cname(x.company_id))}<p>${esc(f ? cname(x.company_id) : x.title)}</p></div>${money ? `<b>${rupee(f ? x.amount : x.value)}</b>` : ""}</li>`).join("")}</ul>` : '<p class="muted">Nothing is at this step.</p>');
  },
  async intake(companyId) {
    if (ui.demo) { await acts.exitPreview(); companyId = null; }
    const { S } = C, c = companyId && by("companies", companyId);
    show(c ? `New deal for ${c.name}` : "New client", (c ? "" : "<h3>Company</h3>" + companyFields({ cluster_id: Number(ui.cluster) || null })) + `<h3>What they need</h3>` + field("Short title *", "title", "", 'required maxlength="160" placeholder="Example: Stock and billing software"', "wide") + area("Need", "need") + qualify() +
      `<h3>Follow-up</h3>` + select("Stage", "stage", S.stages.slice(0, 6), "Met") + select("Owner *", "owner_id", people(), S.me.id, null, "required") + nextFields() + area("Meeting notes", "note"), { label: c ? "Add deal" : "Add client", async run(f) {
      const { name, contact, phone, role, email, city, industry, source, cluster_id, note, ...deal } = f;
      const r = await api("intake", "POST", { company_id: c?.id, company: { name, contact, phone, role, email, city, industry, source, cluster_id }, deal, note });
      await saved(c ? "Deal added" : "Client added", () => acts.deal(r.id));
    } });
  },
  company(id) {
    const c = by("companies", id); if (!c) return;
    if (c.limited) return show(c.name, '<p class="muted">Your role shows the name of this client only.</p>');
    const deals = dealsOf(c.id), projects = projectsOf(c.id).filter((p) => !p.limited), log = deals.flatMap((d) => logOf(d.id)).sort((a, b) => b.id - a.id).slice(0, 40);
    show(c.name, `<p class="sub">${clusterTag(c.cluster_id)}</p>${contactBar(c)}${facts([["Contact", [c.contact, c.role].filter(Boolean).join(", ")], ["Phone", c.phone], ["Email", c.email], ["City", c.city], ["Industry", c.industry], ["How we met", c.source], ...(c.address ? [["Address", c.address]] : []), ...(c.gstin ? [["GSTIN", c.gstin]] : []), ...(c.notes ? [["Notes", c.notes]] : [])])}
      <h3>Deals</h3>${deals.length ? `<ul class="list">${deals.map((d) => `<li class="line"><div class="grow">${link("deal", d.id, d.title)}${can("money") ? `<p>${d.value ? rupee(d.value) : "Value not set"}</p>` : ""}</div>${stage(d.stage)}</li>`).join("")}</ul>` : '<p class="muted">No deals yet.</p>'}
      ${projects.length ? `<h3>Projects</h3><ul class="list">${projects.map((p) => `<li class="line"><div class="grow">${link("goProject", p.id, p.name)}</div>${C.status(p.status)}</li>`).join("")}</ul>` : ""}
      <div class="actions">${mayEdit(c) ? act("editCompany", c.id, "Edit", "btn", "edit") : ""}${can("sales", "edit") ? act("intake", c.id, "New deal", "btn primary", "plus") : ""}</div>${history(log, deals.length > 1)}`);
  },
  editCompany(id) {
    const c = by("companies", id);
    show("Edit client", companyFields(c) + field("GSTIN", "gstin", c.gstin, 'maxlength="20"') + area("Address, for invoices", "address", c.address) + area("Notes", "notes", c.notes), { extra: mayDelete(c) ? C.del("companies", c) : "", async run(f) { await api("companies/" + c.id, "PATCH", { ...f, cluster_id: C.idOf(f.cluster_id), rev: by("companies", c.id).rev }); await saved("Client saved", () => acts.company(c.id)); } });
  },
  deal(id) {
    const d = by("deals", id); if (!d) return toast("This deal is no longer available");
    const c = by("companies", d.company_id) || { name: "", phone: "", email: "", contact: "" }, p = C.S.projects.find((x) => x.deal_id === d.id);
    show(d.title, `<p class="sub">${c.id ? link("company", c.id, c.name) : ""}${d.value ? ` · ${rupee(d.value)}` : ""} · ${esc(uname(d.owner_id))}</p>${contactBar(c)}${steps(d)}
      ${isOpen(d) ? `<div class="next"><div class="grow"><small>Next action</small><b>${esc(d.next_action)}</b></div>${due(d.next_date)}${mayEdit(d) ? act("log", d.id, "Log update", "btn primary") : ""}</div>` : d.stage === "Won" ? `<div class="next won"><div class="grow"><small>Won</small><b>${p ? esc(p.name) : "Deal won"}</b></div>${p ? act("goProject", p.id, "Open project") : ""}</div>` : `<div class="next lost"><div class="grow"><small>Lost because</small><b>${esc(d.lost_reason)}</b></div></div>`}
      ${facts([["Contact", [c.contact, c.phone].filter(Boolean).join(", ")], ["Need", d.need], ["Solution", d.solution], ["Timeline", d.timeline], ["Decision maker", d.decision_maker]])}${mayEdit(d) ? `<div class="actions">${act("editDeal", d.id, "Edit deal", "btn", "edit")}</div>` : ""}${history(logOf(d.id))}`);
  },
  editDeal(id) {
    const d = by("deals", id);
    show("Edit deal", field("Title *", "title", d.title, 'required maxlength="160"', "wide") + area("Need", "need", d.need) + qualify(d) + select("Owner *", "owner_id", people(d.owner_id), d.owner_id, null, "required") + (isOpen(d) ? "<h3>Follow-up</h3>" + nextFields(d) : ""), { extra: mayDelete(d) ? C.del("deals", d) : "", async run(f) { f.owner_id = Number(f.owner_id); await api("deals/" + d.id, "PATCH", { ...f, rev: by("deals", d.id).rev }); await saved("Deal saved", () => acts.deal(d.id)); } });
  },
  log: (id) => logForm(id),
});
// Log an update, or (with a target stage) ask only for what that stage needs.
function logForm(id, to, after) {
  const { S } = C, d = by("deals", id), s = to || d.stage;
  show(to ? `Move to ${to}` : `Log update: ${cname(d.company_id)}`, (to ? "" : select("Type", "type", S.activityTypes, "Call")) + select("Stage", "stage", S.stages, s, null, "data-stagepick") +
    (to ? "" : area("What happened? *", "text", "", "required")) + `<div class="wide grid" data-open><h3>What happens next</h3>${nextFields({ next_date: to ? d.next_date : "", next_action: to ? d.next_action : "" })}</div><div class="wide" data-lost>${field("Why was it lost? *", "lost_reason", d.lost_reason, "required")}</div><p class="wide muted" data-won>A project will be created for this client.</p>`, { async run(f) {
    const { type, text, ...deal } = f, { rev } = by("deals", d.id);
    if (to) await api("deals/" + d.id, "PATCH", { ...deal, rev }); else await api(`deals/${d.id}/log`, "POST", { type, text, deal, rev });
    await saved(f.stage === "Won" ? "Deal won. Project created." : "Update saved", after);
  } });
  stageFields(); $("textarea", dlg)?.focus();
}
export function stageFields() {
  const s = $("[data-stagepick]", dlg)?.value; if (!s) return;
  const set = (sel, on) => { const e = $(sel, dlg); e.hidden = !on; e.querySelectorAll("input").forEach((i) => (i.disabled = !on)); };
  set("[data-open]", s !== "Won" && s !== "Lost"); set("[data-lost]", s === "Lost"); set("[data-won]", s === "Won");
}
export async function move(id, to, after) {
  const d = by("deals", id); if (!d || d.stage === to) return;
  if (to === "Lost" || to === "Won" || !isOpen(d)) return logForm(id, to, after);
  await api("deals/" + id, "PATCH", { stage: to, rev: d.rev });
  await C.load(); after?.(); toast(`Moved to ${to}`);
}
