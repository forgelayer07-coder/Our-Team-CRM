// Role-based access. This file decides who can see, change and delete each record.
// Nothing here touches the database or the network, so the rules can be read and tested on their own.
export const LEVELS = ["none", "own", "cluster", "all"];
export const MODULES = ["sales", "projects", "tasks", "billing"];
export const FLAGS = ["money", "reports", "exchange", "bin", "audit", "settings"];

const rank = (l) => LEVELS.indexOf(l);
const mod = (view, edit, remove = 0) => ({ view, edit, remove });
const role = (key, name, description, [sales, projects, tasks, billing], flags) => ({ key, name, description,
  perms: { sales, projects, tasks, billing, ...Object.fromEntries(FLAGS.map((f) => [f, flags.includes(f) ? 1 : 0])) } });
const ALL = mod("all", "all", 1), NONE = mod("none", "none");

export const ADMIN = role("admin", "Admin", "Full access, including members, roles and backups.", [ALL, ALL, ALL, ALL], FLAGS).perms;
export const BUILTIN = [
  { key: "admin", name: "Admin", description: "Full access, including members, roles and backups.", perms: ADMIN },
  role("manager", "Cluster manager", "Runs the clusters they are given: clients, projects, tasks and billing in those clusters.", [mod("cluster", "cluster", 1), mod("cluster", "cluster", 1), mod("cluster", "cluster", 1), mod("cluster", "cluster")], ["money", "reports", "exchange", "bin"]),
  role("sales", "Sales", "Own clients and deals. Can follow the projects that come from them.", [mod("own", "own"), mod("own", "none"), mod("own", "own", 1), NONE], ["money", "reports"]),
  role("developer", "Developer", "Projects they work on and their tasks. No client contacts and no amounts.", [NONE, mod("own", "none"), mod("own", "own"), NONE], []),
  role("accounts", "Accounts", "Invoices and payments for every project.", [mod("all", "none"), mod("all", "none"), mod("own", "own"), ALL], ["money", "reports", "exchange"]),
  role("viewer", "Viewer", "Can look at everything except billing, and change nothing.", [mod("all", "none"), mod("all", "none"), mod("all", "none"), NONE], ["money", "reports"]),
  role("member", "Team member", "Works on all clients, projects and tasks. Cannot delete clients or projects.", [mod("all", "all"), mod("all", "all"), mod("all", "all", 1), mod("all", "all")], ["money", "reports", "exchange"]),
];

// Turns whatever was sent or stored into a complete and consistent set of permissions. Anything unknown means no access.
export function cleanPerms(p) {
  const out = {};
  for (const f of FLAGS) out[f] = p?.[f] ? 1 : 0;
  for (const m of MODULES) {
    const view = LEVELS.includes(p?.[m]?.view) ? p[m].view : "none", edit = LEVELS.includes(p?.[m]?.edit) ? p[m].edit : "none";
    out[m] = { view, edit: rank(edit) > rank(view) ? view : edit, remove: 0 }; // nobody changes what they cannot see
    out[m].remove = p?.[m]?.remove && out[m].edit !== "none" ? 1 : 0;
  }
  if (!out.money) out.billing = mod("none", "none");
  return out;
}

const json = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
export const members = (p) => { const l = json(p.members, []); return Array.isArray(l) ? l : []; };

// user: { id, clusters }. all(sql) reads rows. The lookups are read once, when first needed.
export function access(user, perms, all) {
  const me = user.id, mine = new Set(json(user.clusters, []));
  let maps;
  const db = () => maps ??= (() => {
    const companies = new Map(all("SELECT id,cluster_id,created_by FROM companies").map((c) => [c.id, c]));
    const deals = new Map(all("SELECT id,company_id,owner_id,created_by,deleted FROM deals").map((d) => [d.id, d]));
    const projects = new Map(all("SELECT id,company_id,cluster_id,owner_id,created_by,members FROM projects").map((p) => [p.id, { ...p, team: new Set(members(p)) }]));
    const tasks = new Map(all("SELECT id,project_id,owner_id,created_by,deleted FROM tasks").map((t) => [t.id, t]));
    return { companies, deals, projects, tasks, clients: new Set([...deals.values()].filter((d) => !d.deleted && (d.owner_id === me || d.created_by === me)).map((d) => d.company_id)),
      work: new Set([...tasks.values()].filter((t) => !t.deleted && t.owner_id === me).map((t) => t.project_id)) };
  })();
  const direct = (r) => r.owner_id === me || r.created_by === me;
  const inTeam = (id) => { const p = db().projects.get(id); return !!p && (direct(p) || p.team.has(me)); };
  const projectCluster = (id) => { const p = db().projects.get(id); return p && (p.cluster_id ?? db().companies.get(p.company_id)?.cluster_id); };
  const ownProject = (id) => inTeam(id) || db().work.has(id);

  // For each table: its module, whether the record is my own, and its cluster.
  const RULES = {
    companies: (r) => ["sales", () => r.created_by === me || db().clients.has(r.id), () => r.cluster_id],
    deals: (r) => ["sales", () => direct(r), () => db().companies.get(r.company_id)?.cluster_id],
    activities: (r) => RULES.deals(db().deals.get(r.deal_id) || {}),
    projects: (r) => ["projects", () => ownProject(r.id), () => projectCluster(r.id)],
    milestones: (r) => RULES.projects({ id: r.project_id }),
    tasks: (r) => ["tasks", () => direct(r) || (r.project_id != null && inTeam(r.project_id)), () => (r.project_id == null ? null : projectCluster(r.project_id))],
    comments: (r) => (r.task_id != null ? RULES.tasks(db().tasks.get(r.task_id) || {}) : RULES.projects({ id: r.project_id })),
    invoices: (r) => ["billing", () => ownProject(r.project_id), () => projectCluster(r.project_id)],
    payments: (r) => RULES.invoices(r),
  };
  const allowed = (level, own, cluster) => level === "all" || (level === "cluster" && (mine.has(cluster()) || own())) || (level === "own" && own());
  const check = (kind) => (table, row) => { const [m, own, cluster] = RULES[table](row); return allowed(perms[m][kind], own, cluster); };
  const see = check("view"), change = check("edit");
  const edit = (table, row) => see(table, row) && change(table, row);
  return { perms, see, edit, remove: (table, row) => edit(table, row) && !!perms[RULES[table](row)[0]].remove };
}
