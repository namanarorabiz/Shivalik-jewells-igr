
import { z } from "zod";
export const states: Record<string, string> = {};
"Jammu and Kashmir|Himachal Pradesh|Punjab|Chandigarh|Uttarakhand|Haryana|Delhi|Rajasthan|Uttar Pradesh|Bihar|Sikkim|Arunachal Pradesh|Nagaland|Manipur|Mizoram|Tripura|Meghalaya|Assam|West Bengal|Jharkhand|Odisha|Chhattisgarh|Madhya Pradesh|Gujarat||Dadra and Nagar Haveli and Daman and Diu|Maharashtra||Karnataka|Goa|Lakshadweep|Kerala|Tamil Nadu|Puducherry|Andaman and Nicobar Islands|Telangana|Andhra Pradesh|Ladakh"
  .split("|")
  .forEach((n, i) => {
    if (n) states[n] = String(i + 1).padStart(2, "0");
  });
export const units = ["Gram", "Kilogram", "Piece", "Tola", "Other"] as const;
export const defaults = {
  name: "SHIVALIK JEWELLERS",
  address: "",
  phone: "",
  alternate: "",
  email: "",
  gstin: "",
  state: "",
  pin: "",
  holder: "",
  bank: "",
  account: "",
  ifsc: "",
  prefix: "SJ",
  start: "1",
  annual: "Continuous",
  hsn: "7113",
  gst: "3",
  cgst: "1.5",
  sgst: "1.5",
  igst: "3",
  unit: "Gram",
  jurisdiction: "",
  terms:
    "1. Subject to applicable jurisdiction only.\n2. Cheques subject to realization.\n3. Goods once sold will not be returned, subject to applicable law.",
};
export type Settings = typeof defaults;
const txt = (n = 80) =>
  z
    .string()
    .trim()
    .max(n)
    .regex(/^[ -~\n -ÿ₹’‘“”–—]*$/, "Use Latin text and standard punctuation");
const state = z
  .string()
  .refine((s) => Object.hasOwn(states, s), "Select an Indian state");
const gstin = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^([0-9]{2}[A-Z]{5}\d{4}[A-Z][A-Z0-9]Z[A-Z0-9])?$/, "Invalid GSTIN");
const phone = z
  .string()
  .trim()
  .regex(/^([+\d ()-]{7,20})?$/, "Invalid phone")
  .refine(
    (v) => !v || v.replace(/\D/g, "").length >= 7,
    "Enter at least seven digits",
  );
const hsn = z.string().regex(/^\d{4}(\d{2}){0,2}$/, "Use 4, 6 or 8 HSN digits");
const rate = z
  .string()
  .regex(/^\d{1,3}(\.\d{1,2})?$/, "Enter a percentage with up to two decimals")
  .refine((s) => +s <= 100);
const taxes = { cgst: rate, sgst: rate, igst: rate };
export const settings = z
  .object({
    name: txt(70).min(1),
    address: txt(210),
    phone,
    alternate: phone,
    email: z.union([z.literal(""), z.email().max(75)]),
    gstin,
    state: state.or(z.literal("")),
    pin: z.string().regex(/^(\d{6})?$/),
    holder: txt(),
    bank: txt(),
    account: txt(36),
    ifsc: z.string().regex(/^([A-Z]{4}0[A-Z0-9]{6})?$/),
    prefix: z.string().regex(/^[A-Za-z0-9-]{1,6}$/),
    start: z.string().regex(/^[1-9]\d{0,7}$/),
    annual: z.enum(["Continuous", "Financial year"]),
    hsn,
    gst: rate,
    ...taxes,
    unit: z.enum(units),
    jurisdiction: txt(45),
    terms: txt(400),
  })
  .refine(
    (s) => !s.gstin || !s.state || s.gstin.startsWith(states[s.state]),
    "GSTIN must match business state",
  );
export const ready = (s: Settings) =>
  !!(s.name && s.address && s.phone && s.gstin && s.state);
export const today = () =>
  new Date(Date.now() + 19800000).toISOString().slice(0, 10);
export function fy(d: string) {
  const y = +d.slice(0, 4) - Number(+d.slice(5, 7) < 4);
  return y + "-" + String(y + 1).slice(-2);
}
export const scope = (s: Settings, date: string) =>
  s.annual === "Continuous" ? "all" : fy(date);
export const serial = (s: Settings, date: string, n: number) =>
  s.prefix +
  "/" +
  (s.annual === "Continuous" ? "" : fy(date).replace("-", "").slice(2) + "/") +
  String(n).padStart(4, "0");
const money = z
  .string()
  .regex(/^\d{1,9}(\.\d{1,2})?$/, "Use up to two decimals");
export const draft = z
  .object({
    key: z.uuid(),
    date: z.iso
      .date()
      .min(10)
      .refine((d) => d >= "1900-01-01"),
    name: txt(100).min(1),
    address: txt(340).min(1),
    phone,
    gstin,
    state,
    supply: state,
    transport: txt(),
    gr: txt(45),
    transportPhone: phone,
    items: z
      .array(
        z.object({
          description: txt(500).min(1),
          hsn,
          qty: z
            .string()
            .regex(/^\d{1,6}(\.\d{1,3})?$/)
            .refine((s) => +s > 0),
          unit: z.enum(units),
          rate: money.refine((s) => +s > 0),
        }),
      )
      .min(1)
      .max(200),
    making: money,
    round: z.string().regex(/^-?\d{1,4}(\.\d{1,2})?$/),
    mode: z.enum(["Auto", "No GST", "CGST + SGST", "IGST"]),
    ...taxes,
  })
  .refine(
    (d) => !d.gstin || d.gstin.startsWith(states[d.state]),
    "Customer GSTIN must match state",
  );
export type Draft = z.infer<typeof draft>;
export function fresh(s: Settings): Draft {
  return {
    key: crypto.randomUUID(),
    date: today(),
    name: "",
    address: "",
    phone: "",
    gstin: "",
    state: s.state,
    supply: s.state,
    transport: "",
    gr: "",
    transportPhone: "",
    items: [
      {
        description: "",
        hsn: s.hsn,
        qty: "",
        unit: s.unit as Draft["items"][number]["unit"],
        rate: "",
      },
    ],
    making: "0",
    round: "0",
    mode: "Auto",
    cgst: s.cgst,
    sgst: s.sgst,
    igst: s.igst,
  };
}
export const fmt = (p: number) =>
  (p / 100).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
export const rs = (p: number) => "₹" + fmt(p);
function words(n: number): string {
  if (n < 20)
    return "Zero One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eighteen Nineteen".split(
      " ",
    )[n];
  if (n < 100)
    return (
      "X X Twenty Thirty Forty Fifty Sixty Seventy Eighty Ninety".split(" ")[
        Math.floor(n / 10)
      ] + (n % 10 ? "-" + words(n % 10) : "")
    );
  const k = n >= 1e7 ? 1e7 : n >= 1e5 ? 1e5 : n >= 1000 ? 1000 : 100;
  return (
    words(Math.floor(n / k)) +
    " " +
    { 100: "Hundred", 1000: "Thousand", 100000: "Lakh", 10000000: "Crore" }[k] +
    (n % k ? " " + words(n % k) : "")
  );
}
export const scaled = (s: string, d = 2) => {
  const [a, b = ""] = s.replace("-", "").split(".");
  return (
    Number(a + b.padEnd(d, "0").slice(0, d)) * (s.startsWith("-") ? -1 : 1) || 0
  );
};
const mul = (a: number, b: number, k: bigint) =>
  Number((BigInt(a) * BigInt(b) + k / 2n) / k);
export const structure = (d: Draft, s: Settings) =>
  d.mode === "Auto" ? (d.supply === s.state ? "CGST + SGST" : "IGST") : d.mode;
export function calculate(d: Draft, s: Settings) {
  const items = d.items.map((i) =>
    mul(scaled(i.qty, 3), scaled(i.rate), 1000n),
  );
  const subtotal = items.reduce((a, b) => a + b, 0),
    making = scaled(d.making),
    taxable = subtotal + making,
    round = scaled(d.round);
  const mode = structure(d, s);
  const rates = [
    mode === "CGST + SGST" ? d.cgst : "0",
    mode === "CGST + SGST" ? d.sgst : "0",
    mode === "IGST" ? d.igst : "0",
  ].map((v) => scaled(v));
  const [cgst, sgst, igst] = rates.map((v) => mul(taxable, v, 10000n));
  const total = taxable + cgst + sgst + igst + round;
  return {
    items,
    subtotal,
    making,
    taxable,
    round,
    rates,
    cgst,
    sgst,
    igst,
    total,
    words:
      total >= 0 && total < 1e13
        ? "Rupees " +
          words(Math.floor(total / 100)) +
          (total % 100 ? " and " + words(total % 100) + " Paise" : "") +
          " Only."
        : "Invalid total",
  };
}
export type Invoice = {
  s: Settings;
  d: Draft;
  c: ReturnType<typeof calculate>;
  number: string;
  id?: string;
  status?: string;
  reason?: string;
};
