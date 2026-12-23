// Clusters, Projects, the project page and Tasks.
import { line } from "/charts.js";
import * as C from "/core.js";
import { taskRow } from "/sales.js";
import { guessCluster } from "/sheet.js";
const { act, acts, api, area, bar, blank, box, by, byDate, can, clusterList, clusterOf, clusterTag, cname, compact, due, esc, face, faces, facts, field, filters, group, head, icon, idOf, isOpen, kpi, link, many, mayDelete, mayEdit, mine, people, rupee, saved, screens, select, show, status, tabs, tasksOf, toast, today, ui, uname } = C;

const progress = (p) => { const l = tasksOf(p.id), done = l.filter((t) => t.done).length; return { n: l.length, done, pct: l.length ? Math.round((done / l.length) * 100) : 0 }; };
const real = () => C.S.projects.filter((p) => !p.limited);

// ---------- clusters ----------
const clusterNumbers = (c) => {
  const { S } = C, projects = real().filter((p) => clusterOf(p) === c.id), clients = S.companies.filter((x) => !x.limited && x.cluster_id === c.id), deals = S.deals.filter((d) => isOpen(d) && clusterOf(d) === c.id);
  return { projects, live: projects.filter(C.active), clients, deals, team: S.users.filter((u) => u.active && (u.clusters.includes(c.id) || u.id === c.lead_id)) };
};
screens.Clusters = () => {
  const { S } = C, loose = S.companies.filter((c) => !c.limited && !c.cluster_id && mayEdit(c)), money = can("money");
  return head("Clusters", "Clients and projects, grouped by sector", can("settings") ? act("editCluster", "", "New cluster", "btn primary", "plus") : "") +
    (loose.length && S.clusters.length ? `<div class="notice"><div class="grow"><b>${many(loose.length, "client")} without a cluster</b><p>We can suggest one from the industry and name. You check before saving.</p></div>${act("sortClients", "", "Sort into clusters")}</div>` : "") +
    (S.clusters.length ? `<div class="cards">${[...S.clusters].reverse().map((c) => { const n = clusterNumbers(c), t = n.live.flatMap((p) => tasksOf(p.id)), done = t.filter((x) => x.done).length; return `<a class="panel cluster" href="#cluster/${c.id}"><header><span class="cicon">${icon(c.icon)}</span><div class="grow"><h2>${esc(c.name)}</h2><p>${esc(c.description)}</p></div></header><dl class="trio"><div><dt>Clients</dt><dd>${n.clients.length}</dd></div><div><dt>${money ? "Pipeline" : "Open deals"}</dt><dd>${money ? compact(n.deals.reduce((a, d) => a + d.value, 0)) : n.deals.length}</dd></div><div><dt>Active projects</dt><dd>${n.live.length}</dd></div></dl>${line(t.length ? (done / t.length) * 100 : 0)}<footer><span>${t.length ? `${done} of ${many(t.length, "task")} done` : "No tasks yet"}</span>${n.team.length ? faces(n.team.map((u) => u.id)) : '<span class="muted">No team</span>'}</footer></a>`; }).join("")}</div>` : `<div class="panel">${blank("Clusters", "No clusters yet", "Create one for each sector you work in, such as Manufacturing or Schools.")}</div>`);
};
screens.cluster = (id) => {
  const c = by("clusters", id), { S } = C, money = can("money"); if (!c) return gone("clusters", "Clusters");
  const n = clusterNumbers(c), owed = n.projects.reduce((a, p) => a + Math.max(0, p.amount - p.received), 0), starter = c.starter.split("\n").filter(Boolean);
  return head(c.name, "", (can("projects", "edit") && S.companies.length ? act("project", `new:${c.id}`, "New project", "btn", "plus") : "") + (can("settings") ? act("editCluster", c.id, "Edit cluster", "btn", "edit") : ""), ["clusters", "Clusters"]) +
    `<div class="kpis n4">${kpi("Clients", n.clients.length, c.lead_id ? `Led by ${esc(uname(c.lead_id))}` : "No lead yet")}${kpi("Open deals", n.deals.length, money ? compact(n.deals.reduce((a, d) => a + d.value, 0)) : "In the pipeline")}${kpi("Active projects", n.live.length, many(n.projects.length - n.live.length, "project") + " delivered or closed")}${money ? kpi("To collect", compact(owed), `From ${many(n.projects.filter((p) => p.amount > p.received).length, "project")}`) : kpi("Open tasks", n.projects.flatMap((p) => tasksOf(p.id)).filter((t) => !t.done).length, "In these projects")}</div>
    <div class="split"><div class="stack">${can("projects") ? box("Projects", "", n.projects.length ? projectTable(n.projects, false) : '<p class="none pad">No projects in this cluster yet.</p>', "flush") : ""}${can("sales") ? box("Clients", "", n.clients.length ? `<ul class="list bare inset">${n.clients.slice(0, 30).map((x) => `<li class="line">${C.logo(x)}<div class="grow">${link("company", x.id, x.name)}<p>${esc([x.industry, x.city].filter(Boolean).join(" · "))}</p></div>${C.dealsOf(x.id)[0] ? C.stage(C.dealsOf(x.id)[0].stage) : ""}</li>`).join("")}</ul>${n.clients.length > 30 ? '<p class="none pad">Showing the newest 30. Use Clients to see all.</p>' : ""}` : '<p class="none pad">No clients in this cluster yet.</p>', "flush") : ""}</div>
    <aside>${box("About", "", `<p class="prose">${esc(c.description) || '<span class="muted">No description.</span>'}</p>`)}${box("Team", "", n.team.length ? n.team.map((u) => `<p class="mini"><span class="who">${face(u.id)}${esc(u.name)}</span><span>${u.id === c.lead_id ? "Lead" : esc(C.roleName(u.role))}</span></p>`).join("") : `<p class="none">${C.isAdmin() ? "Give members this cluster in Team." : "No members yet."}</p>`)}${box("Starter tasks", "Added to new projects when you choose it", starter.length ? `<ol class="starter">${starter.map((x) => `<li>${esc(x)}</li>`).join("")}</ol>` : '<p class="none">None yet.</p>')}</aside></div>`;
};
const gone = (to, label) => head(label, "") + `<div class="panel">${blank("search", "Not available", "It was deleted, or your role does not include it.", `<a class="btn" href="#${to}">Back to ${label}</a>`)}</div>`;

// ---------- projects ----------
const projectTable = (list, showCluster = true) => { const money = can("money"); return C.table(["Project", ...(showCluster ? ["Cluster"] : []), "Status", "Deadline", "Progress", ...(money ? ["#Amount", "Received"] : []), "Team"], list.map((p) => { const g = progress(p), over = !C.active(p), pct = p.amount ? Math.min(100, Math.round((p.received / p.amount) * 100)) : 0;
  return `<tr data-act="goProject" data-id="${p.id}"><td><div class="who"><div><a class="link" href="#project/${p.id}">${esc(p.name)}</a><p>${esc(cname(p.company_id))}</p></div></div></td>${showCluster ? `<td data-l="Cluster">${clusterTag(clusterOf(p))}</td>` : ""}<td data-l="Status">${status(p.status)}</td><td data-l="Deadline">${p.deadline ? due(p.deadline, over) : '<span class="muted">Not set</span>'}</td><td data-l="Progress">${g.n ? `${g.done} of ${g.n}` : '<span class="muted">No tasks</span>'}</td>${money ? `<td data-l="Amount" class="num">${rupee(p.amount)}</td><td data-l="Received">${bar(pct)}</td>` : ""}<td data-l="Team">${faces([...new Set([p.owner_id, ...p.members].filter(Boolean))]) || face(null)}</td></tr>`; })); };
screens.Projects = () => {
  const all = real().filter((p) => (!ui.who || p.owner_id === Number(ui.who) || p.members.includes(Number(ui.who))) && C.inCluster(p)), kinds = { active: C.active, done: (p) => !C.active(p), all: () => true }, list = all.filter(kinds[ui.project]).sort((a, b) => (C.active(b) - C.active(a)) || byDate("deadline")(a, b));
  return head("Projects", "A project is created when a deal is won", filters() + (can("projects", "edit") && C.S.companies.length ? act("project", "", "New project", "btn primary", "plus") : "")) + `<div class="tools">${tabs("project", [["active", "Active", all.filter(C.active).length], ["done", "Delivered", all.filter(kinds.done).length], ["all", "All", all.length]], ui.project)}</div><div class="panel flush">` +
    (list.length ? projectTable(list) : all.length ? blank("Projects", "Nothing in this list", "Choose another tab above.") : blank("Projects", "No projects yet", can("sales") ? "Move a deal to Won and its project appears here." : "Projects you are added to will show here.")) + "</div>";
};
screens.project = (id) => {
  const p = by("projects", id); if (!p || p.limited) return gone("projects", "Projects");
  const { S } = C, money = can("money"), tasks = tasksOf(p.id), stones = C.milestonesOf(p.id).sort(byDate("due")), talk = S.comments.filter((c) => c.project_id === p.id && !c.task_id), bills = can("billing"), g = progress(p), addTask = can("tasks", "edit");
  const tabList = [["board", "Tasks", tasks.length], ["stones", "Milestones", stones.length], ["talk", "Discussion", talk.filter((c) => c.type !== "System").length], ...(bills ? [["money", "Billing", C.invoicesOf(p.id).length]] : [])], tab = tabList.some((t) => t[0] === ui.ptab) ? ui.ptab : "board";
  const starter = by("clusters", clusterOf(p))?.starter;
  const body = {
    board: () => (tasks.length ? board(tasks) : `<div class="panel">${blank("Tasks", "No tasks yet", addTask ? "Add the first one, or start with the usual tasks for this cluster." : "Tasks for this project will show here.", addTask ? (starter ? act("starter", p.id, "Add starter tasks") : "") + act("projectTask", p.id, "New task", "btn primary", "plus") : "")}</div>`),
    stones: () => `<div class="panel flush">${stones.length ? `<ul class="list bare inset">${stones.map((m) => `<li class="line ${m.done ? "done" : ""}"><input type="checkbox" data-stone="${m.id}" ${m.done ? "checked" : ""} ${mayEdit(m) ? "" : "disabled"} aria-label="Reached: ${esc(m.name)}"><div class="grow">${mayEdit(m) ? link("stone", m.id, m.name) : `<b>${esc(m.name)}</b>`}</div>${due(m.due, m.done)}</li>`).join("")}</ul>` : blank("flag", "No milestones yet", "Use them for the dates the client cares about, such as demo, trial and go live.")}${mayEdit(p) ? `<div class="more">${act("stone", `new:${p.id}`, "Add milestone", "btn", "plus")}</div>` : ""}</div>`,
    talk: () => `<div class="panel">${C.commentBox("project", p.id)}${talk.length ? `<ul class="talk">${talk.map(C.saysComment).join("")}</ul>` : '<p class="none">No comments yet.</p>'}</div>`,
    money: () => acts.projectBilling(p),
  }[tab]();
  return head(p.name, status(p.status), (mayEdit(p) ? act("project", p.id, "Edit", "btn", "edit") : "") + (addTask ? act("projectTask", p.id, "New task", "btn primary", "plus") : ""), ["projects", "Projects"]) +
    `<div class="split wide-left"><div><div class="tools">${tabs("ptab", tabList, tab)}</div>${body}</div><aside>${box("Details", "", facts([["Client", { html: link("company", p.company_id, cname(p.company_id)) }], ["Cluster", { html: clusterTag(clusterOf(p)) }], ["Lead", uname(p.owner_id)], ["Team", p.members.length ? p.members.map(uname).join(", ") : ""], ["Deadline", p.deadline ? { html: due(p.deadline, !C.active(p)) } : ""], ...(p.link ? [["Files", { html: `<a href="${esc(p.link)}" target="_blank" rel="noopener">Open link</a>` }]] : [])]))}
    ${box("Progress", "", `<div class="rank"><p><span>${g.n ? `${g.done} of ${many(g.n, "task")} done` : "No tasks yet"}</span><b>${g.pct}%</b></p>${line(g.pct)}</div>${money ? `<div class="rank"><p><span>${rupee(p.received)} received</span><b>${p.amount ? Math.round((p.received / p.amount) * 100) : 0}%</b></p>${line(p.amount ? (p.received / p.amount) * 100 : 0, "var(--c2)")}<small>Agreed amount ${rupee(p.amount)}</small></div>` : ""}`)}
    ${p.scope ? box("Scope", "", `<p class="prose">${esc(p.scope)}</p>`) : ""}</aside></div>`;
};

// ---------- tasks ----------
const board = (tasks) => `<div class="board four">${C.S.taskStatus.map((s) => { const l = tasks.filter((t) => t.status === s).sort((a, b) => C.S.priorities.indexOf(b.priority) - C.S.priorities.indexOf(a.priority) || byDate("due")(a, b)); return `<section class="col" data-drop="task:${s}" aria-label="${s}"><header>${status(s)}<b>${l.length}</b></header>${l.slice(0, 60).map((t) => `<article class="card" ${mayEdit(t) ? `draggable="true" data-drag="task:${t.id}"` : ""}>${link("task", t.id, t.title)}${view() !== "project" && t.project_id ? `<p>${esc(by("projects", t.project_id)?.name || "")}</p>` : ""}<footer>${t.due ? due(t.due, t.done).replace("Overdue", "Late") : ""}${t.priority === "High" || t.priority === "Urgent" ? `<span class="prio ${t.priority}">${t.priority}</span>` : ""}<strong></strong>${face(t.owner_id)}</footer>${mayEdit(t) ? `<select data-tstatus="${t.id}" aria-label="Status for ${esc(t.title)}">${C.opts(C.S.taskStatus, t.status)}</select>` : ""}</article>`).join("") || '<p class="drop">Nothing here</p>'}${l.length > 60 ? `<p class="drop">and ${l.length - 60} more</p>` : ""}</section>`; }).join("")}</div>`;
const view = () => location.hash.slice(1).split("/")[0];
screens.Tasks = () => {
  const t = today(), list = C.S.tasks.filter(mine).sort(byDate("due")), open = list.filter((x) => !x.done), done = list.filter((x) => x.done);
  const rows = ui.task === "done" ? group("Done", done.slice(0, 200).map(taskRow)) : group("Overdue", open.filter((x) => x.due && x.due < t).map(taskRow), "late") + group("Today", open.filter((x) => x.due === t).map(taskRow)) + group("Upcoming", open.filter((x) => x.due > t).map(taskRow)) + group("No date", open.filter((x) => !x.due).map(taskRow));
  return head("Tasks", "Who does what, and by when", filters() + (can("tasks", "edit") ? act("task", "", "New task", "btn primary", "plus") : "")) + `<div class="tools">${ui.tasks === "list" ? tabs("task", [["open", "Open", open.length], ["done", "Done", done.length]], ui.task) : "<span></span>"}${tabs("tasks", [["list", "List"], ["board", "Board"]], ui.tasks)}</div>` +
    (ui.tasks === "board" ? board(list) : rows || `<div class="panel">${blank("Tasks", ui.task === "done" ? "Nothing finished yet" : "No open tasks", ui.task === "done" ? "Tasks you tick off will show here." : "Add a task and give it an owner and a date.")}</div>`);
};
export async function setTask(id, change, msg) { await api("tasks/" + id, "PATCH", { ...change, rev: by("tasks", id).rev }); await C.load(); toast(msg); }

Object.assign(acts, {
  goProject(id) { C.dlg.close(); location.hash = "project/" + id; },
  async starter(id) { const r = await api(`projects/${id}/starter`, "POST", {}); await saved(`${many(r.added, "task")} added`); },
  project(id) {
    const { S } = C, fresh = !id || id.startsWith("new:"), p = fresh ? { members: [], cluster_id: Number(id?.slice(4)) || Number(ui.cluster) || null } : by("projects", id); if (!p) return;
    const team = S.users.filter((u) => u.active || p.members.includes(u.id)).map((u) => [u.id, u.name]), clients = S.companies.map((c) => [c.id, c.name]).sort((a, b) => a[1].localeCompare(b[1])), paid = !fresh && C.paymentsOf(p.id).length;
    show(fresh ? "New project" : "Edit project", field("Project name *", "name", p.name, 'required maxlength="160"', "wide") + select("Client *", "company_id", clients, p.company_id, fresh ? "Choose" : null, "required") + select("Cluster", "cluster_id", clusterList(), p.cluster_id, "Same as the client") + select("Status", "status", S.projectStatus, p.status) + field("Deadline", "deadline", p.deadline, 'type="date"') + select("Lead", "owner_id", people(p.owner_id), fresh ? S.me.id : p.owner_id, "Unassigned") + field("Link to files or code", "link", p.link, 'type="url" placeholder="https://"') +
      (can("money") ? field("Agreed amount (₹)", "amount", p.amount || "", 'type="number" min="0" step="1"') + (paid ? "" : field("Received so far (₹)", "received", p.received || "", 'type="number" min="0" step="1"')) : "") + C.checks("Team", "members", team, p.members, "They can see this project and work on its tasks.") + area("Scope", "scope", p.scope) + (fresh ? '<label class="wide check"><input type="checkbox" name="starter" checked><span>Add the usual starter tasks for this cluster</span></label>' : ""), { extra: !fresh && mayDelete(p) ? C.del("projects", p) : "", label: fresh ? "Create project" : "Save", async run(f, form) {
      const cluster_id = idOf(f.cluster_id), company_id = Number(f.company_id), has = by("clusters", cluster_id || by("companies", company_id)?.cluster_id)?.starter;
      const body = { ...f, company_id, cluster_id, owner_id: idOf(f.owner_id), members: new FormData(form).getAll("members").map(Number), starter: !!f.starter && !!has && can("tasks", "edit") };
      if (!fresh) { await api("projects/" + p.id, "PATCH", { ...body, rev: by("projects", p.id).rev }); return saved("Project saved"); }
      const r = await api("projects", "POST", body); await saved("Project created", () => acts.goProject(r.id));
    } });
  },
  stone(id) {
    const fresh = id.startsWith("new:"), m = fresh ? {} : stoneOf(id);
    show(fresh ? "Add milestone" : "Edit milestone", field("Milestone *", "name", m.name, 'required maxlength="160" placeholder="Example: Trial run at the client"', "wide") + field("Date", "due", m.due, 'type="date"'), { extra: fresh ? "" : C.del("milestones", m), async run(f) {
      if (fresh) await api("milestones", "POST", { ...f, project_id: Number(id.slice(4)) }); else await api("milestones/" + m.id, "PATCH", { ...f, rev: stoneOf(id).rev });
      await saved("Milestone saved");
    } });
  },
  task(id) {
    if (!id) return acts.editTask("");
    const t = by("tasks", id); if (!t) return toast("This task is no longer available");
    const p = t.project_id && by("projects", t.project_id), talk = C.S.comments.filter((c) => c.task_id === t.id);
    show(t.title, `${mayEdit(t) ? `<div class="grid"><label>Status<select data-tstatus="${t.id}">${C.opts(C.S.taskStatus, t.status)}</select></label></div>` : `<p>${status(t.status)}</p>`}${facts([["Owner", uname(t.owner_id)], ["Due", t.due ? { html: due(t.due, t.done) } : ""], ["Priority", t.priority], ["Project", p ? (p.limited ? p.name : { html: link("goProject", p.id, p.name) }) : ""], ["Details", t.detail]])}
      ${mayEdit(t) ? `<div class="actions">${act("editTask", t.id, "Edit task", "btn", "edit")}</div>` : ""}<h3>Comments</h3>${C.commentBox("task", t.id)}${talk.length ? `<ul class="talk">${talk.map(C.saysComment).join("")}</ul>` : ""}`);
  },
  projectTask: (id) => acts.editTask("new:" + id),
  editTask(id) {
    const { S } = C, fresh = !id || String(id).startsWith("new:"), t = fresh ? { project_id: Number(String(id || "").slice(4)) || null, priority: "Normal" } : by("tasks", id); if (!t) return;
    show(fresh ? "New task" : "Edit task", field("Task *", "title", t.title, 'required maxlength="200"', "wide") + select("Owner *", "owner_id", people(t.owner_id), t.owner_id || S.me.id, null, "required") + field("Due date", "due", t.due, 'type="date"') + select("Status", "status", S.taskStatus, t.status) + select("Priority", "priority", S.priorities, t.priority) + select("Project", "project_id", S.projects.map((p) => [p.id, p.name]), t.project_id, "None") + area("Details", "detail", t.detail), { extra: !fresh && (mayDelete(t) || (mayEdit(t) && t.created_by === S.me.id)) ? C.del("tasks", t) : "", async run(f) {
      f.owner_id = Number(f.owner_id); f.project_id = idOf(f.project_id);
      if (fresh) await api("tasks", "POST", f); else await api("tasks/" + t.id, "PATCH", { ...f, rev: by("tasks", t.id).rev });
      await saved("Task saved");
    } });
  },
  editCluster(id) {
    const c = id ? by("clusters", id) : { icon: "folder" };
    show(id ? "Edit cluster" : "New cluster", field("Name *", "name", c.name, 'required maxlength="60"') + select("Icon", "icon", C.S.clusterIcons.map((x) => [x, x[0].toUpperCase() + x.slice(1)]), c.icon) + field("Description", "description", c.description, 'maxlength="300"', "wide") + select("Lead", "lead_id", people(c.lead_id), c.lead_id, "No lead") + field("Words that mean this cluster", "keywords", c.keywords, 'maxlength="500" placeholder="factory, textile, foundry"') + area("Starter tasks, one on each line", "starter", c.starter, 'rows="8"'), { extra: id ? C.del("clusters", c) : "", async run(f) {
      f.lead_id = idOf(f.lead_id);
      if (id) await api("clusters/" + c.id, "PATCH", { ...f, rev: by("clusters", c.id).rev }); else await api("clusters", "POST", f);
      await saved("Cluster saved");
    } });
  },
  sortClients() {
    const { S } = C, loose = S.companies.filter((c) => !c.limited && !c.cluster_id && mayEdit(c)).slice(0, 200);
    show("Sort clients into clusters", `<p class="wide muted">Suggestions come from each client's industry, name and need. Leave "Not set" to skip one.</p><ul class="wide list">${loose.map((c) => `<li class="line"><div class="grow"><b>${esc(c.name)}</b><p>${esc([c.industry, C.dealsOf(c.id)[0]?.need].filter(Boolean).join(" · ").slice(0, 90))}</p></div><select name="c${c.id}" aria-label="Cluster for ${esc(c.name)}">${C.opts(clusterList(), guessCluster([c.industry, c.name, C.dealsOf(c.id)[0]?.need].join(" "), S.clusters), "Not set")}</select></li>`).join("")}</ul>`, { label: "Save clusters", async run(f) {
      const rows = Object.entries(f).filter(([, v]) => v).map(([k, v]) => ({ id: Number(k.slice(1)), cluster_id: Number(v) }));
      if (!rows.length) throw new Error("Choose a cluster for at least one client");
      const r = await api("clusters/assign", "POST", { rows }); await saved(`${many(r.changed, "client")} sorted`);
    } });
  },
});
const stoneOf = (id) => C.S.milestones.find((m) => m.id === Number(id));
