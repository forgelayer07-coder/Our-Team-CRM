// Tests the Excel and CSV reader. Usage: node --test test-import.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { guess, prepare, readCsv, readXlsx, toDate, toMoney } from "./public/sheet.js";

const S = { companies: [{ name: "Old Client", phone: "+91 90000 00009" }], stages: ["New", "Met", "Won", "Lost"], users: [{ id: 7, name: "Asha Kumar", email: "a@x.in", active: 1 }] };
const def = { deals: true, stage: "New", owner_id: 7, next_action: "Call", next_date: "2026-12-30" };

test("reads the Excel template and recognises every column", async () => {
  const f = fs.readFileSync(new URL("./public/client-template.xlsx", import.meta.url));
  const sheets = await readXlsx(f.buffer.slice(f.byteOffset, f.byteOffset + f.length));
  assert.deepEqual(sheets.map((s) => s.name), ["Clients", "How to fill"]);
  assert.equal(Object.keys(guess(sheets[0].rows).map).length, 17);
  const ex = sheets[1], g = guess(ex.rows), [r] = prepare({ ...ex, ...g }, { ...S, users: [{ id: 7, name: "Your team member's name", email: "", active: 1 }] }, def);
  assert.equal(r.status, "ok"); assert.equal(r.company.phone, "9000000001");
  assert.equal(r.deal.value, 150000); assert.equal(r.deal.next_date, "2026-12-28");
});
test("row numbers match Excel when blank rows are left out of the file", async () => {
  const xml = { "xl/workbook.xml": '<workbook><sheets><sheet name="A" sheetId="1" r:id="r1"/></sheets></workbook>', "xl/_rels/workbook.xml.rels": '<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/></Relationships>',
    "xl/worksheets/sheet1.xml": '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Company</t></is></c></row><row r="4"><c r="A4" t="inlineStr"><is><t>A &amp; B</t></is></c></row></sheetData></worksheet>' };
  const parts = [], dir = []; let at = 0; // a minimal uncompressed .xlsx
  for (const [name, body] of Object.entries(xml)) {
    const n = Buffer.from(name), b = Buffer.from(body), l = Buffer.alloc(30), d = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50); l.writeUInt16LE(n.length, 26); d.writeUInt32LE(0x02014b50); d.writeUInt32LE(b.length, 20); d.writeUInt32LE(b.length, 24); d.writeUInt16LE(n.length, 28); d.writeUInt32LE(at, 42);
    parts.push(l, n, b); dir.push(d, n); at += 30 + n.length + b.length;
  }
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(3, 10); e.writeUInt32LE(at, 16);
  const f = Buffer.concat([...parts, ...dir, e]), [s] = await readXlsx(f.buffer.slice(f.byteOffset, f.byteOffset + f.length));
  const [r] = prepare({ ...s, ...guess(s.rows) }, S, { deals: false });
  assert.equal(r.line, 4); assert.equal(r.company.name, "A & B");
});
test("refuses files that are not Excel", async () => { await assert.rejects(readXlsx(new TextEncoder().encode("hello, this is not a zip file at all").buffer), /not a valid Excel/); });
test("CSV: quotes, new lines, semicolons and a title row above the headings", () => {
  const [s] = readCsv('\ufeffClient list 2026\r\nCompany;Contact Number;Person;Remarks\r\n"A; ""B""";98765 43210;Ravi;"two\nlines"\r\n');
  const g = guess(s.rows);
  assert.equal(g.at, 1); assert.deepEqual(g.map, { name: 0, contact: 2, phone: 1, notes: 3 });
  const [r] = prepare({ ...s, ...g }, S, { deals: false });
  assert.equal(r.company.name, 'A; "B"'); assert.equal(r.company.notes, "two\nlines"); assert.equal(r.deal, undefined);
});
test("finds duplicates and unclear values", () => {
  const rows = [["Company", "Phone", "Stage", "Owner", "Value", "Date"], ["old client"], ["New A", "9000000009"], ["B", "1", "met", "asha", "1.5 lakh", "24/12/2026"], ["b"], [""], ["", "5"], ["C", "", "Maybe"], ["D", "", "", "Nobody"], ["E", "", "", "", "lots"], ["F", "", "", "", "", "31/02/2026"]].map((r) => Array.from({ length: 6 }, (_, i) => r[i] || ""));
  const r = prepare({ rows, ...guess(rows) }, S, def);
  assert.deepEqual(r.map((x) => x.status), ["skip", "skip", "ok", "skip", "error", "error", "error", "error", "error"]);
  assert.equal(r[2].deal.title, "New requirement");
  assert.deepEqual([r[2].deal.stage, r[2].deal.owner_id, r[2].deal.value, r[2].deal.next_date, r[2].line], ["Met", 7, 150000, "2026-12-24", 4]);
});
test("a deal without a title is named after the need", () => {
  const [r] = prepare({ rows: [["Company", "Requirement"], ["Z", "Stock and billing"]], at: 0, map: { name: 0, need: 1 } }, S, def);
  assert.equal(r.deal.title, "Stock and billing");
});
test("dates and amounts as people type them", () => {
  assert.deepEqual(["2026-12-24", "24-12-26", "24 Dec 2026", "46380", "5/1/2027", "12/24/2026", "soon"].map((v) => toDate(v)), ["2026-12-24", "2026-12-24", "2026-12-24", "2026-12-24", "2027-01-05", null, null]);
  assert.deepEqual(["₹1,50,000", "Rs. 500/-", "2 cr", "50k", "", "10-20"].map(toMoney), [150000, 500, 2e7, 5e4, 0, null]);
});
