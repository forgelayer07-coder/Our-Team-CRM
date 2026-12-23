// Charts, drawn as plain SVG. Text passed in is escaped here.
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const COLORS = [0, 1, 2, 3, 4, 5].map((i) => `var(--c${i})`), GREY = "var(--c-grey)";
const tip = (t) => `data-tip="${esc(t)}" tabindex="0" role="img" aria-label="${esc(t)}"`;
const key = (c) => `<svg class="key" width="8" height="8" aria-hidden="true"><rect width="8" height="8" rx="2" fill="${c}"/></svg>`;
export const line = (pct, color = "var(--c0)") => `<svg class="barline" viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="4" fill="var(--track)"/><rect width="${Math.max(0, Math.min(100, pct))}" height="4" fill="${color}"/></svg>`;

// Each name keeps its own colour, whatever the filter. The last name ("Other") and anything unknown are grey.
export function donut(names, values, unit) {
  const parts = names.map((n, i) => ({ n: i === names.length - 1 ? "Other or not set" : n, v: 0, c: i === names.length - 1 ? GREY : COLORS[i] }));
  for (const v of values) (parts[names.indexOf(v)] || parts.at(-1)).v++;
  const total = values.length, list = parts.filter((p) => p.v), pct = (v) => Math.round((v / total) * 100) + "%";
  if (!total) return '<p class="none">No deals in this period.</p>';
  if (list.length === 1 && list[0].c === GREY) return `<p class="none">Nothing to compare yet. All ${total} ${esc(unit)} are "Other" or not set.</p>`;
  let a = -Math.PI / 2;
  const pt = (r, t) => `${(80 + r * Math.cos(t)).toFixed(2)} ${(80 + r * Math.sin(t)).toFixed(2)}`;
  const arcs = list.map((p) => {
    const b = a + (p.v / total) * Math.PI * 2, big = b - a > Math.PI ? 1 : 0, t = tip(`${p.n}: ${p.v} (${pct(p.v)})`);
    const s = list.length === 1 ? `<circle class="mark" cx="80" cy="80" r="68" fill="none" stroke="${p.c}" stroke-width="16" ${t}/>`
      : `<path class="mark" d="M${pt(76, a)}A76 76 0 ${big} 1 ${pt(76, b)}L${pt(60, b)}A60 60 0 ${big} 0 ${pt(60, a)}Z" fill="${p.c}" stroke="var(--surface)" stroke-width="2" ${t}/>`;
    a = b; return s;
  }).join("");
  return `<div class="donut"><svg viewBox="0 0 160 160">${arcs}<text x="80" y="84" class="big" text-anchor="middle">${total}</text><text x="80" y="101" text-anchor="middle">${esc(unit)}</text></svg><ul>${[...list].sort((x, y) => (x.c === GREY) - (y.c === GREY) || y.v - x.v).map((p) => `<li>${key(p.c)}<span>${esc(p.n)}</span><b>${p.v}</b><em>${pct(p.v)}</em></li>`).join("")}</ul></div>`;
}

// The band narrows as deals drop out. values: how many reached each step.
export function funnel(values) {
  const W = 100, max = Math.max(1, ...values), h = values.map((v) => (v ? Math.max(1.5, (v / max) * 46) : 0.5));
  return `<svg class="funnelband" viewBox="0 0 ${values.length * W} 100" preserveAspectRatio="none" aria-hidden="true">${values.map((_, i) => {
    const x = i * W, a = h[i], b = h[i + 1] ?? a, m = x + W * 0.72;
    return `<path d="M${x} ${50 - a}H${x + W * 0.45}C${m} ${50 - a} ${m} ${50 - b} ${x + W} ${50 - b}V${50 + b}C${m} ${50 + b} ${m} ${50 + a} ${x + W * 0.45} ${50 + a}H${x}Z" fill="var(--c0)" fill-opacity="${(0.22 + i * 0.11).toFixed(2)}"/>`;
  }).join("")}</svg>`;
}

const step = (max) => { const p = 10 ** Math.floor(Math.log10(max)), n = max / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 4 ? 4 : n <= 5 ? 5 : 10) * p; };
// rows: [label, a, b]. Two lines on one axis.
export function trend(rows, names, fmt, W) {
  const H = 232, L = 58, R = 12, T = 12, B = 28, top = step(Math.max(1, ...rows.flatMap((r) => [r[1], r[2]]))), bw = (W - L - R) / rows.length;
  const X = (i) => L + bw * i + bw / 2, Y = (v) => T + (1 - v / top) * (H - T - B), every = Math.ceil(rows.length / Math.max(2, Math.floor((W - L) / 72)));
  const path = (k) => rows.map((r, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(r[k]).toFixed(1)}`).join("");
  return `<p class="legend">${key("var(--c0)")}${esc(names[0])}${key("var(--c2)")}${esc(names[1])}</p><svg class="trend" viewBox="0 0 ${W} ${H}">
    ${[0, 0.25, 0.5, 0.75, 1].map((f) => `<path class="gridline" d="M${L} ${Y(top * f)}H${W - R}"/><text x="${L - 10}" y="${Y(top * f) + 4}" text-anchor="end">${esc(fmt(top * f))}</text>`).join("")}
    <path d="${path(1)}V${Y(0)}H${X(0)}Z" fill="var(--c0)" fill-opacity=".09"/><path class="ln" d="${path(1)}" stroke="var(--c0)"/><path class="ln" d="${path(2)}" stroke="var(--c2)"/>
    ${rows.map((r, i) => `${i % every === 0 ? `<text x="${X(i)}" y="${H - 8}" text-anchor="middle">${esc(r[0])}</text>` : ""}<g class="hit" ${tip(`${r[0]}: ${names[0]} ${fmt(r[1])}, ${names[1]} ${fmt(r[2])}`)}><rect x="${X(i) - bw / 2}" y="${T}" width="${bw}" height="${H - T - B}" fill="transparent"/><path d="M${X(i)} ${T}V${Y(0)}"/><circle cx="${X(i)}" cy="${Y(r[1])}" r="4" fill="var(--c0)"/><circle cx="${X(i)}" cy="${Y(r[2])}" r="4" fill="var(--c2)"/></g>`).join("")}</svg>
    <details class="astable"><summary>View as table</summary><table class="data plain"><thead><tr><th>Period</th><th class="num">${esc(names[0])}</th><th class="num">${esc(names[1])}</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r[0])}</td><td class="num">${esc(fmt(r[1]))}</td><td class="num">${esc(fmt(r[2]))}</td></tr>`).join("")}</tbody></table></details>`;
}
