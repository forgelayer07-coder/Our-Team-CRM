// Charts and the flowchart, drawn as plain SVG. Text passed in must be escaped by the helpers below.
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const COLORS = [0, 1, 2, 3, 4, 5].map((i) => `var(--c${i})`), GREY = "var(--c-grey)", BAR = "var(--bar)", BAR2 = "var(--c0)";
const tip = (t) => `data-tip="${esc(t)}" tabindex="0" role="img" aria-label="${esc(t)}"`;
const swatch = (c) => `<svg class="sw" width="12" height="12" aria-hidden="true"><rect width="12" height="12" rx="3" fill="${c}"/></svg>`;
const table = (h, rows) => `<details class="astable"><summary>View as table</summary><table><thead><tr>${h.map((x) => `<th>${esc(x)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((x) => `<td>${esc(x)}</td>`).join("")}</tr>`).join("")}</tbody></table></details>`;
export const card = (title, note, body, wide = "") => `<section class="card chart ${wide}"><h2>${esc(title)}</h2><p class="muted">${esc(note)}</p>${body}</section>`;
const none = (t) => `<p class="empty">${esc(t)}</p>`;

// Each name keeps its own colour, whatever the filter. The last name ("Other") and anything unknown are grey.
export function pie(names, values, unit, emptyText) {
  const parts = names.map((n, i) => ({ n: i === names.length - 1 ? "Other or not set" : n, v: 0, c: i === names.length - 1 ? GREY : COLORS[i] }));
  for (const v of values) (parts[names.indexOf(v)] || parts.at(-1)).v++;
  const total = values.length, list = parts.filter((p) => p.v);
  if (!total) return none(emptyText);
  let a = -Math.PI / 2;
  const pt = (r, t) => `${(100 + r * Math.cos(t)).toFixed(2)} ${(100 + r * Math.sin(t)).toFixed(2)}`;
  const pct = (v) => Math.round((v / total) * 100) + "%";
  const slices = list.map((p) => {
    const b = a + (p.v / total) * Math.PI * 2, big = b - a > Math.PI ? 1 : 0, t = tip(`${p.n}: ${p.v} (${pct(p.v)})`);
    const s = list.length === 1 ? `<circle class="mark" cx="100" cy="100" r="74" fill="none" stroke="${p.c}" stroke-width="40" ${t}/>`
      : `<path class="mark" d="M${pt(94, a)}A94 94 0 ${big} 1 ${pt(94, b)}L${pt(54, b)}A54 54 0 ${big} 0 ${pt(54, a)}Z" fill="${p.c}" stroke="var(--surface)" stroke-width="2" ${t}/>`;
    a = b; return s;
  }).join("");
  return `<div class="pie"><svg viewBox="0 0 200 200">${slices}<text x="100" y="102" class="big" text-anchor="middle">${total}</text><text x="100" y="122" text-anchor="middle">${esc(unit)}</text></svg><ul>${list.map((p) => `<li>${swatch(p.c)}<span>${esc(p.n)}</span><b>${p.v}</b><span class="muted">${pct(p.v)}</span></li>`).join("")}</ul></div>`;
}
const short = (s, n = 18) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const bar = (x, y, w, h, c, t) => { const r = Math.min(4, w); return `<path class="mark" d="M${x} ${y}h${w - r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${r - w}z" fill="${c}" ${t}/>`; };

// rows: [label, value, tooltip]
export function bars(rows, fmt, heads) {
  const max = Math.max(1, ...rows.map((r) => r[1])), H = rows.length * 34;
  return `<svg class="plot" viewBox="0 0 520 ${H}">${rows.map(([l, v, t], i) => { const w = (v / max) * 290; return `<text x="0" y="${i * 34 + 21}">${esc(short(l))}</text>${v ? bar(130, i * 34 + 7, Math.max(4, w), 20, BAR, tip(t)) : ""}<text class="val" x="${138 + (v ? Math.max(4, w) : 0)}" y="${i * 34 + 21}">${esc(fmt(v))}</text>`; }).join("")}<path class="axis" d="M130 0V${H}"/></svg>` + table(heads, rows.map((r) => [r[0], fmt(r[1])]));
}
// rows: [label, a, b]
export function stacked(rows, names, emptyText) {
  rows = rows.filter((r) => r[1] + r[2]);
  if (!rows.length) return none(emptyText);
  const max = Math.max(...rows.map((r) => r[1] + r[2])), H = rows.length * 34, k = 300 / max;
  return `<p class="legend">${swatch(BAR2)} ${esc(names[0])} &nbsp; ${swatch(BAR)} ${esc(names[1])}</p><svg class="plot" viewBox="0 0 520 ${H}">${rows.map(([l, a, b], i) => {
    const y = i * 34 + 7, wa = a * k, x = 130 + wa + (a && b ? 2 : 0), ta = tip(`${l}: ${a} ${names[0].toLowerCase()}`), tb = tip(`${l}: ${b} ${names[1].toLowerCase()}`);
    return `<text x="0" y="${y + 14}">${esc(short(l))}</text>${a ? (b ? `<rect class="mark" x="130" y="${y}" width="${wa}" height="20" fill="${BAR2}" ${ta}/>` : bar(130, y, wa, 20, BAR2, ta)) : ""}${b ? bar(x, y, b * k, 20, BAR, tb) : ""}<text class="val" x="${x + b * k + 8}" y="${y + 14}">${a + b}</text>`;
  }).join("")}<path class="axis" d="M130 0V${H}"/></svg>` + table(["Member", ...names], rows);
}
export function columns(rows, unit) {
  const max = Math.max(1, ...rows.map((r) => r[1])), W = 520 / rows.length;
  return `<svg class="plot" viewBox="0 0 520 190">${rows.map(([l, v], i) => { const h = (v / max) * 130, x = i * W + W / 2; return `${v ? `<path class="mark" d="M${x - 12} 160v${4 - h}a4 4 0 0 1 4-4h16a4 4 0 0 1 4 4v${h - 4}z" fill="${BAR}" ${tip(`${l}: ${v} ${unit}`)}/>` : ""}<text class="val" x="${x}" y="${152 - h}" text-anchor="middle">${v}</text><text x="${x}" y="180" text-anchor="middle">${esc(l)}</text>`; }).join("")}<path class="axis" d="M0 160H520"/></svg>` + table(["Month", "New deals"], rows);
}
// rows: [id, name, received, amount]
export function meters(rows, money, emptyText) {
  if (!rows.length) return none(emptyText);
  return rows.map(([id, n, r, a]) => { const w = Math.min(100, (r / a) * 100); return `<div class="meter"><div><button type="button" class="link" data-act="project" data-id="${id}">${esc(n)}</button><span class="muted">${esc(money(r))} of ${esc(money(a))}</span></div><svg viewBox="0 0 100 3" preserveAspectRatio="none" ${tip(`${n}: ${Math.round(w)}% received, ${money(Math.max(0, a - r))} to collect`)}><rect width="100" height="3" fill="var(--track)"/><rect width="${w}" height="3" fill="${BAR}"/></svg></div>`; }).join("");
}

// The team's work from first contact to finished project, with live numbers. c: counts by step name.
export function flow(c) {
  const W = 144, H = 62, G = 36, X = (i) => 4 + i * (W + G), Y1 = 14, Y2 = 128, Y3 = 250;
  const node = (i, y, name, cls, sub = "") => `<g class="node ${cls}" data-act="step" data-id="${name}" tabindex="0" role="button" aria-label="${name}: ${c[name]}. Show list"><rect x="${X(i)}" y="${y}" width="${W}" height="${H}" rx="12"/><text x="${X(i) + 14}" y="${y + (sub ? 27 : 37)}">${name}</text>${sub ? `<text class="sub" x="${X(i) + 14}" y="${y + 45}">${sub}</text>` : ""}<text class="n" x="${X(i) + W - 14}" y="${y + 39}" text-anchor="end">${c[name]}</text></g>`;
  const right = (i) => `<path d="M${X(i) + W + 3} ${Y1 + H / 2}h${G - 10}" marker-end="url(#ar)"/>`;
  const left = (i) => `<path d="M${X(i) - 3} ${Y2 + H / 2}h${10 - G}" marker-end="url(#ar)"/>`;
  const dx = X(5) + W / 2, dy = Y2 + H / 2;
  return `<div class="flowwrap"><svg class="flow" viewBox="0 0 1052 322"><defs><marker id="ar" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z"/></marker></defs>
  <g class="lines">${[0, 1, 2, 3, 4].map(right).join("")}<path d="M${dx} ${Y1 + H + 3}V${dy - 47}" marker-end="url(#ar)"/>${[5, 4, 3, 2].map((i) => (i === 5 ? `<path d="M${dx - 75} ${dy}h${10 - G}" marker-end="url(#ar)"/>` : left(i))).join("")}<path d="M${dx} ${dy + 43}V${Y3 - 6}" marker-end="url(#ar)"/></g>
  ${["New", "Met", "Qualified", "Demo", "Proposal", "Negotiation"].map((s, i) => node(i, Y1, s, "s" + i)).join("")}
  <path class="ask" d="M${dx} ${dy - 40}L${dx + 72} ${dy}L${dx} ${dy + 40}L${dx - 72} ${dy}z"/><text x="${dx}" y="${dy - 3}" text-anchor="middle">Client</text><text x="${dx}" y="${dy + 14}" text-anchor="middle">agrees?</text>
  <text class="sub" x="${dx - 88}" y="${dy - 9}" text-anchor="middle">Yes</text><text class="sub" x="${dx + 10}" y="${dy + 62}">No</text>
  ${node(4, Y2, "Won", "good")}${node(3, Y2, "Building", "proj", "Project")}${node(2, Y2, "Delivered", "proj", "Project")}${node(1, Y2, "Closed", "proj", "Project")}${node(5, Y3, "Lost", "bad")}
  <text class="sub" x="${X(1)}" y="${Y3 + 36}">Click any box to see its list. A deal can be marked Lost at any stage.</text></svg></div>`;
}
