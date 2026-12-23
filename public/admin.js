// Team, roles, my account, business details, activity log and recycle bin.
import * as C from "/core.js";
const { act, acts, ago, api, area, blank, box, by, can, checks, clusterList, esc, face, field, head, icon, isAdmin, isOpen, many, opts, roleName, saved, screens, select, show, stamp, table, toast, ui } = C;

const MODULES = [["sales", "Clients and deals"], ["projects", "Projects and milestones"], ["tasks", "Tasks"], ["billing", "Invoices and payments"]];
const LEVELS = [["none", "No"], ["own", "Own only"], ["cluster", "Own clusters"], ["all", "Everything"]];
const FLAGS = [["money", "See amounts", "Deal values, project amounts and totals"], ["reports", "Reports", "Open the Reports page"], ["exchange", "Import and export", "Bring in Excel files and download the client list"], ["bin", "Recycle bin", "Bring back deleted records"], ["audit", "Activity log", "See who did what"], ["settings", "Clusters and business details", "Edit clusters and what is printed on invoices"]];
const word = (l) => LEVELS.find((x) => x[0] === l)[1];

screens.Team = (tab = "members") => {
  const { S } = C, admin = isAdmin(), nav = subnav([["team", "Members", tab === "members"], ["team/roles", "Roles", tab === "roles"]]);
  if (tab === "roles") return head("Team", "", admin ? act("role", "", "New role", "btn primary", "plus") : "") + nav + `<p class="lead">A role decides what a member can see and change. "Own" means assigned to them or created by them. The server checks this on every request.</p><div class="cards">${S.roles.map((r) => { const n = S.users.filter((u) => u.active && u.role === r.key); return `<section class="panel role"><header><div class="grow"><h2>${esc(r.name)}</h2><p>${esc(r.description)}</p></div>${admin && r.key !== "admin" ? act("role", r.id, "Edit", "btn small") : ""}</header>${r.perms ? `<dl>${MODULES.map(([k, l]) => { const p = r.perms[k]; return `<dt>${l}</dt><dd>${p.view === "none" ? '<span class="muted">No access</span>' : p.edit === "none" ? `View: ${word(p.view).toLowerCase()}` : p.edit === p.view ? `View and change: ${word(p.view).toLowerCase()}` : `View: ${word(p.view).toLowerCase()}, change: ${word(p.edit).toLowerCase()}`}${p.remove ? ", delete" : ""}</dd>`; }).join("")}<dt>Also</dt><dd>${FLAGS.filter(([k]) => r.perms[k]).map((x) => x[1]).join(", ") || '<span class="muted">Nothing more</span>'}</dd></dl>` : ""}<footer>${n.length ? C.faces(n.map((u) => u.id)) + `<span class="muted">${many(n.length, "member")}</span>` : '<span class="muted">No members</span>'}</footer></section>`; }).join("")}</div>`;
  return head("Team", many(S.users.filter((u) => u.active).length, "member"), (admin ? `<a class="btn" href="/api/backup.db">${icon("down")}<span>Download backup</span></a>` + act("member", "", "Add member", "btn primary", "plus") : "")) + nav +
    `<div class="panel flush">${table(["Member", "Role", "Clusters", "#Open deals", "#Open tasks", ...(admin ? ["Last login", ""] : [])], [...S.users].sort((a, b) => b.active - a.active).map((u) => `<tr class="${u.active ? "" : "faded"}"><td><div class="who">${face(u.id)}<div><b>${esc(u.name)}</b><p>${esc(u.email)}</p></div></div></td><td data-l="Role">${u.active ? esc(roleName(u.role)) : "Removed"}</td><td data-l="Clusters">${u.clusters.map((c) => by("clusters", c)?.name).filter(Boolean).map(esc).join(", ") || '<span class="muted">None</span>'}</td><td data-l="Open deals" class="num">${S.deals.filter((d) => isOpen(d) && d.owner_id === u.id).length}</td><td data-l="Open tasks" class="num">${S.tasks.filter((t) => !t.done && t.owner_id === u.id).length}</td>${admin ? `<td data-l="Last login" class="muted">${u.must_change ? "Has not set a password" : u.last_login ? ago(u.last_login) : "Not yet"}</td><td class="num">${u.id !== S.me.id ? act("member", u.id, "Edit", "btn small") : ""}</td>` : ""}</tr>`))}</div>`;
};
const subnav = (list) => `<div class="subnav">${list.map(([h, l, on]) => `<a href="#${h}" ${on ? 'aria-current="page"' : ""}>${l}</a>`).join("")}</div>`;

// ---------- settings ----------
let extra = {}; // the lists that are read only when their page is open
async function fetchExtra(key, route) {
  if (extra.key === key) return;
  extra = { key, rows: null };
  try { const r = await api(route); if (extra.key === key) extra.rows = r.rows || r.sessions; } catch (e) { if (extra.key === key) extra.error = e.message; }
  if (location.hash.startsWith("#settings")) C.hooks.render();
}
const waiting = () => `<p class="none pad">${esc(extra.error || "Loading…")}</p>`;
const refetch = () => { extra = {}; };
C.hooks.refetch = refetch;
let logUser = "", logItem = "";
screens.Settings = (tab = "account") => {
  const { S } = C, pages = [["account", "My account"], ...(can("settings") ? [["business", "Business details"]] : []), ...(can("audit") ? [["log", "Activity log"]] : []), ...(can("bin") ? [["bin", "Recycle bin"]] : [])];
  if (!pages.some((p) => p[0] === tab)) tab = "account";
  const page = {
    account() {
      if (!ui.demo) fetchExtra("sessions", "sessions");
      return `<div class="narrow">${box("Profile", "", `<form class="grid" data-form="profile">${field("Name", "name", S.me.name, 'required maxlength="80"')}${field("Email", "", S.me.email, "disabled")}<p class="wide muted">Role: ${esc(roleName(S.me.role))}${S.me.clusters.length ? `. Clusters: ${S.me.clusters.map((c) => esc(by("clusters", c)?.name || "")).filter(Boolean).join(", ")}` : ""}. An admin can change your role and clusters.</p><p class="error wide" role="alert"></p><div class="actions wide"><button class="btn primary">Save name</button></div></form>`)}
        ${box("Password", "Changing it logs out your other devices", act("password", "", "Change password", "btn", "key"))}
        ${box("Where you are logged in", "", extra.key === "sessions" && extra.rows ? `<ul class="list bare">${extra.rows.map((s) => `<li class="line"><div class="grow"><b>${esc(s.device)}</b><p>Since ${s.at ? stamp(s.at) : "before the last update"}</p></div>${s.current ? '<span class="muted">This device</span>' : act("endSession", s.id, "Log out", "btn small")}</li>`).join("")}</ul>` : waiting(), "", extra.rows?.length > 1 ? act("endSession", "others", "Log out all others", "btn small") : "")}
        ${box("Log out", "", act("logout", "", "Log out of this device", "btn", "out"))}</div>`;
    },
    business: () => { const b = S.business; return `<div class="narrow">${box("Business details", "Printed on your invoices", `<form class="grid" data-form="business">${field("Business name", "name", b.name, 'maxlength="120"', "wide")}${area("Address", "address", b.address)}${field("Phone", "phone", b.phone)}${field("Email", "email", b.email)}${field("GSTIN, if registered", "gstin", b.gstin, 'maxlength="20"')}${field("Usual GST %", "gst", b.gst || 0, 'type="number" min="0" max="40" step="1"')}${field("Invoice number starts with", "prefix", b.prefix, 'maxlength="10" placeholder="INV"')}${area("Payment details, such as UPI or bank account", "bank", b.bank)}${area("Terms", "terms", b.terms)}<p class="wide muted">Leave GST at 0 if you are not registered. Ask your accountant what your invoices must show.</p><p class="error wide" role="alert"></p><div class="actions wide"><button class="btn primary">Save details</button></div></form>`)}</div>`; },
    log() {
      if (!ui.demo) fetchExtra(`log:${logUser}:${logItem}`, `audit?user=${logUser}&item=${logItem}`);
      const kinds = ["Client", "Deal", "Project", "Task", "Milestone", "Invoice", "Payment", "Cluster", "Role", "Member", "Password", "Settings", "Backup"];
      return `<div class="tools"><div class="row"><select class="filter" data-log="user" aria-label="Member">${opts(S.users.map((u) => [u.id, u.name]), logUser, "Everyone")}</select><select class="filter" data-log="item" aria-label="Record">${opts(kinds, logItem, "All records")}</select></div></div>
        <div class="panel flush">${extra.rows ? (extra.rows.length ? table(["When", "Who", "What", "Details"], extra.rows.map((r) => `<tr><td class="nowrap muted">${stamp(r.at)}</td><td data-l="Who"><span class="who tight">${face(r.user_id)}${esc(C.uname(r.user_id))}</span></td><td data-l="What">${esc(r.item)} ${esc(r.action)}${r.label ? `<p>${esc(r.label)}</p>` : ""}</td><td data-l="Details" class="wrap">${esc(r.detail) || '<span class="muted">–</span>'}</td></tr>`)) + (extra.more !== false && extra.rows.length % 100 === 0 ? `<div class="more">${act("moreLog", "", "Show older")}</div>` : "") : blank("search", "Nothing here", "No activity matches these filters.")) : waiting()}</div>`;
    },
    bin() {
      if (!ui.demo) fetchExtra("bin", "bin");
      return `<p class="lead">Deleted clients, deals, projects and tasks stay here and can be brought back.</p><div class="panel flush">${extra.key === "bin" && extra.rows ? (extra.rows.length ? `<ul class="list bare inset">${extra.rows.map((r) => `<li class="line"><div class="grow"><b>${esc(r.label)}</b><p>${esc(r.item)} · deleted ${ago(r.at)}${r.by ? ` by ${esc(C.uname(r.by))}` : ""}</p></div>${act("restore", `${r.table}/${r.id}`, "Restore", "btn small", "undo")}</li>`).join("")}</ul>` : blank("check", "The recycle bin is empty", "Anything you delete will show here.")) : waiting()}</div>`;
    },
  }[tab]();
  return head("Settings", "") + subnav(pages.map(([k, l]) => [`settings/${k}`, l, k === tab])) + page;
};
export const setLog = (k, v) => { if (k === "user") logUser = v; else logItem = v; C.hooks.render(); };
// Forms that sit on a page and not in a panel.
export const pageForms = {
  async profile(f) { await api("profile", "PATCH", { name: f.name }); await C.load(); toast("Name saved"); },
  async business(f) { await api("settings/business", "PATCH", { ...f, gst: Number(f.gst) || 0 }); await C.load(); toast("Business details saved"); },
};

Object.assign(acts, {
  member(id) {
    const { S } = C, u = id ? by("users", id) : { clusters: [] }; if (id && u.id === S.me.id) return;
    show(id ? `Edit ${u.name}` : "Add member", field("Name *", "name", u.name, 'required maxlength="80"') + (id ? field("Email", "", u.email, "disabled") : field("Email *", "email", "", 'type="email" required autocomplete="off"')) + select("Role", "role", S.roles.map((r) => [r.key, r.name]), u.role || "member", null, "data-rolepick") + (id ? select("Can log in", "active", [[1, "Yes"], [0, "No, remove access"]], u.active) : "") + '<p class="wide muted" data-rolenote></p>' +
      checks("Clusters", "clusters", clusterList(), u.clusters, 'Used by roles that work on "Own clusters".') + field(id ? "New temporary password (leave empty to keep)" : "Temporary password *", "password", "", `type="text" minlength="8" autocomplete="off" ${id ? "" : "required"}`, "wide") + '<p class="wide muted">They must choose their own password when they first log in.</p>', { label: id ? "Save" : "Add member", async run(f, form) {
      const body = { ...f, clusters: new FormData(form).getAll("clusters").map(Number) };
      if (id) await api("users/" + id, "PATCH", { ...body, active: Number(f.active) }); else await api("users", "POST", body);
      await saved(id ? "Member saved" : "Member added");
    } });
    roleNote();
  },
  role(id) {
    const r = id ? by("roles", id) : { perms: null }, p = r.perms || Object.fromEntries([...MODULES.map(([k]) => [k, { view: "none", edit: "none", remove: 0 }]), ...FLAGS.map(([k]) => [k, 0])]);
    show(id ? `Edit role: ${r.name}` : "New role", field("Role name *", "name", r.name, 'required maxlength="40"') + field("Description", "description", r.description, 'maxlength="200"') +
      `<div class="wide">${table(["Area", "Can see", "Can change", "Can delete"], MODULES.map(([k, l]) => `<tr><td><b>${l}</b></td><td><select name="${k}.view" aria-label="${l}: can see">${opts(LEVELS, p[k].view)}</select></td><td><select name="${k}.edit" aria-label="${l}: can change">${opts(LEVELS, p[k].edit)}</select></td><td><input type="checkbox" name="${k}.remove" ${p[k].remove ? "checked" : ""} aria-label="${l}: can delete"></td></tr>`), "plain matrix")}</div>
      <fieldset class="wide flags"><legend>Also allow</legend>${FLAGS.map(([k, l, n]) => `<label><input type="checkbox" name="${k}" ${p[k] ? "checked" : ""}><span>${l}<small>${n}</small></span></label>`).join("")}</fieldset><p class="wide muted">Nobody can change what they cannot see. Invoices also need "See amounts". Only the Admin role can manage members, roles and backups.</p>`, { extra: id && !r.builtin ? C.del("roles", r) : "", async run(f) {
      const perms = Object.fromEntries([...MODULES.map(([k]) => [k, { view: f[k + ".view"], edit: f[k + ".edit"], remove: !!f[k + ".remove"] }]), ...FLAGS.map(([k]) => [k, !!f[k]])]), body = { name: f.name, description: f.description, perms };
      if (id) await api("roles/" + id, "PATCH", { ...body, rev: by("roles", id).rev }); else await api("roles", "POST", body);
      await saved("Role saved");
    } }, "wide-dlg");
  },
  password: () => show("Change my password", passwordFields(), { async run(f) { check(f); await api("password", "POST", { current: f.current, password: f.password }); refetch(); C.dlg.close(); toast("Password changed"); } }),
  async endSession(id) { await api("sessions/end", "POST", { id }); refetch(); C.hooks.render(); toast("Logged out there"); },
  async restore(key) { const [t, id] = key.split("/"); await api("bin/restore", "POST", { table: t, id: Number(id) }); refetch(); await C.load(); toast("Restored"); },
  async moreLog() { const r = await api(`audit?user=${logUser}&item=${logItem}&before=${extra.rows.at(-1).id}`); extra.rows.push(...r.rows); extra.more = r.rows.length === 100; C.hooks.render(); },
});
export const passwordFields = () => field("Current password", "current", "", 'type="password" required autocomplete="current-password"', "wide") + field("New password (8 or more characters)", "password", "", 'type="password" minlength="8" required autocomplete="new-password"', "wide") + field("New password again", "again", "", 'type="password" minlength="8" required autocomplete="new-password"', "wide");
export const check = (f) => { if (f.password !== f.again) throw new Error("The two new passwords are not the same"); };
export function roleNote() { const s = C.$("[data-rolepick]", C.dlg), n = C.$("[data-rolenote]", C.dlg); if (s && n) n.textContent = C.S.roles.find((r) => r.key === s.value)?.description || ""; }
