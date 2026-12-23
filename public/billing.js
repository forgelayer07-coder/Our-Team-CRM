// Invoices and payments.
import * as C from "/core.js";
const { $, act, acts, api, area, blank, by, can, cname, compact, dlg, due, esc, field, head, icon, kpi, link, many, mayDelete, mayEdit, nice, plus, rupee, saved, screens, select, show, tabs, today, ui } = C;

const paid = (i) => C.paidOn(i.id).reduce((n, p) => n + p.amount, 0);
const left = (i) => (i.status === "Sent" ? i.total - paid(i) : 0);
const stateOf = (i) => (i.status !== "Sent" ? i.status : left(i) <= 0 ? "Paid" : i.due && i.due < today() ? "Overdue" : paid(i) ? "Part paid" : "Sent");
const pill = (i) => `<span class="pill i-${stateOf(i).split(" ")[0]}"><i></i>${stateOf(i)}</span>`;
const invoiceRow = (i, where = true) => `<tr data-act="invoice" data-id="${i.id}"><td><div class="who"><div>${link("invoice", i.id, i.number)}${where ? `<p>${esc(cname(by("projects", i.project_id)?.company_id))}</p>` : ""}</div></div></td>${where ? `<td data-l="Project">${esc(by("projects", i.project_id)?.name || "")}</td>` : ""}<td data-l="Status">${pill(i)}</td><td data-l="Date">${nice(i.date)}</td><td data-l="Due">${i.due ? due(i.due, left(i) <= 0) : '<span class="muted">Not set</span>'}</td><td data-l="Total" class="num">${rupee(i.total)}</td><td data-l="Balance" class="num">${left(i) ? rupee(left(i)) : '<span class="muted">0</span>'}</td></tr>`;

screens.Invoices = () => {
  const all = C.S.invoices.filter(C.inCluster), kinds = { all: () => true, open: (i) => left(i) > 0, late: (i) => stateOf(i) === "Overdue", draft: (i) => i.status === "Draft" }, list = all.filter(kinds[ui.invoice]), sum = (l) => compact(l.reduce((n, i) => n + left(i), 0));
  const month = today().slice(0, 7), got = C.S.payments.filter((p) => p.date.startsWith(month) && C.inCluster(p)), open = all.filter(kinds.open), late = all.filter(kinds.late), drafts = all.filter(kinds.draft);
  return head("Invoices", many(all.length, "invoice"), C.clusterFilter() + (can("billing", "edit") ? act("payment", "", "Record payment") + act("newInvoice", "", "New invoice", "btn primary", "plus") : "")) +
    `<div class="kpis n4">${kpi("Waiting for payment", sum(open), many(open.length, "invoice"))}${kpi("Overdue", sum(late), late.length ? `<i class="dn">${many(late.length, "invoice")}</i>` : "None")}${kpi("Received this month", compact(got.reduce((n, p) => n + p.amount, 0)), many(got.length, "payment"))}${kpi("Drafts", drafts.length, "Not sent yet")}</div>
    <div class="tools">${tabs("invoice", [["all", "All", all.length], ["open", "Unpaid", open.length], ["late", "Overdue", late.length], ["draft", "Drafts", drafts.length]], ui.invoice)}</div>
    <div class="panel flush">${list.length ? C.table(["Invoice", "Project", "Status", "Date", "Due", "#Total", "#Balance"], list.map((i) => invoiceRow(i))) : blank("Invoices", all.length ? "Nothing in this list" : "No invoices yet", all.length ? "Choose another tab above." : can("billing", "edit") ? "Make one for a project, print it or save it as PDF, and record the payment here." : "Invoices you may see will show here.")}</div>`;
};
acts.projectBilling = (p) => {
  const inv = C.invoicesOf(p.id), pay = C.paymentsOf(p.id), edit = can("billing", "edit"), billed = inv.filter((i) => i.status === "Sent").reduce((n, i) => n + i.total, 0);
  return `<div class="kpis three">${kpi("Agreed", rupee(p.amount), "For the project")}${kpi("Billed", rupee(billed), "Sent invoices")}${kpi("Received", rupee(p.received), p.amount > p.received ? `${rupee(p.amount - p.received)} left` : "Nothing left")}</div>
    <div class="panel flush">${inv.length ? C.table(["Invoice", "Status", "Date", "Due", "#Total", "#Balance"], inv.map((i) => invoiceRow(i, false))) : '<p class="none pad">No invoices for this project yet.</p>'}${edit ? `<div class="more">${act("newInvoice", p.id, "New invoice", "btn", "plus")} ${act("payment", `p:${p.id}`, "Record payment")}</div>` : ""}</div>
    ${pay.length ? `<section class="group spaced"><h2>Payments<b>${pay.length}</b></h2><ul class="list">${pay.map(payRow).join("")}</ul></section>` : ""}`;
};
const payRow = (p) => `<li class="line"><div class="grow"><b>${rupee(p.amount)}</b><p>${esc([p.method, p.reference, by("invoices", p.invoice_id)?.number].filter(Boolean).join(" · "))}</p></div><span class="muted">${nice(p.date)}</span>${mayDelete(p) ? act("del", `payments/${p.id}`, "Delete", "btn small danger") : ""}</li>`;

const itemRow = (x = {}) => `<div class="item"><input name="text" value="${esc(x.text)}" placeholder="What is this for?" aria-label="Item" maxlength="200" required><input name="qty" type="number" min="0.01" step="0.01" value="${esc(x.qty ?? 1)}" aria-label="Quantity" required><input name="rate" type="number" min="0" step="1" value="${esc(x.rate ?? "")}" placeholder="Rate" aria-label="Rate" required><button type="button" class="iconbtn" data-act="dropItem" aria-label="Remove line">${icon("x")}</button></div>`;
export function sumItems() {
  const out = $("[data-total]", dlg); if (!out) return;
  const sub = [...dlg.querySelectorAll(".item")].reduce((n, r) => n + Math.round((Number($("[name=qty]", r).value) || 0) * (Number($("[name=rate]", r).value) || 0)), 0), gst = Math.round((sub * (Number($("[name=gst]", dlg).value) || 0)) / 100);
  out.textContent = `Subtotal ${rupee(sub)}${gst ? `, GST ${rupee(gst)}` : ""}, total ${rupee(sub + gst)}`;
}
function invoiceForm(i, projectId) {
  const projects = C.S.projects.filter((p) => !p.limited || p.id === i?.project_id).map((p) => [p.id, `${p.name}, ${cname(p.company_id)}`]), p = by("projects", i?.project_id || projectId), rest = p ? Math.max(0, p.amount - C.invoicesOf(p.id).filter((x) => x.status !== "Cancelled").reduce((n, x) => n + x.total, 0)) : 0;
  show(i ? `Edit ${i.number}` : "New invoice", (i ? "" : select("Project *", "project_id", projects, p?.id, "Choose", "required")) + field("Invoice date *", "date", i?.date || today(), 'type="date" required') + field("Due date", "due", i ? i.due : plus(15), 'type="date"') + field("GST %", "gst", i?.gst ?? C.S.business.gst ?? 0, 'type="number" min="0" max="40" step="1"') +
    `<div class="wide items"><h3>Lines</h3><div data-items>${(i?.items || [{ text: p?.name, qty: 1, rate: rest || "" }]).map(itemRow).join("")}</div>${act("addItem", "", "Add line", "btn small", "plus")}<p class="sum" data-total></p></div>` + area("Notes", "notes", i?.notes), { label: i ? "Save draft" : "Create draft", extra: i && mayDelete(i) ? C.del("invoices", i) : "", async run(f) {
    const items = [...dlg.querySelectorAll(".item")].map((r) => ({ text: $("[name=text]", r).value, qty: Number($("[name=qty]", r).value), rate: Number($("[name=rate]", r).value) }));
    const body = { date: f.date, due: f.due, gst: Number(f.gst) || 0, notes: f.notes, items };
    if (i) { await api("invoices/" + i.id, "PATCH", { ...body, rev: by("invoices", i.id).rev }); return saved("Invoice saved", () => acts.invoice(i.id)); }
    const r = await api("invoices", "POST", { ...body, project_id: Number(f.project_id) }); await saved("Draft created", () => acts.invoice(r.id));
  } });
  sumItems();
}
const setStatus = async (id, status, msg) => { await api("invoices/" + id, "PATCH", { status, rev: by("invoices", id).rev }); await saved(msg, () => acts.invoice(id)); };
Object.assign(acts, {
  newInvoice: (projectId) => invoiceForm(null, projectId),
  editInvoice: (id) => invoiceForm(by("invoices", id)),
  addItem() { $("[data-items]", dlg).insertAdjacentHTML("beforeend", itemRow()); $(".item:last-child input", dlg).focus(); },
  dropItem(_i, btn) { if (dlg.querySelectorAll(".item").length > 1) { btn.closest(".item").remove(); sumItems(); } },
  invoice(id) {
    const i = by("invoices", id); if (!i) return;
    const p = by("projects", i.project_id), c = by("companies", p?.company_id) || {}, b = C.S.business, sub = i.amount, gst = i.total - i.amount, pay = C.paidOn(i.id), edit = mayEdit(i);
    show(i.number, `<div class="row bar">${pill(i)}<span class="grow"></span>${act("print", "", "Print or save PDF", "btn small", "print")}${edit && i.status === "Draft" ? act("editInvoice", i.id, "Edit", "btn small", "edit") + act("sendInvoice", i.id, "Mark as sent", "btn small primary") : ""}${edit && left(i) > 0 ? act("payment", `i:${i.id}`, "Record payment", "btn small primary") : ""}</div>
      ${b.name ? "" : `<p class="notice">Your business name is not set, so the invoice has no sender. ${can("settings") ? '<a href="#settings/business">Add it in Settings</a>' : "Ask an admin to add it in Settings."}</p>`}
      <article class="sheet"><header><div><h3>${esc(b.name || "Your business name")}</h3><p>${esc(b.address)}</p><p>${esc([b.phone, b.email].filter(Boolean).join(" · "))}</p>${b.gstin ? `<p>GSTIN ${esc(b.gstin)}</p>` : ""}</div><div class="right"><h3>Invoice</h3><p>${esc(i.number)}</p><p>Date ${nice(i.date)}</p>${i.due ? `<p>Due ${nice(i.due)}</p>` : ""}</div></header>
      <p class="muted">Bill to</p><p><b>${esc(c.name)}</b></p><p>${esc(c.address || c.city)}</p>${c.gstin ? `<p>GSTIN ${esc(c.gstin)}</p>` : ""}
      <table><thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead><tbody>${i.items.map((x) => `<tr><td>${esc(x.text)}</td><td class="num">${esc(x.qty)}</td><td class="num">${rupee(x.rate)}</td><td class="num">${rupee(Math.round(x.qty * x.rate))}</td></tr>`).join("")}</tbody>
      <tfoot>${gst ? `<tr><td colspan="3" class="num">Subtotal</td><td class="num">${rupee(sub)}</td></tr><tr><td colspan="3" class="num">GST ${i.gst}%</td><td class="num">${rupee(gst)}</td></tr>` : ""}<tr class="grand"><td colspan="3" class="num">Total</td><td class="num">${rupee(i.total)}</td></tr>${paid(i) ? `<tr><td colspan="3" class="num">Received</td><td class="num">${rupee(paid(i))}</td></tr><tr><td colspan="3" class="num">Balance</td><td class="num">${rupee(i.total - paid(i))}</td></tr>` : ""}</tfoot></table>
      ${i.notes ? `<p class="prose">${esc(i.notes)}</p>` : ""}${b.bank ? `<p class="muted">Pay to</p><p class="prose">${esc(b.bank)}</p>` : ""}${b.terms ? `<p class="muted">Terms</p><p class="prose">${esc(b.terms)}</p>` : ""}</article>
      <div class="noprint">${pay.length ? `<h3>Payments</h3><ul class="list">${pay.map(payRow).join("")}</ul>` : ""}${edit && i.status === "Sent" && !pay.length ? `<div class="actions">${act("cancelInvoice", i.id, "Cancel invoice", "btn danger")}</div>` : ""}</div>`, null, "wide-dlg");
  },
  print: () => window.print(),
  sendInvoice: (id) => setStatus(id, "Sent", "Marked as sent. Its lines are now locked."),
  cancelInvoice(id, btn) { if (!btn.dataset.sure) { btn.dataset.sure = 1; btn.textContent = "Click again to cancel it"; return; } return setStatus(id, "Cancelled", "Invoice cancelled"); },
  payment(key) {
    const [k, id] = (key || "").split(":"), i = k === "i" ? by("invoices", id) : null, p = k === "p" ? by("projects", id) : null, open = C.S.invoices.filter((x) => left(x) > 0 && mayEdit(x) && (!p || x.project_id === p.id));
    const targets = [...open.map((x) => [`i:${x.id}`, `${x.number}, ${cname(by("projects", x.project_id)?.company_id)}, balance ${rupee(left(x))}`]), ...C.S.projects.filter((x) => (p ? x.id === p.id : !x.limited)).map((x) => [`p:${x.id}`, `${x.name}, without an invoice`])];
    show("Record payment", (i ? `<p class="wide">${esc(i.number)}, balance <b>${rupee(left(i))}</b></p><input type="hidden" name="to" value="i:${i.id}">` : select("For *", "to", targets, p && open[0] ? `i:${open[0].id}` : p ? `p:${p.id}` : "", p ? null : "Choose", "required").replace("<label>", '<label class="wide">')) + field("Amount received (₹) *", "amount", i ? left(i) : "", 'type="number" min="1" step="1" required') + field("Date *", "date", today(), 'type="date" required') + select("Method", "method", C.S.methods, "UPI") + field("Reference", "reference", "", 'placeholder="UTR or cheque number"'), { async run(f) {
      const [kind, to] = f.to.split(":");
      await api("payments", "POST", { amount: Number(f.amount), date: f.date, method: f.method, reference: f.reference, ...(kind === "i" ? { invoice_id: Number(to) } : { project_id: Number(to) }) });
      await saved("Payment recorded", kind === "i" ? () => acts.invoice(to) : undefined);
    } });
  },
});
