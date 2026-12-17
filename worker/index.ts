
import { z } from "zod";
import {
  calculate,
  defaults,
  draft,
  fy,
  ready,
  scaled,
  scope,
  serial,
  settings,
  states,
  today,
  type Settings,
  type Invoice,
} from "../src/core";
import { pdf } from "./pdf";
type Env = { DB: D1Database; ASSETS: Fetcher; LIMIT: RateLimit };
const json = Response.json.bind(Response);
function fail(message: string, status = 400): never {
  throw json({ error: message }, { status });
}
function file(data: BodyInit, type: string, name: string) {
  return new Response(data, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": 'attachment; filename="' + name + '"',
    },
  });
}
type Row = {
  invoice_number: string;
  id: string;
  business_snapshot: string;
  invoice_snapshot: string;
  status: string;
  cancellation_reason: string;
};
function read(r: Row): Invoice {
  return {
    ...JSON.parse(r.invoice_snapshot),
    s: JSON.parse(r.business_snapshot),
    number: r.invoice_number,
    id: r.id,
    status: r.status,
    reason: r.cancellation_reason,
  };
}
async function api(req: Request, { DB }: Env, url: URL) {
  const route = req.method + " " + url.pathname.slice(5),
    params = Object.fromEntries(url.searchParams);
  const sql = (q: string, ...args: unknown[]) => DB.prepare(q).bind(...args);
  async function body() {
    if (!req.headers.get("content-type")?.startsWith("application/json"))
      fail("Expected JSON", 415);
    if (Number(req.headers.get("Content-Length")) > 500000)
      fail("Request too large", 413);
    const raw = await req.text();
    if (raw.length > 250000) fail("Request too large", 413);
    try {
      return JSON.parse(raw);
    } catch {
      fail("Invalid JSON");
    }
  }
  const saved = await sql(
    "SELECT value FROM business_settings WHERE key='business'",
  ).first<string>("value");
  const s: Settings = saved ? JSON.parse(saved) : defaults;
  const date = today();
  async function next(day: string) {
    const last = await sql(
      "SELECT sequence_number FROM invoice_sequences WHERE financial_year=?",
      scope(s, day),
    ).first<number>("sequence_number");
    return serial(s, day, Math.max(+s.start, (last || 0) + 1));
  }
  if (route === "GET settings")
    return json({
      s,
      next: await next(z.iso.date().parse(params.date ?? date)),
    });
  if (route === "PUT settings") {
    const value = settings.parse(await body());
    await DB.batch([
      sql(
        "INSERT OR REPLACE INTO business_settings(key,value) VALUES ('business',?)",
        JSON.stringify(value),
      ),
      sql(
        "INSERT INTO audit_logs(action,details) VALUES ('Settings updated','Business')",
      ),
    ]);
    return json(value);
  }
  const columns =
    "id,invoice_number,invoice_date,customer_name,customer_phone,taxable_amount,(cgst_amount+sgst_amount+igst_amount) gst,grand_total,status,cancellation_reason";
  if (route === "GET dashboard") {
    const stats = await sql(
      `SELECT count(*) count,count(*) FILTER(WHERE invoice_date=?) daily,
coalesce(sum(grand_total) FILTER(WHERE status='Issued' AND invoice_date=?),0) billing,
coalesce(sum(grand_total) FILTER(WHERE status='Issued' AND invoice_date LIKE ?),0) monthly,
coalesce(sum(grand_total) FILTER(WHERE status='Issued'),0) total FROM invoices`,
      date,
      date,
      date.slice(0, 7) + "%",
    ).first();
    return json({
      ...stats,
      next: await next(date),
      rows: (
        await sql(
          "SELECT " + columns + " FROM invoices ORDER BY rowid DESC LIMIT 5",
        ).all()
      ).results,
    });
  }
  if (route === "POST invoices") {
    const d = draft.parse(await body());
    function replay(previous: Row) {
      const original = read(previous);
      if (JSON.stringify(original.d) !== JSON.stringify(d))
        fail(
          "This draft was already issued as " +
            original.number +
            ". Check Recent Transactions before creating another invoice.",
          409,
        );
      return json(original);
    }
    const existing = await sql(
      "SELECT * FROM invoices WHERE idempotency_key=?",
      d.key,
    ).first<Row>();
    if (existing) return replay(existing);
    if (!ready(s))
      fail(
        "Complete business name, address, phone, state and GSTIN in Business Settings before issuing.",
      );
    const c = calculate(d, s);
    if (c.total <= 0 || c.total >= 1e13 || c.items.some((x) => x <= 0))
      fail(
        "Each product must be worth at least one paise. Check the invoice total.",
      );
    const id = crypto.randomUUID(),
      group = scope(s, d.date);
    const values = [
      d.date,
      fy(d.date),
      d.name,
      d.address,
      d.phone,
      d.gstin,
      d.state,
      states[d.state],
      d.supply,
      d.transport,
      d.gr,
      d.transportPhone,
      c.subtotal,
      c.making,
      c.taxable,
      c.rates[0],
      c.cgst,
      c.rates[1],
      c.sgst,
      c.rates[2],
      c.igst,
      c.round,
      c.total,
      c.words,
      JSON.stringify(s),
      JSON.stringify({ d, c }),
      d.key,
    ];
    const items = d.items.map((i, k) => [
      k + 1,
      i.description,
      i.hsn,
      scaled(i.qty, 3),
      i.unit,
      scaled(i.rate),
      c.items[k],
    ]);
    try {
      const result = await DB.batch([
        sql(
          `INSERT INTO invoice_sequences(financial_year,sequence_number) VALUES (?,?) ON CONFLICT(financial_year) DO UPDATE SET sequence_number=max(sequence_number+1,excluded.sequence_number),updated_at=CURRENT_TIMESTAMP`,
          group,
          +s.start,
        ),
        sql(
          `INSERT INTO invoices(id,invoice_number,invoice_date,financial_year,customer_name,customer_address,customer_phone,customer_gstin,customer_state,customer_state_code,place_of_supply,transport,gr_number,transport_phone,subtotal,making_charges,taxable_amount,cgst_rate,cgst_amount,sgst_rate,sgst_amount,igst_rate,igst_amount,round_off,grand_total,amount_in_words,business_snapshot,invoice_snapshot,idempotency_key)
SELECT ?,? || printf('%04d',sequence_number),${values.map(() => "?")} FROM invoice_sequences WHERE financial_year=? RETURNING *`,
          id,
          serial(s, d.date, 0).slice(0, -4),
          ...values,
          group,
        ),
        sql(
          `INSERT INTO invoice_items(invoice_id,serial_number,description,hsn_code,quantity,unit,rate,amount) SELECT ?,${[0, 1, 2, 3, 4, 5, 6].map((n) => "json_extract(value,'$[" + n + "]')")} FROM json_each(?)`,
          id,
          JSON.stringify(items),
        ),
        sql(
          "INSERT INTO audit_logs(invoice_id,action,details) VALUES (?,'Issued',?)",
          id,
          d.key,
        ),
      ]);
      return json(read(result[1].results[0] as Row), { status: 201 });
    } catch (e) {
      const previous = await sql(
        "SELECT * FROM invoices WHERE idempotency_key=?",
        d.key,
      ).first<Row>();
      if (previous) return replay(previous);
      throw e;
    }
  }
  if (route === "GET backup") {
    const names = [
      "business_settings",
      "invoices",
      "invoice_items",
      "invoice_sequences",
      "audit_logs",
    ];
    const data = await DB.batch(names.map((n) => sql("SELECT * FROM " + n)));
    return file(
      JSON.stringify(
        Object.fromEntries(names.map((n, i) => [n, data[i].results])),
      ),
      "application/json",
      "Shivalik-" + date + ".json",
    );
  }
  if (route === "GET invoices" || route === "GET invoices/export") {
    const clauses = ["1"],
      args: string[] = [];
    function add(q: string, v: string) {
      clauses.push(q);
      args.push(v);
    }
    if (params.q)
      add(
        "instr(lower(invoice_number||' '||customer_name||' '||customer_phone),lower(?))>0",
        z.string().max(150).parse(params.q),
      );
    if (params.status)
      add("status=?", z.enum(["Issued", "Cancelled"]).parse(params.status));
    for (const [key, op] of [
      ["date", "="],
      ["from", ">="],
      ["to", "<="],
    ])
      if (params[key])
        add("invoice_date" + op + "?", z.iso.date().parse(params[key]));
    if (params.month)
      add(
        "substr(invoice_date,1,7)=?",
        z
          .string()
          .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
          .parse(params.month),
      );
    const where = " FROM invoices WHERE " + clauses.join(" AND ");
    const query = "SELECT " + columns + where + " ORDER BY rowid DESC";
    if (route.endsWith("export")) {
      const rows = (await sql(query, ...args).all()).results;
      const escape = (v: unknown) => {
        const t = String(v ?? "");
        return (
          '"' +
          (/^\s*[=+@-]/.test(t) ? "'" : "") +
          t.replaceAll('"', '""') +
          '"'
        );
      };
      return file(
        "\uFEFFInvoice,Date,Name,Phone,Taxable,GST,Total,Status,Reason\r\n" +
          rows
            .map((r) =>
              [
                r.invoice_number,
                r.invoice_date,
                r.customer_name,
                r.customer_phone,
                ...[r.taxable_amount, r.gst, r.grand_total].map((n) =>
                  (Number(n) / 100).toFixed(2),
                ),
                r.status,
                r.cancellation_reason,
              ]
                .map(escape)
                .join(","),
            )
            .join("\r\n"),
        "text/csv;charset=utf-8",
        "Invoices.csv",
      );
    }
    const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(1e7)
      .parse(params.page ?? 1);
    const [summary, list] = await DB.batch([
      sql(
        "SELECT count(*) count,coalesce(sum(taxable_amount),0) taxable,coalesce(sum(cgst_amount+sgst_amount+igst_amount),0) gst,coalesce(sum(grand_total),0) total" +
          where,
        ...args,
      ),
      sql(query + " LIMIT 10 OFFSET ?", ...args, (page - 1) * 10),
    ]);
    return json({ ...(summary.results[0] as object), rows: list.results });
  }
  const match = /^\/api\/invoices\/([a-f0-9-]+)(?:\/(pdf|cancel))?$/.exec(
    url.pathname,
  );
  if (!match) fail("Unknown route", 404);
  const [, id, action] = match;
  if (action === "cancel" && req.method === "POST") {
    const { reason } = z
      .object({ reason: z.string().trim().min(1).max(300) })
      .parse(await body());
    const r = await sql(
      "UPDATE invoices SET status='Cancelled',cancellation_reason=?,cancelled_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='Issued'",
      reason,
      id,
    ).run();
    if (!r.meta.changes) fail("Invoice missing or already cancelled", 409);
    return json({ ok: true });
  }
  if (req.method !== "GET" || action === "cancel")
    fail("Method not allowed", 405);
  const row = await sql("SELECT * FROM invoices WHERE id=?", id).first<Row>();
  if (!row) fail("Invoice not found", 404);
  const invoice = read(row);
  if (action === "pdf")
    return file(
      (await pdf(invoice)) as BodyInit,
      "application/pdf",
      "Shivalik-Jewellers-" + invoice.number.replace(/[^\w-]/g, "-") + ".pdf",
    );
  return json(invoice);
}
export default {
  async fetch(req: Request, env: Env) {
    let res: Response;
    try {
      const url = new URL(req.url);
      if (url.pathname.startsWith("/api/")) {
        if (
          (req.headers.has("origin") &&
            req.headers.get("origin") !== url.origin) ||
          req.headers.get("sec-fetch-site") === "cross-site" ||
          (req.method !== "GET" && !req.headers.has("origin"))
        )
          fail("Same-origin requests required", 403);
        if (
          !(
            await env.LIMIT.limit({
              key: req.headers.get("cf-connecting-ip") || "local",
            })
          ).success
        )
          fail("Too many requests. Try again in one minute.", 429);
        res = await api(req, env, url);
      } else {
        const asset = await env.ASSETS.fetch(req);
        res = new Response(asset.body, asset);
      }
    } catch (e) {
      res =
        e instanceof Response
          ? e
          : e instanceof z.ZodError
            ? json(
                {
                  error: e.issues
                    .slice(0, 4)
                    .map((i) => i.path.join(".") + " " + i.message)
                    .join(" • "),
                },
                { status: 422 },
              )
            : json(
                { error: "Operation failed. Please retry." },
                { status: 500 },
              );
    }
    for (const [k, v] of Object.entries({
      "Cache-Control": new URL(req.url).pathname.startsWith("/assets/")
        ? "public,max-age=31536000,immutable"
        : "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy":
        "default-src 'self'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; frame-src 'self' blob:; object-src 'self' blob:; base-uri 'none'",
    }))
      res.headers.set(k, v);
    return res;
  },
};
