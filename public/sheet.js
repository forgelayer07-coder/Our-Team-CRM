// Reads .xlsx and .csv files in the browser, and works out what each column means. No packages.
const utf = new TextDecoder();
async function unzip(buf) {
  const v = new DataView(buf), u = new Uint8Array(buf);
  let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("This is not a valid Excel file. Save it as .xlsx and try again.");
  const files = new Map(); let p = v.getUint32(e + 16, true), total = 0;
  for (let i = v.getUint16(e + 10, true); i > 0; i--) {
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), size = v.getUint32(p + 24, true);
    const nl = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true), name = utf.decode(u.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (!/\.(xml|rels)$/.test(name)) continue;
    if ((total += size) > 60e6) throw new Error("This Excel file is too large. Split it into smaller files.");
    files.set(name.replace(/^\//, ""), async () => {
      const s = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = u.subarray(s, s + csize);
      return utf.decode(method === 0 ? raw : await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
    });
  }
  return async (name) => (files.has(name) ? files.get(name)() : null);
}
const ent = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => (h ? String.fromCodePoint(parseInt(h, 16)) : d ? String.fromCodePoint(+d) : { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" }[n] ?? m));
const attr = (tag, n) => { const m = tag.match(new RegExp(`(?:^|\\s)${n}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)); return m ? ent(m[1] ?? m[2]) : ""; };
const each = (xml, name) => xml.matchAll(new RegExp(`<(?:\\w+:)?${name}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}>)`, "g"));
const words = (xml) => [...each(xml.replace(/<(?:\w+:)?rPh[\s>][\s\S]*?<\/(?:\w+:)?rPh>/g, ""), "t")].map((m) => ent(m[2] || "")).join("");
const col = (r) => { let n = 0; for (const c of r.match(/^[A-Z]+/)?.[0] || "") n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };

// Returns [{ name, rows: [[text, ...], ...] }]. Numbers and dates come back as plain numbers in text form.
export async function readXlsx(buf) {
  const get = await unzip(buf), book = await get("xl/workbook.xml");
  if (!book) throw new Error("This is not a valid Excel file. Save it as .xlsx and try again.");
  const rels = new Map([...(await get("xl/_rels/workbook.xml.rels") || "").matchAll(/<(?:\w+:)?Relationship\s([^>]*)>/g)].map((m) => [attr(m[1], "Id"), attr(m[1], "Target")]));
  const shared = [...each((await get("xl/sharedStrings.xml")) || "", "si")].map((m) => words(m[2] || ""));
  const date1904 = /date1904\s*=\s*"(1|true)"/.test(book), out = [];
  for (const m of book.matchAll(/<(?:\w+:)?sheet\s([^>]*)>/g)) {
    if (/hidden/i.test(attr(m[1], "state"))) continue;
    const t = (rels.get(attr(m[1], "\\w+:id")) || "").replace(/^\/?(xl\/)?/, "xl/"), xml = await get(t);
    if (!xml) continue;
    const rows = [];
    for (const r of each(xml, "row")) {
      const row = [], no = Number(attr(r[1] || "", "r")) || rows.length + 1; let i = -1;
      if (no > 5001) { if (/<(?:\w+:)?(v|t)[\s>]/.test(r[2] || "")) throw new Error("This sheet has more than 5,000 rows. Split it into smaller files."); continue; }
      while (rows.length < no - 1) rows.push([]); // Excel leaves blank rows out of the file
      for (const c of each(r[2] || "", "c")) {
        i = attr(c[1] || "", "r") ? col(attr(c[1], "r")) : i + 1;
        if (i > 200) break;
        const type = attr(c[1] || "", "t"), body = c[2] || "", val = ent([...each(body, "v")][0]?.[2] || "");
        row[i] = (type === "s" ? shared[+val] ?? "" : type === "inlineStr" ? words(body) : type === "e" ? "" : type === "" || type === "n" ? (val === "" ? "" : String(Number(val))) : val).trim();
      }
      rows.push(Array.from(row, (x) => x ?? ""));
    }
    out.push({ name: attr(m[1], "name"), rows, date1904 });
  }
  return out;
}
export function readCsv(text) {
  text = text.replace(/^\ufeff/, "");
  const top = text.split(/\r?\n/, 10), sep = ["\t", ";", ","].map((s) => [s, Math.max(...top.map((l) => l.split(s).length))]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = [[]]; let cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += c; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && !cell) quoted = true;
    else if (c === sep) { rows.at(-1).push(cell.trim()); cell = ""; }
    else if (c === "\n") { rows.at(-1).push(cell.trim()); cell = ""; rows.push([]); }
    else if (c !== "\r") cell += c;
  }
  rows.at(-1).push(cell.trim());
  if (rows.length > 5002) throw new Error("This file has more than 5,000 rows. Split it into smaller files.");
  return [{ name: "CSV", rows }];
}

// Field name, label, and the headings people commonly use for it.
export const FIELDS = [
  ["name", "Company name", "company|company name|client|client name|customer|customer name|organisation|organization|business|business name|firm|account"],
  ["contact", "Contact person", "contact|contact person|contact name|person|name|owner name|poc|person name"],
  ["role", "Contact role", "role|designation|contact role|position|job title"],
  ["phone", "Phone", "phone|phone number|mobile|mobile number|mobile no|contact number|contact no|whatsapp|whatsapp number|phone no|cell|number"],
  ["email", "Email", "email|email id|e mail|mail|email address|mail id"],
  ["city", "City", "city|location|place|town|area|address"],
  ["industry", "Industry", "industry|sector|category|business type|segment|type"],
  ["source", "How we met", "source|how we met|lead source|reference|referred by"],
  ["notes", "Notes", "notes|note|remarks|remark|comments|comment|description"],
  ["title", "Deal title", "deal|deal title|title|project|project name|opportunity"],
  ["need", "Need", "need|requirement|requirements|needs|enquiry|what they need"],
  ["solution", "Solution", "solution|product|service|interested in"],
  ["value", "Expected value (₹)", "value|amount|budget|deal value|expected value|price|quote"],
  ["stage", "Stage", "stage|status|deal stage"],
  ["owner", "Owner", "owner|assigned to|assigned|sales person|salesperson|handled by|team member"],
  ["next_action", "Next action", "next action|next step|follow up|followup|action"],
  ["next_date", "Next action date", "next date|next action date|follow up date|followup date|next follow up|due date|date"],
];
const norm = (s) => s.toLowerCase().replace(/\(.*?\)|[*:]/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
export function guess(rows) {
  let best = { at: 0, map: {}, n: -1 };
  rows.slice(0, 10).forEach((r, at) => {
    const map = {}, heads = r.map(norm);
    // Best alias wins first, so "Contact Number" is not taken as "Contact".
    for (const [f, , names] of FIELDS) for (const a of names.split("|")) { const i = heads.indexOf(a); if (i >= 0 && !Object.values(map).includes(i)) { map[f] = i; break; } }
    const n = Object.keys(map).length;
    if (n > best.n) best = { at, map, n };
  });
  return best;
}
// 45000 (Excel date), 24/12/2026, 24-Dec-26 or 2026-12-24 to 2026-12-24. Day comes first, as in India.
export function toDate(v, date1904) {
  if (!v) return "";
  const pad = (y, m, d) => { y = +y < 100 ? 2000 + +y : +y; const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCMonth() === m - 1 && t.getUTCDate() === +d ? t.toISOString().slice(0, 10) : null; };
  if (/^\d+(\.\d+)?$/.test(v)) { const n = Math.floor(+v) + (date1904 ? 1462 : 0); return n > 20000 && n < 80000 ? new Date(Date.UTC(1899, 11, 30) + n * 864e5).toISOString().slice(0, 10) : null; }
  let m = v.match(/^(\d{4})-(\d\d?)-(\d\d?)/); if (m) return pad(m[1], +m[2], m[3]);
  m = v.match(/^(\d\d?)[/.\- ](\d\d?)[/.\- ](\d{4}|\d\d)$/); if (m) return pad(m[3], +m[2], m[1]);
  m = v.match(/^(\d\d?)[ \-/]([a-z]{3})[a-z]*[ \-/,]*(\d{4}|\d\d)$/i);
  if (m) { const k = "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(m[2].toLowerCase()); return k % 3 ? null : pad(m[3], k / 3 + 1, m[1]); }
  return null;
}
// "₹1,50,000", "1.5 lakh", "2 cr", "50k" to whole rupees. null when it cannot be read.
export function toMoney(v) {
  if (!v) return 0;
  const m = v.toLowerCase().replace(/₹|rs\.?|inr|,|\/-|\s/g, "").match(/^(\d+(?:\.\d+)?)(k|l|lakhs?|lacs?|cr|crores?)?$/);
  return m ? Math.round(+m[1] * (!m[2] ? 1 : m[2] === "k" ? 1e3 : m[2][0] === "l" ? 1e5 : 1e7)) : null;
}
// The cluster whose name or keywords appear in this text. The longest match wins, so "machine learning" beats "machine".
export function guessCluster(text, clusters = []) {
  const t = " " + String(text || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ") + " "; let best = null, size = 0;
  for (const c of clusters) for (const k of [c.name, ...c.keywords.split(",")]) { const w = k.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim(); if (w.length > size && t.includes(` ${w} `)) { best = c.id; size = w.length; } }
  return best;
}
export const phoneKey = (p) => { const d = String(p || "").replace(/\D/g, ""); return d.length >= 10 ? d.slice(-10) : ""; };

// Turns sheet rows into clients ready to send. Each result has a status: ok, skip (already there) or error.
export function prepare({ rows, at, map, date1904 }, S, def) {
  const names = new Map(S.companies.map((c) => [c.name.toLowerCase(), 1])), phones = new Map(S.companies.filter((c) => phoneKey(c.phone)).map((c) => [phoneKey(c.phone), c.name]));
  const out = [];
  rows.slice(at + 1).forEach((r, i) => {
    if (!r.some(Boolean)) return;
    const g = (f) => (map[f] == null ? "" : r[map[f]] ?? ""), line = at + i + 2, res = { line, status: "ok", why: "" };
    out.push(res);
    const bad = (why) => { if (res.status !== "error") { res.status = "error"; res.why = why; } };
    const company = Object.fromEntries(["name", "contact", "role", "phone", "email", "city", "industry", "source", "notes"].map((f) => [f, g(f)]));
    res.company = company;
    if (!company.name) return bad("Company name is empty");
    const limits = { name: 120, phone: 40, notes: 4000 };
    for (const [f, v] of Object.entries(company)) if (v.length > (limits[f] || 200)) bad(`${FIELDS.find((x) => x[0] === f)[1]} is too long`);
    if (def.deals) {
      const stage = g("stage") ? S.stages.find((s) => s.toLowerCase() === g("stage").toLowerCase()) : def.stage;
      const owner = g("owner") ? S.users.find((u) => u.active && [u.name.toLowerCase(), u.name.split(" ")[0].toLowerCase(), u.email].includes(g("owner").toLowerCase())) : { id: def.owner_id };
      const value = toMoney(g("value")), date = toDate(g("next_date"), date1904);
      if (!stage) bad(`Stage "${g("stage")}" is not in the pipeline`);
      if (!owner) bad(`Owner "${g("owner")}" is not a team member`);
      if (value === null) bad(`Value "${g("value")}" is not an amount`);
      if (date === null) bad(`Date "${g("next_date")}" is not clear. Use DD/MM/YYYY`);
      res.deal = { title: (g("title") || (g("solution") ? g("solution") + " requirement" : g("need").split("\n")[0].slice(0, 80) || "New requirement")).slice(0, 160), need: g("need"), solution: g("solution"), value, stage, owner_id: owner?.id, next_action: g("next_action") || def.next_action, next_date: date || def.next_date, ...(stage === "Lost" ? { lost_reason: "Not recorded" } : {}) };
    }
    if (S.clusters) company.cluster_id = guessCluster([company.industry, company.name, res.deal?.need].join(" "), S.clusters) ?? (Number(def.cluster_id) || null);
    if (res.status === "error") return;
    const n = company.name.toLowerCase(), p = phoneKey(company.phone);
    if (names.has(n)) { res.status = "skip"; res.why = names.get(n) === 1 ? "Already in Clients" : "Repeated in this file"; }
    else if (p && phones.has(p)) { res.status = "skip"; res.why = `Same phone as ${phones.get(p)}`; }
    else { names.set(n, 2); if (p) phones.set(p, company.name); }
  });
  return out;
}
