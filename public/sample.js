// Made-up data for the preview. It lives only in this browser tab and is never sent to the server.
export function sampleState(me, real) {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = (l) => l[Math.floor(rnd() * l.length)];
  const day = 864e5, now = Date.now(), at = (d) => new Date(now - d * day).toISOString(), date = (d) => { const x = new Date(now + d * day); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };
  const users = [{ ...me, active: 1 }, { id: 9001, name: "Sample Priya", email: "priya@example.com", role: "member", active: 1 }, { id: 9002, name: "Sample Arun", email: "arun@example.com", role: "member", active: 1 }];
  const S = { ...real, me, users, companies: [], deals: [], activities: [], projects: [], tasks: [] }, st = real.stages;
  const A = ["Northline", "Bluepeak", "Cedar", "Orbit", "Silverline", "Greenfield", "Maple", "Summit", "Harbour", "Brightway", "Stonebridge", "Lakeside"], B = [["Textiles", "Manufacturing"], ["Traders", "Trading and distribution"], ["Clinic", "Healthcare"], ["Logistics", "Logistics"], ["Foods", "Manufacturing"]];
  const base = (id, t, by) => ({ id, rev: 1, deleted: 0, created_at: t, updated_at: t, created_by: by });
  let act = 0; const log = (d, type, text, t, by) => S.activities.push({ ...base(++act, t, by), deal_id: d, type, text });
  for (let i = 1; i <= 46; i++) {
    const b = B[i % 5], age = Math.floor(4 + ((46 - i) / 46) * 330 + rnd() * 12), owner = users[i % 3].id, sol = pick(["ERP", "ERP", "CRM", "Website", "Custom software"]);
    S.companies.push({ ...base(i, at(age), owner), name: `${A[i % 12]} ${b[0]}${i > 12 ? " " + (Math.floor(i / 12) + 1) : ""}`, industry: b[1], city: pick(["Coimbatore", "Tiruppur", "Erode", "Chennai", "Salem"]), contact: `Contact ${i}`, role: pick(["Owner", "Purchase Manager", "Operations Head"]), phone: `90000${String(10000 + i)}`, email: `contact${i}@example.com`, source: pick(["Direct visit", "Direct visit", "Referral", "Referral", "Website", "WhatsApp", "Event"]), notes: "" });
    const r = rnd(), old = age > 70, end = old ? (r < 0.42 ? "Won" : r < 0.8 ? "Lost" : null) : null, last = end === "Won" ? 5 : Math.min(5, Math.floor(rnd() * 6)), value = Math.round((60 + rnd() * 540) / 10) * 10000;
    log(i, "System", `Deal created at ${st[0]}`, at(age), owner); let t = age;
    for (let k = 1; k <= last; k++) { t = Math.max(1, t - (3 + rnd() * 9)); log(i, "System", `${st[k - 1]} → ${st[k]}`, at(t), owner); if (rnd() > 0.5) log(i, pick(["Meeting", "Call", "WhatsApp", "Demo"]), pick(["Discussed the requirement with the owner.", "Asked for a written price.", "Shared the demo link.", "They will confirm after the team meeting."]), at(t - 0.2), owner); }
    const why = pick(["Budget too low", "Chose another vendor", "Postponed to next year"]);
    if (end) { t = Math.max(0.5, t - 4 - rnd() * 8); log(i, "System", `${st[last]} → ${end}${end === "Lost" ? ": " + why : ""}`, at(t), owner); }
    S.deals.push({ ...base(i, at(age), owner), company_id: i, title: `${sol} for ${b[1].toLowerCase()}`, need: "Stock and billing do not match", solution: sol, value, timeline: "3 months", decision_maker: `Contact ${i}`, stage: end || st[last], owner_id: owner, next_action: end ? "" : pick(["Send written price", "Visit their office", "Share demo link", "Call for a decision"]), next_date: end ? "" : date(Math.floor(rnd() * 11) - 2), lost_reason: end === "Lost" ? why : "" });
    if (end === "Won") { const s = t > 120 ? "Closed" : t > 60 ? "Delivered" : "In progress"; S.projects.push({ ...base(i, at(t), owner), company_id: i, deal_id: i, name: `${sol} for ${b[1].toLowerCase()}`, scope: "", status: s, owner_id: owner, deadline: date(30 - Math.floor(t / 4)), amount: value, received: s === "Closed" ? value : Math.round((value * (0.3 + rnd() * 0.4)) / 1000) * 1000, link: "" }); }
  }
  ["Finalise screen designs", "Set up the database", "Collect logo and content", "Prepare training notes", "Test invoice printing"].forEach((title, i) => S.tasks.push({ ...base(i + 1, at(5), me.id), title, owner_id: users[i % 3].id, due: date(i - 1), done: i === 4 ? 1 : 0, project_id: S.projects.at(-1 - (i % 3))?.id ?? null }));
  S.activities.sort((a, b) => b.created_at.localeCompare(a.created_at)); S.deals.reverse(); S.companies.reverse(); S.projects.reverse();
  return S;
}
