// Free online database (Turso), over its documented HTTP API. No packages.
// The server works on a fast in-memory copy. A change counts as saved only after Turso has committed it.
export const TABLES = ["users", "sessions", "companies", "deals", "activities", "projects", "tasks",
  "roles", "clusters", "milestones", "comments", "invoices", "payments", "settings", "audit", "notifications"];
export class Conflict extends Error {}

const encode = (v) => v === null || v === undefined ? { type: "null" }
  : typeof v === "number" ? (Number.isInteger(v) ? { type: "integer", value: String(v) } : { type: "float", value: v })
  : { type: "text", value: String(v) };
const decode = (c) => (c.type === "null" ? null : c.type === "integer" || c.type === "float" ? Number(c.value) : c.value);

export function connect(url, token) {
  const base = url.trim().replace(/^libsql:/, "https:").replace(/\/+$/, "");
  let version = -1;

  async function send(stmts, baton, close) {
    const requests = stmts.map(([sql, args = []]) => ({ type: "execute", stmt: { sql, args: args.map(encode) } }));
    if (close) requests.push({ type: "close" });
    const r = await fetch(base + "/v2/pipeline", { method: "POST", signal: AbortSignal.timeout(10_000),
      headers: { Authorization: "Bearer " + token.trim(), "Content-Type": "application/json" }, body: JSON.stringify({ ...(baton ? { baton } : {}), requests }) });
    if (!r.ok) throw new Error(`Turso answered ${r.status}${r.status === 401 || r.status === 403 ? ": check TURSO_TOKEN" : r.status === 404 ? ": check TURSO_URL" : ""}`);
    const d = await r.json();
    const results = d.results.slice(0, stmts.length).map((x) => {
      if (x.type !== "ok") return { error: x.error?.message || "Database error" };
      const q = x.response.result;
      return { changes: q.affected_row_count, id: Number(q.last_insert_rowid), rows: q.rows.map((row) => Object.fromEntries(row.map((c, i) => [q.cols[i].name, decode(c)]))) };
    });
    return { baton: d.baton, results };
  }
  const check = (results) => { const bad = results.find((x) => x.error); if (bad) throw new Error(bad.error); return results; };

  return {
    async init(schema, columns = []) {
      check((await send([...schema.map((s) => [s]), ["CREATE TABLE IF NOT EXISTS crm_version(id INTEGER PRIMARY KEY, v INTEGER NOT NULL)"], ["INSERT OR IGNORE INTO crm_version VALUES(1,0)"]], null, true)).results);
      // Add the columns an older database does not have yet. Nothing is removed or rewritten.
      if (!columns.length) return;
      const has = (await send(columns.map(([t, c]) => [`SELECT ${c} FROM ${t} LIMIT 1`]), null, true)).results;
      const missing = columns.filter((_, i) => { if (has[i].error && !/no such column/i.test(has[i].error)) throw new Error(has[i].error); return has[i].error; });
      if (!missing.length) return;
      const bad = (await send(missing.map(([t, c, type]) => [`ALTER TABLE ${t} ADD COLUMN ${c} ${type}`]), null, true)).results.find((x) => x.error && !/duplicate column/i.test(x.error));
      if (bad) throw new Error(bad.error);
    },
    // Read everything as one consistent snapshot.
    async pull() {
      const r = check((await send([["BEGIN"], ["SELECT v FROM crm_version WHERE id=1"], ...TABLES.map((t) => [`SELECT * FROM ${t}`]), ["COMMIT"]], null, true)).results);
      version = r[1].rows[0].v;
      return Object.fromEntries(TABLES.map((t, i) => [t, r[i + 2].rows]));
    },
    async changed() { return check((await send([["SELECT v FROM crm_version WHERE id=1"]], null, true)).results)[0].rows[0].v !== version; },
    // Save one change completely or not at all. The version check stops two servers overwriting each other.
    async push(writes) {
      const { baton, results } = await send([["BEGIN IMMEDIATE"], ["UPDATE crm_version SET v=v+1 WHERE id=1 AND v=?", [version]], ...writes.map((w) => [w.sql, w.args])]);
      const bad = results.find((x) => x.error);
      const stale = !bad && (results[1].changes !== 1 || writes.some((w, i) => w.id != null && results[i + 2].id !== w.id));
      if (bad || stale) {
        await send([["ROLLBACK"]], baton, true).catch(() => {});
        throw bad ? new Error(bad.error) : new Conflict("Data changed on another server");
      }
      check((await send([["COMMIT"]], baton, true)).results);
      version++;
    },
  };
}
