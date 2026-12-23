// Import clients from an Excel or CSV file, in three steps.
import * as C from "/core.js";
import { FIELDS, guess, prepare, readCsv, readXlsx } from "/sheet.js";
const { $, act, acts, api, clusterList, dlg, esc, icon, kpi, load, many, opts, people, plus, rupee, saved, select, show, ui } = C;

// ---------- import from Excel ----------
export let imp = null;
export function importer() {
  imp = null;
  show("Import clients", `<ol class="wizard"><li class="now">Choose file</li><li>Match columns</li><li>Check and import</li></ol>
    <label class="dropzone" data-dropzone>${icon("up")}<b>Drop your Excel file here, or click to choose</b><span>.xlsx or .csv, up to 5,000 rows</span><input type="file" accept=".xlsx,.csv,.txt" data-file></label>
    <p class="error" role="alert"></p><div class="note"><div class="grow"><b>Not sure about the format?</b><p>Your own columns are fine. You will match them in the next step. Or start from our template.</p></div><a class="btn" href="/client-template.xlsx" download>${icon("down")}<span>Template</span></a></div>`, null, "wide-dlg");
}
export async function openFile(file) {
  const err = $(".error", dlg); err.textContent = "";
  try {
    if (/\.xls$/i.test(file.name)) throw new Error("This is the old .xls format. In Excel, use File > Save As, choose .xlsx, and try again.");
    if (file.size > 15e6) throw new Error("This file is too large. The limit is 15 MB.");
    const sheets = (/\.(csv|txt)$/i.test(file.name) ? readCsv(await file.text()) : await readXlsx(await file.arrayBuffer())).filter((s) => s.rows.some((r) => r.some(Boolean)));
    if (!sheets.length) throw new Error("This file has no data in it.");
    imp = { file: file.name, sheets, i: 0, def: { stage: "New", owner_id: C.S.me.id, next_action: "Call to introduce ForgeLayer", next_date: plus(1) } };
    pickSheet(0); importStep();
  } catch (e) { err.textContent = e.message; }
}
export function pickSheet(i) { const s = imp.sheets[i], g = guess(s.rows); Object.assign(imp, { i, at: g.at, map: g.map }); imp.def.deals = ["title", "need", "solution", "value", "stage", "next_action"].some((f) => f in g.map); }
const letter = (i) => (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : "") + String.fromCharCode(65 + (i % 26));
export function importStep() {
  const s = imp.sheets[imp.i], heads = s.rows[imp.at] || [], width = Math.max(...s.rows.slice(0, 50).map((r) => r.length)), cols = [...Array(width)].map((_, i) => [i, heads[i] || `Column ${letter(i)}`]);
  const sample = (f) => (imp.map[f] == null ? "" : s.rows.slice(imp.at + 1).map((r) => r[imp.map[f]]).find(Boolean) || "");
  const fields = (list) => list.map(([f, l]) => `<label>${l}${f === "name" ? " *" : ""}<select data-map="${f}">${opts(cols, imp.map[f], "Not in my file")}</select><small>${sample(f) ? "Example: " + esc(sample(f)) : "&nbsp;"}</small></label>`).join("");
  show("Import clients", `<ol class="wizard"><li class="past">Choose file</li><li class="now">Match columns</li><li>Check and import</li></ol>
    <p class="muted">${esc(imp.file)}, ${many(Math.max(0, s.rows.length - imp.at - 1), "row")}. We matched the columns we recognised. Check them below.</p>
    <div class="grid three">${imp.sheets.length > 1 ? `<label>Sheet<select data-sheet>${opts(imp.sheets.map((x, i) => [i, x.name]), imp.i)}</select></label>` : ""}<label>Row with the headings<input type="number" min="1" max="${s.rows.length}" value="${imp.at + 1}" data-headrow></label></div>
    <h3>Client</h3><div class="grid three">${fields(FIELDS.slice(0, 9))}</div>
    ${C.S.clusters.length ? `<div class="grid three">${select("Cluster, when the industry does not tell", "", clusterList(), imp.def.cluster_id, "Leave empty", 'data-def="cluster_id"')}</div>` : ""}
    <h3>Deal</h3><label class="check"><input type="checkbox" data-deals ${imp.def.deals ? "checked" : ""}> Also create a deal for each client, so it shows in Pipeline and Today</label>
    ${imp.def.deals ? `<div class="grid three">${fields(FIELDS.slice(9))}</div><h3>Use this when a row is empty</h3><div class="grid four">${select("Stage", "", C.S.stages.slice(0, 6), imp.def.stage, null, 'data-def="stage"')}${select("Owner", "", people(), imp.def.owner_id, null, 'data-def="owner_id"')}<label>Next action<input data-def="next_action" value="${esc(imp.def.next_action)}" maxlength="200"></label><label>Next action date<input type="date" data-def="next_date" value="${imp.def.next_date}"></label></div>` : ""}
    <p class="error" role="alert"></p><div class="actions">${act("importer", "", "Back")}${act("importCheck", "", "Check rows", "btn primary")}</div>`, null, "wide-dlg");
}
acts.importCheck = () => {
  const s = imp.sheets[imp.i];
  if (imp.map.name == null) throw new Error("Choose the column that has the company name");
  if (imp.def.deals && (!imp.def.next_action.trim() || !imp.def.next_date)) throw new Error("Enter a next action and a date to use for empty rows");
  imp.out = prepare({ ...s, at: imp.at, map: imp.map }, C.S, { ...imp.def, owner_id: Number(imp.def.owner_id) });
  if (!imp.out.length) throw new Error("There are no rows below the headings");
  const n = (k) => imp.out.filter((r) => r.status === k).length, ok = n("ok"), order = { error: 0, skip: 1, ok: 2 };
  const list = [...imp.out].sort((a, b) => order[a.status] - order[b.status] || a.line - b.line);
  show("Import clients", `<ol class="wizard"><li class="past">Choose file</li><li class="past">Match columns</li><li class="now">Check and import</li></ol>
    <div class="kpis three">${kpi("Ready to import", ok, "New clients")}${kpi("Already there", n("skip"), "Will be skipped")}${kpi("Need fixing", n("error"), "Will not be imported", n("error") ? "warn" : "")}</div>
    <div class="tablewrap preview"><table class="data plain"><thead><tr><th>Row</th><th>Company</th><th>Contact</th><th>Phone</th>${imp.def.deals ? "<th>Stage</th><th class=\"num\">Value</th>" : "<th>City</th>"}<th>Cluster</th><th>Result</th></tr></thead><tbody>${list.slice(0, 100).map((r) => `<tr><td>${r.line}</td><td>${esc(r.company.name)}</td><td>${esc(r.company.contact)}</td><td>${esc(r.company.phone)}</td>${imp.def.deals ? `<td>${esc(r.deal?.stage || "")}</td><td class="num">${r.deal?.value ? rupee(r.deal.value) : ""}</td>` : `<td>${esc(r.company.city)}</td>`}<td>${esc(C.by("clusters", r.company.cluster_id)?.name || "")}</td><td><span class="res r-${r.status}">${r.status === "ok" ? "Ready" : esc(r.why)}</span></td></tr>`).join("")}</tbody></table></div>
    ${list.length > 100 ? `<p class="muted">Showing the first 100 of ${list.length} rows.</p>` : ""}<p class="error" role="alert"></p><p class="muted" data-progress></p><div class="actions">${act("importBack", "", "Back")}<button type="button" class="btn primary" data-act="importRun" ${ok ? "" : "disabled"}><span>Import ${many(ok, "client")}</span></button></div>`, null, "wide-dlg");
};
async function importRun() {
  if (ui.busy) return;
  const rows = imp.out.filter((r) => r.status === "ok").map(({ line, company, deal }) => ({ line, company, deal }));
  let added = 0, skipped = 0; ui.busy = true;
  dlg.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try {
    for (let i = 0; i < rows.length; i += 50) {
      $("[data-progress]", dlg).textContent = `Importing ${Math.min(i + 50, rows.length)} of ${rows.length}. Keep this page open.`;
      const r = await api("import", "POST", { rows: rows.slice(i, i + 50) }); added += r.added; skipped += r.skipped;
    }
    ui.q = ""; ui.client = "all"; ui.cluster = ui.who = ""; ui.sort = { key: "recent", dir: -1 }; location.hash = "clients";
    await saved(`${many(added, "client")} imported${skipped ? `, ${skipped} already there` : ""}`);
  } catch (e) {
    if (!C.S) throw e;
    await load().catch(() => {});
    dlg.querySelectorAll("button").forEach((b) => (b.disabled = b.dataset.act === "importRun"));
    $("[data-progress]", dlg).textContent = "";
    throw new Error(`${e.message}. ${added ? `${many(added, "client")} were imported before this.` : "Nothing was imported."} Go back and check the rows again; clients already imported will be skipped.`);
  } finally { ui.busy = false; }
}

Object.assign(acts, { async importer() { if (ui.demo) await acts.exitPreview(); importer(); }, importBack: () => importStep(), importRun: () => importRun() });
