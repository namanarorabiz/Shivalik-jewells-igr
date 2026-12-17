import { test } from "node:test";
import assert from "node:assert/strict";
import { defaults, fresh, calculate, fy, rs, serial, draft } from "../src/core";
import { pdf } from "../worker/pdf";
import { PDFDocument } from "pdf-lib";
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
const s = { ...defaults, state: "Punjab" };
const d = {
  ...fresh(s),
  name: "Example",
  address: "Address",
  items: [
    {
      ...fresh(s).items[0],
      description: "Gold Ring 22K",
      qty: "10.500",
      rate: "12000",
    },
  ],
};
test("making charges, intra-state, inter-state and manual override", () => {
  const c = calculate({ ...d, making: "1000.00", round: "-0.05" }, s);
  assert.deepEqual(
    [c.subtotal, c.taxable, c.cgst, c.sgst, c.igst, c.total],
    [12600000, 12700000, 190500, 190500, 0, 13080995],
  );
  const i = calculate({ ...d, supply: "Delhi" }, s);
  assert.deepEqual([i.cgst, i.sgst, i.igst], [0, 0, 378000]);
  assert.equal(calculate({ ...d, mode: "No GST" }, s).total, 12600000);
  assert.equal(calculate({ ...d, mode: "IGST", igst: "5" }, s).igst, 630000);
});
test("decimal rounding, multiple items, lakh and crore", () => {
  const item = { ...d.items[0], qty: "0.005", rate: "1.00" };
  assert.equal(calculate({ ...d, items: [item, item] }, s).total, 2);
  const c = calculate({ ...d, mode: "No GST", round: "-549.50" }, s);
  assert.equal(rs(c.total), "₹1,25,450.50");
  assert.equal(
    c.words,
    "Rupees One Lakh Twenty-Five Thousand Four Hundred Fifty and Fifty Paise Only.",
  );
  assert.match(
    calculate({ ...d, mode: "No GST", making: "9874000" }, s).words,
    /One Crore Only/,
  );
  assert.equal(
    draft.safeParse({ ...d, items: [{ ...item, qty: "0.0005" }] }).success,
    false,
  );
});
test("April rollover and continuous numbers", () => {
  assert.equal(fy("2026-03-31"), "2025-26");
  assert.equal(
    serial({ ...s, annual: "Financial year" }, "2026-04-01", 1),
    "SJ/2627/0001",
  );
  assert.equal(serial(s, d.date, 15), "SJ/0015");
});
test("A4 PDF pagination with long fields", async () => {
  const long = {
    ...d,
    address: "Long address with street information ".repeat(9),
    items: Array(32).fill({
      ...d.items[0],
      description: "Handmade Gold Ring with intricate details ".repeat(7),
    }),
  };
  const data = await pdf({
    s,
    d: long,
    c: calculate(long, s),
    number: "SJ/0001",
  });
  const doc = await PDFDocument.load(data);
  assert.ok(doc.getPageCount() > 1);
  assert.equal(Math.round(doc.getPage(0).getWidth()), 595);
  if (process.env.PDF_CHECK) {
    writeFileSync("/tmp/long.pdf", data);
    const t = execFileSync("pdftotext", [
      "-layout",
      "/tmp/long.pdf",
      "-",
    ]).toString();
    assert.equal(t.match(/DESCRIPTION OF GOODS/g)?.length, doc.getPageCount());
    assert.equal(t.match(/Authorised Signatory/g)?.length, 1);
    assert.equal(t.match(/Handmade/g)?.length, 224);
  }
});
