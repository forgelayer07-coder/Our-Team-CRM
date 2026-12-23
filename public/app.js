// ForgeLayer Team CRM: start here. Page frame, navigation, search and events. The screens are in the other files.
import * as C from "/core.js";
import { move, stageFields } from "/sales.js";
import { setTask } from "/work.js";
import { sumItems } from "/billing.js";
import "/reports.js";
import { check, pageForms, passwordFields, roleNote, setLog } from "/admin.js";
import { imp, importStep, openFile, pickSheet } from "/importer.js";
import { guess } from "/sheet.js";
import { sampleState } from "/sample.js";
const { $, act, acts, ago, api, app, by, can, cmd, cname, dlg, esc, face, field, hooks, icon, load, saved, screens, setState, show, toast, today, ui, uname } = C;

// ---------- pages ----------
const NAV = [["Sales", ["Today", "Calendar", "Pipeline", "Clients"]], ["Delivery", ["Clusters", "Projects", "Tasks", "Invoices"]], ["Company", ["Reports", "Team", "Settings"]]];
const ALLOWED = { Pipeline: () => can("sales"), Clients: () => can("sales"), Projects: () => can("projects"), Tasks: () => can("tasks"), Invoices: () => can("billing"), Reports: () => can("reports") && can("sales") };
const pages = () => NAV.flatMap((g) => g[1]).filter((p) => !ALLOWED[p] || ALLOWED[p]());
function route() {
  const [name, arg] = location.hash.slice(1).split("/"), list = pages();
  if (name === "project" && can("projects")) return { page: "Projects", draw: () => screens.project(arg) };
  if (name === "cluster") return { page: "Clusters", draw: () => screens.cluster(arg) };
  const page = list.find((p) => p.toLowerCase() === name) || "Today";
  return { page, draw: () => screens[page](arg || undefined) };
}
const navBtn = (x, on, n) => `<button type="button" data-view="${x}" ${x === on ? 'aria-current="page"' : ""}>${icon(x)}<span>${x}</span>${x === "Today" && n ? `<b class="count" aria-label="${n} due">${n}</b>` : ""}</button>`;
const bell = () => { const n = C.S.notifications.filter((x) => !x.seen).length; return `<button type="button" class="iconbtn bell" data-act="notices" aria-label="Notifications${n ? `, ${n} new` : ""}" title="Notifications">${icon("bell")}${n ? `<b>${n > 9 ? "9+" : n}</b>` : ""}</button>`; };
function render() {
  const { S } = C; if (!S) return;
  const { page, draw } = route(), a = document.activeElement, keep = a?.dataset?.filter, pos = keep === "q" ? a.selectionStart : 0, left = $(".board")?.scrollLeft, t = today(), list = pages(), said = $("main .say textarea")?.value, typing = a?.matches?.("main .say textarea");
  const n = S.deals.filter((d) => C.isOpen(d) && d.owner_id === S.me.id && d.next_date <= t).length + S.tasks.filter((x) => !x.done && x.owner_id === S.me.id && x.due && x.due <= t).length;
  const quick = ["Today", "Pipeline", "Projects", "Tasks", "Clients", "Invoices", "Calendar"].filter((p) => list.includes(p)).slice(0, 4);
  app.innerHTML = `<div class="shell"><nav aria-label="Main"><div class="brand"><img src="/icon.svg" alt=""><span>ForgeLayer</span>${bell()}</div>
    <button type="button" class="jump" data-act="search">${icon("search")}<span>Search</span><kbd>Ctrl K</kbd></button>
    <div class="nav">${NAV.map(([g, l]) => { const l2 = l.filter((x) => list.includes(x)); return l2.length ? `<p>${g}</p>${l2.map((x) => navBtn(x, page, n)).join("")}` : ""; }).join("")}</div>
    <div class="phonenav">${quick.map((x) => navBtn(x, page, n)).join("")}<button type="button" data-act="menu" ${quick.includes(page) ? "" : 'aria-current="page"'}>${icon("More")}<span>More</span></button></div>
    <div class="foot"><a class="me" href="#settings/account" title="My account">${face(S.me.id)}<div><b>${esc(S.me.name)}</b><small>${esc(C.roleName(S.me.role))}</small></div></a><button type="button" class="iconbtn" data-act="theme" aria-label="Switch light or dark mode" title="Light or dark mode">${icon("sun")}</button><button type="button" class="iconbtn" data-act="logout" aria-label="Log out" title="Log out">${icon("out")}</button></div></nav>
    <main>${ui.demo ? `<div class="demo"><span><b>Sample data.</b> Nothing is saved<i class="wideonly">, and these clients and numbers are made up</i>.</span>${act("exitPreview", "", "Exit preview", "btn small")}</div>` : ""}<div class="phonebar"><img src="/icon.svg" alt=""><b>ForgeLayer</b><button type="button" class="iconbtn" data-act="search" aria-label="Search">${icon("search")}</button>${bell()}</div>${draw()}</main></div>`;
  document.title = `${page} · ForgeLayer CRM`;
  if (left && $(".board")) $(".board").scrollLeft = left;
  if (said) { const e = $("main .say textarea"); if (e) { e.value = said; if (typing) e.focus(); } }
  if (keep) { const e = $(`[data-filter="${keep}"]`); e?.focus(); if (keep === "q") e?.setSelectionRange(pos, pos); }
}
hooks.render = render;

Object.assign(acts, {
  close: () => dlg.close(),
  search: () => openSearch(),
  theme() { const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = t; try { localStorage.setItem("theme", t); } catch { /* private mode */ } },
  preview() { Object.assign(ui, { demo: true, who: "", cluster: "", client: "all", q: "" }); hooks.refetch(); setState(sampleState(C.S.me, C.S)); render(); scrollTo(0, 0); },
  async exitPreview() { Object.assign(ui, { demo: false, who: "", cluster: "" }); hooks.refetch(); setState(await api("state")); render(); },
  async logout() { ui.demo = false; await api("logout", "POST", {}); dlg.close(); setState(null); hooks.refetch(); location.hash = ""; await boot(); },
  menu() { show("Menu", `<div class="menu">${pages().map((x) => navBtn(x, route().page)).join("")}<hr><button type="button" data-act="theme">${icon("sun")}<span>Light or dark mode</span></button><button type="button" data-act="logout">${icon("out")}<span>Log out</span></button></div>`); },
  notices() {
    const l = C.S.notifications;
    show("Notifications", l.length ? `${l.some((x) => !x.seen) ? `<div class="actions top">${act("seen", "", "Mark all as read", "btn small")}</div>` : ""}<ul class="notes">${l.map((x) => `<li class="${x.seen ? "" : "new"}"><button type="button" data-act="notice" data-id="${x.id}"><span>${esc(x.text)}</span><small>${ago(x.at)}</small></button></li>`).join("")}</ul>` : `<p class="none">Nothing yet. You will be told when someone gives you work, mentions you or comments on your project.</p>`);
  },
  async seen() { await api("notifications/seen", "POST", {}); await load(); acts.notices(); },
  async notice(id) {
    const x = C.S.notifications.find((n) => n.id === Number(id)), [kind, to] = x.link.split("/");
    if (!x.seen && !ui.demo) { await api("notifications/seen", "POST", { id: x.id }); await load(); }
    dlg.close();
    if (kind === "project") location.hash = x.link; else acts[kind]?.(to);
  },
  async del(key, btn) {
    if (!btn.dataset.sure) { btn.dataset.sure = 1; btn.textContent = "Click again to delete"; return; }
    await api(key, "DELETE", {});
    if (key.startsWith("projects/") && location.hash.startsWith("#project/")) location.hash = "projects";
    await saved(key.startsWith("payments") || key.startsWith("comments") || key.startsWith("milestones") ? "Deleted" : can("bin") && /^(companies|deals|projects|tasks)/.test(key) ? "Moved to the recycle bin" : "Deleted");
  },
});

// ---------- search (Ctrl K) ----------
let hits = [], at = 0;
function openSearch() {
  if (!C.S || dlg.open) return;
  cmd.innerHTML = `<div class="cmdin">${icon("search")}<input type="text" placeholder="Search clients, deals, projects, or type a command" aria-label="Search" autocomplete="off" role="combobox" aria-expanded="true" aria-controls="hits"><kbd>Esc</kbd></div><ul id="hits" role="listbox"></ul>`;
  cmd.showModal(); find("");
}
function find(text) {
  const { S } = C, t = text.trim().toLowerCase(), has = (...v) => v.join(" ").toLowerCase().includes(t), go = (h) => () => { location.hash = h; }, sell = can("sales", "edit");
  const cmds = [...(sell ? [["plus", "New client", "Create", () => acts.intake()]] : []), ...(sell && can("exchange") ? [["up", "Import clients from Excel", "Create", () => acts.importer()]] : []), ...(can("tasks", "edit") ? [["plus", "New task", "Create", () => acts.editTask()]] : []), ...(can("projects", "edit") && S.companies.length ? [["plus", "New project", "Create", () => acts.project()]] : []), ...(can("billing", "edit") ? [["plus", "New invoice", "Create", () => acts.newInvoice()]] : []),
    ...pages().map((v) => [v, `Go to ${v}`, "Page", go(v.toLowerCase())]), ["sun", "Switch light or dark mode", "Setting", acts.theme], ["out", "Log out", "Account", () => guard(acts.logout())]].filter((c) => has(c[1]));
  hits = t ? [...S.companies.filter((c) => !c.limited && has(c.name, c.contact, c.phone, c.city)).slice(0, 6).map((c) => ["Clients", c.name, [c.contact, c.phone].filter(Boolean).join(" · ") || "Client", () => acts.company(c.id)]), ...S.deals.filter((d) => has(d.title, d.need)).slice(0, 5).map((d) => ["deal", d.title, cname(d.company_id), () => acts.deal(d.id)]), ...S.projects.filter((p) => !p.limited && has(p.name)).slice(0, 5).map((p) => ["Projects", p.name, cname(p.company_id), go("project/" + p.id)]),
    ...S.clusters.filter((c) => has(c.name)).slice(0, 3).map((c) => [c.icon, c.name, "Cluster", go("cluster/" + c.id)]), ...S.invoices.filter((i) => has(i.number, by("projects", i.project_id)?.name)).slice(0, 4).map((i) => ["Invoices", i.number, by("projects", i.project_id)?.name || "", () => acts.invoice(i.id)]), ...S.tasks.filter((x) => !x.done && has(x.title)).slice(0, 5).map((x) => ["Tasks", x.title, uname(x.owner_id), () => acts.task(x.id)]), ...cmds] : cmds;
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
const guard = (p) => Promise.resolve(p).catch((e) => { const x = dlg.open && $(".error", dlg); if (x) x.textContent = e.message; else { if (C.S) render(); toast(e.message); } });
document.addEventListener("click", (e) => {
  const el = e.target, v = el.closest("[data-view]"), t = el.closest("[data-tab]"), s = el.closest("[data-sort]");
  if (v) { ui.q = ""; ui.shown = 50; dlg.close(); const h = v.dataset.view.toLowerCase(); if (location.hash === "#" + h) render(); else location.hash = h; return; }
  if (t) { const [k, x] = t.dataset.tab.split(":"); ui[k] = x; ui.shown = 50; return render(); }
  if (s) { const k = s.dataset.sort; ui.sort = { key: k, dir: ui.sort.key === k ? -ui.sort.dir : k === "value" || k === "recent" ? -1 : 1 }; return render(); }
  if (el === dlg && !$("form", dlg)) return dlg.close(); // click outside a panel closes it; forms stay
  const b = el.closest("[data-act]");
  if (b && !b.disabled && !(b.matches("tr") && (el.closest("a") || String(getSelection())))) guard((async () => acts[b.dataset.act](b.dataset.id, b))());
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target, f = Object.fromEntries(new FormData(form)), b = $("button:not([type=button])", form), err = $(".error", form), d = form.dataset;
  if (b.disabled) return;
  b.disabled = true; err.textContent = "";
  try {
    if (d.auth) { if (d.auth === "password") check(f); await api(d.auth, "POST", { ...f, keep: d.auth === "login" ? "keep" in f : undefined }); hooks.refetch(); await boot(); }
    else if (d.comment) { const [kind, id] = d.comment.split(":"); await api("comments", "POST", { [kind + "_id"]: Number(id), text: f.text }); form.reset(); await load(); if (kind === "task") acts.task(id); toast("Comment added"); }
    else if (d.form) await pageForms[d.form](f);
    else await C.submitForm(f, form);
  } catch (x) { err.textContent = x.message; }
  b.disabled = false;
});
document.addEventListener("input", (e) => {
  const d = e.target.dataset;
  if (d.filter === "q") { ui.q = e.target.value; ui.shown = 50; render(); } else if (d.def) imp.def[d.def] = e.target.value;
  else if (["qty", "rate", "gst"].includes(e.target.name)) sumItems();
});
document.addEventListener("change", (e) => {
  const d = e.target.dataset, v = e.target.value;
  if (d.filter === "who" || d.filter === "cluster") { ui[d.filter] = v; ui.shown = 50; render(); }
  else if (d.log) setLog(d.log, v);
  else if ("stagepick" in d) stageFields();
  else if ("rolepick" in d) roleNote();
  else if (d.move) guard(move(d.move, v));
  else if (d.tstatus) guard(setTask(d.tstatus, { status: v }, `Moved to ${v}`).then(() => dlg.open && acts.task(d.tstatus)));
  else if (d.done) guard(setTask(d.done, { done: e.target.checked ? 1 : 0 }, e.target.checked ? "Task done" : "Task reopened"));
  else if (d.stone) guard((async () => { await api("milestones/" + d.stone, "PATCH", { done: e.target.checked ? 1 : 0, rev: C.S.milestones.find((m) => m.id === Number(d.stone)).rev }); await load(); toast("Milestone saved"); })());
  else if ("file" in d) { if (e.target.files[0]) openFile(e.target.files[0]); }
  else if ("sheet" in d) { pickSheet(Number(v)); importStep(); }
  else if ("headrow" in d) { const s = imp.sheets[imp.i], row = Math.min(s.rows.length, Math.max(1, Number(v) || 1)) - 1; imp.at = row; imp.map = guess(s.rows.slice(row, row + 1)).map; importStep(); }
  else if ("deals" in d) { imp.def.deals = e.target.checked; importStep(); }
  else if (d.map) { if (v === "") delete imp.map[d.map]; else imp.map[d.map] = Number(v); const y = $(".dbody", dlg).scrollTop; importStep(); $(".dbody", dlg).scrollTop = y; $(`[data-map="${d.map}"]`, dlg).focus({ preventScroll: true }); }
});
dlg.addEventListener("close", render);
dlg.addEventListener("cancel", (e) => { if (ui.busy) e.preventDefault(); });
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (cmd.open) cmd.close(); else openSearch(); }
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && e.target.matches?.("textarea")) e.target.form?.requestSubmit();
});
const tipBox = $("#tip");
const showTip = (e) => { const m = e.target.closest?.("[data-tip]"); if (!m) { tipBox.hidden = true; return; } const r = m.getBoundingClientRect(), x = e.clientX || r.left + r.width / 2, y = e.clientY || r.top; tipBox.textContent = m.dataset.tip; tipBox.hidden = false; tipBox.style.left = Math.max(8, Math.min(x + 12, innerWidth - tipBox.offsetWidth - 8)) + "px"; tipBox.style.top = Math.max(8, y - tipBox.offsetHeight - 10) + "px"; };
document.addEventListener("pointermove", showTip); document.addEventListener("focusin", showTip);
document.addEventListener("scroll", () => { tipBox.hidden = true; }, true);
// Drag cards between columns: "deal:5" onto "deal:Met", or "task:5" onto "task:Review".
let dragging = null;
const unmark = (x) => document.querySelectorAll(".over").forEach((o) => o !== x && o.classList.remove("over"));
const target = (e) => { const c = dragging && e.target.closest?.("[data-drop]"); return c && c.dataset.drop.split(":")[0] === dragging.split(":")[0] ? c : null; };
document.addEventListener("dragstart", (e) => { dragging = e.target.dataset?.drag || null; });
document.addEventListener("dragend", () => { dragging = null; unmark(); });
document.addEventListener("dragover", (e) => { const c = e.target.closest?.("[data-dropzone]") || target(e); if (!c) { unmark(); if (dlg.open) e.preventDefault(); return; } e.preventDefault(); unmark(c); c.classList.add("over"); });
document.addEventListener("drop", (e) => {
  const c = target(e);
  if (e.target.closest?.("[data-dropzone]")) { e.preventDefault(); unmark(); if (e.dataTransfer.files[0]) openFile(e.dataTransfer.files[0]); }
  else if (c) { e.preventDefault(); const [kind, id] = dragging.split(":"), to = c.dataset.drop.slice(kind.length + 1); guard(kind === "deal" ? move(id, to) : by("tasks", id)?.status === to ? null : setTask(id, { status: to }, `Moved to ${to}`)); }
  else if (dlg.open) e.preventDefault();
});
let narrow = innerWidth < 820;
addEventListener("resize", () => { if (narrow !== innerWidth < 820) { narrow = !narrow; if (!dlg.open && !cmd.open) render(); } });
addEventListener("hashchange", () => { hooks.refetch(); render(); scrollTo(0, 0); });
// Pick up teammates' changes, but never while someone is typing, dragging or choosing.
setInterval(() => { if (C.S && !ui.demo && !dlg.open && !cmd.open && !dragging && !document.hidden && !document.activeElement?.matches("select,textarea,main input:not([type=checkbox])")) { const v = C.S.v; api("state?v=" + encodeURIComponent(v)).then((s) => { if (!s.same && C.S?.v === v && !dlg.open) { setState(s); render(); } }).catch(() => {}); } }, 20000);

// ---------- log in ----------
async function boot() {
  const s = await api("session");
  if (s.user && !s.user.must_change) { setState(null); return load(); }
  document.title = "Log in · ForgeLayer CRM";
  const page = (title, text, body = "") => { app.innerHTML = `<div class="auth"><div class="login"><img src="/icon.svg" alt=""><h1>${title}</h1><p>${text}</p>${body}</div></div>`; $("input", app)?.focus(); };
  const form = (kind, fields, label) => `<form data-auth="${kind}">${fields}<p class="error" role="alert"></p><button class="btn primary">${label}</button></form>`;
  if (s.user) return page("Choose your password", `Welcome, ${esc(s.user.name)}. Replace the temporary password with one only you know.`, form("password", passwordFields(), "Save and continue") + `<p class="alt">${act("logout", "", "Log out", "link quiet")}</p>`);
  if (s.setup) return !s.local && !s.code ? page("Set up your CRM", "The CRM is not set up yet. Create the first account on the computer that runs it.") : page("Set up your CRM", "Create the first admin account", form("setup", (s.local ? "" : field("Setup code", "code", "", 'required autocomplete="off"')) + field("Your name", "name", "", "required") + field("Email", "email", "", 'type="email" required autocomplete="username"') + field("Password (8 or more characters)", "password", "", 'type="password" required minlength="8" autocomplete="new-password"'), "Create account"));
  page("Welcome back", "Log in to ForgeLayer CRM", form("login", field("Email", "email", "", 'type="email" required autocomplete="username"') + field("Password", "password", "", 'type="password" required autocomplete="current-password"') + '<label class="check"><input type="checkbox" name="keep" checked><span>Keep me logged in on this device</span></label>', "Log in") + '<p class="alt">Forgot your password? Ask your admin to set a new one.</p>');
}
hooks.boot = boot;
boot().catch((e) => { app.innerHTML = `<div class="auth"><div class="login"><img src="/icon.svg" alt=""><h1>CRM not reachable</h1><p>${esc(e.message)}</p><p class="alt"><a href="/">Try again</a></p></div></div>`; });
