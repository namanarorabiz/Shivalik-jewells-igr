import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { defaults, fresh } from "../src/core.ts";
const storage = mkdtempSync(join(tmpdir(), "shivalik-")),
  flags = ["--local", "--persist-to", storage];
const base = "http://127.0.0.1:8789";
const wrangler = "./node_modules/.bin/wrangler";
execFileSync(wrangler, ["d1", "migrations", "apply", "DB", ...flags]);
const server = spawn(
  wrangler,
  ["dev", "--port", "8789", "--inspector-port", "9239", ...flags],
  { stdio: ["ignore", "ignore", "inherit"], detached: true },
);
async function request(
  path,
  body,
  status = 200,
  method = body ? "POST" : "GET",
) {
  const r = await fetch(base + "/api/" + path, {
    method,
    headers: { Origin: base, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (r.status !== status)
    throw Error(path + " " + r.status + " " + (await r.text()));
  return r.headers.get("content-type").includes("json")
    ? r.json()
    : Buffer.from(await r.arrayBuffer());
}
try {
  for (let i = 0; i < 80; i++) {
    try {
      await fetch(base);
      break;
    } catch {
      await wait(250);
    }
  }
  assert.equal((await request("dashboard")).count, 0);
  const s = {
    ...defaults,
    address: "Test street",
    state: "Punjab",
    gstin: "03ABCDE1234F1Z2",
    phone: "1234567890",
  };
  const d = {
    ...fresh(s),
    name: "Test Buyer",
    phone: "9876543210",
    address: "Test customer street",
    items: [
      {
        ...fresh(s).items[0],
        description: "Gold Ring 22K",
        qty: "10.500",
        rate: "12000.00",
      },
    ],
    total: 1,
  };
  await request("invoices", d, 400);
  await request("settings", s, 200, "PUT");
  assert.equal((await request("settings")).s.state, "Punjab");
  await request("invoices", { ...d, items: [] }, 422);
  assert.equal(
    (
      await fetch(base + "/api/settings", {
        headers: { Origin: "https://invalid.example" },
      })
    ).status,
    403,
  );
  const first = await request("invoices", d, 201);
  assert.equal(first.number, "SJ/0001");
  assert.equal(first.c.total, 12978000);
  assert.equal((await request("invoices", d)).id, first.id);
  await request("invoices", { ...d, name: "Conflicting duplicate" }, 409);
  const results = await Promise.all(
    Array.from({ length: 10 }, () =>
      request("invoices", { ...d, key: crypto.randomUUID() }, 201),
    ),
  );
  assert.equal(new Set(results.map((x) => x.number)).size, 10);
  assert.equal((await request("dashboard")).next, "SJ/0012");
  assert.equal((await request("invoices?page=2")).rows.length, 1);
  for (const q of [
    "q=test",
    "q=98765",
    "month=" + d.date.slice(0, 7),
    "from=" + d.date + "&to=" + d.date,
    "date=" + d.date,
  ])
    assert.equal((await request("invoices?" + q)).count, 11);
  assert.equal((await request("invoices?q=SJ%2F0001")).count, 1);
  const path = "invoices/" + first.id;
  const bytes = await request(path + "/pdf");
  assert.equal(bytes.slice(0, 4).toString(), "%PDF");
  if (process.env.PDF_CHECK) writeFileSync("/tmp/sample.pdf", bytes);
  await request(path + "/cancel", { reason: "Incorrect entry" });
  await request(path + "/cancel", { reason: "Again" }, 409);
  assert.equal((await request("dashboard")).total, 129780000);
  assert.equal((await request("invoices?status=Cancelled")).total, 12978000);
  assert.match(
    (await request("invoices/export?status=Cancelled")).toString(),
    /Incorrect entry/,
  );
  await request(
    "settings",
    { ...s, name: "Changed", annual: "Financial year" },
    200,
    "PUT",
  );
  assert.equal((await request(path)).s.name, s.name);
  assert.equal((await request(path + "/pdf")).length > 500, true);
  for (const date of ["2026-03-31", "2026-04-01"])
    assert.match(
      (await request("invoices", { ...d, date, key: crypto.randomUUID() }, 201))
        .number,
      /0001$/,
    );
  const backup = await request("backup");
  assert.equal(backup.invoice_items.length, 13);
  assert.equal(backup.audit_logs.length, 16);
  console.log("D1 integration passed");
  if (process.env.BROWSER) await import("./browser.mjs");
} finally {
  process.kill(-server.pid, "SIGTERM");
}
