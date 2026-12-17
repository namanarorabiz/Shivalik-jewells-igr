import { PDFDocument, StandardFonts, type PDFPage } from "pdf-lib";
import { fmt, scaled, states, type Invoice } from "../src/core";
export async function pdf({ s, d, c, number }: Invoice) {
  const doc = await PDFDocument.create();
  const normal = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const H = 841.89,
    L = 28,
    R = 567,
    X = [L, 66, 238, 330, 395, 459, 545, R];
  let p: PDFPage;
  const clean = (t: string) =>
    t.replaceAll("₹", "Rs.").replace(/[\u0000-\u001f\u00ad]/g, " ");
  function line(x: number, y: number, r: number, b = y, dotted = false) {
    p.drawLine({
      start: { x, y: H - y },
      end: { x: r, y: H - b },
      thickness: dotted ? 0.5 : 0.72,
      dashArray: dotted ? [1, 1.6] : undefined,
    });
  }
  function put(
    t: string,
    x: number,
    y: number,
    r: number,
    size = 10,
    strong = false,
    align = "center",
  ) {
    const font = strong ? bold : normal;
    t = clean(t);
    const w = font.widthOfTextAtSize(t, 1);
    size = Math.min(size, (r - x - 5) / (w || 1));
    p.drawText(t, {
      font,
      size,
      x:
        align === "left"
          ? x + 3
          : align === "right"
            ? r - 3 - size * w
            : (x + r - size * w) / 2,
      y: H - y,
    });
  }
  function wrap(text: string, width: number, size: number, max: number) {
    let lines: string[] = [];
    for (const para of text.split("\n")) {
      let current = "";
      for (const word of para.split(/\s+/)) {
        if (
          normal.widthOfTextAtSize(clean(current + " " + word), size) > width &&
          current
        ) {
          lines.push(current);
          current = "";
        }
        for (const char of word) {
          if (normal.widthOfTextAtSize(clean(current + char), size) > width) {
            lines.push(current);
            current = "";
          }
          current += char;
        }
        current += " ";
      }
      lines.push(current.trim());
    }
    if (lines.length > max) {
      const t = text.replace(/\s+/g, " "),
        len = Math.ceil(t.length / max);
      lines = Array.from({ length: max }, (_, i) =>
        t.slice(i * len, i * len + len),
      );
    }
    return lines;
  }
  const address = wrap(d.address, 223, 9, 8);
  const top = 260 + Math.max(0, address.length - 2) * 16;
  function header() {
    p = doc.addPage([595.28, H]);
    put("TAX INVOICE", L, 38, R, 12, true);
    line(258, 40, 337);
    put(
      "Date: " + d.date.split("-").reverse().join("-"),
      L,
      52,
      199,
      10,
      true,
      "left",
    );
    put("INVOICE NO. " + number, 391, 52, R, 10, true, "right");
    put(s.name.toUpperCase(), L, 75, R, 25, true);
    const addr = wrap(
      [s.address, s.pin].filter(Boolean).join(" - "),
      525,
      12,
      2,
    );
    addr.forEach((v, i) => put(v, L, 91 + i * 12, R, 12));
    put(
      "Ph. No.: " +
        [s.phone, s.alternate].filter(Boolean).join(", ") +
        " | Email: " +
        s.email,
      L,
      addr.length > 1 ? 116 : 107,
      R,
      12,
    );
    put("GSTIN No.: " + s.gstin, L, addr.length > 1 ? 130 : 123, R, 12);
    line(L, 137, R);
    line(322, 145, 322, top - 16);
    function field(label: string, t: string, x: number, y: number, r: number) {
      const a = x + bold.widthOfTextAtSize(label, 9) + 6;
      put(label, x, y, a, 9, true, "left");
      line(a, y + 2, r, y + 2, true);
      put(t, a, y, r, 9, false, "left");
    }
    field("Name:", d.name, L, 160, 315);
    address
      .concat(address.length < 2 ? [""] : [])
      .forEach((a, i) => field(i ? "" : "Address:", a, L, 178 + i * 16, 315));
    field(
      "State code:",
      (states[d.state] || "") + "  " + d.state,
      L,
      top - 47,
      315,
    );
    field("GSTIN No.:", d.gstin, L, top - 27, 315);
    [
      ["Transport:", d.transport],
      ["GR No.:", d.gr],
      ["Ph. No.:", d.transportPhone],
      ["Place of supply:", d.supply],
      ["Customer phone:", d.phone],
    ].forEach(([k, v], i) => field(k, v, 329, 160 + i * 18, R));
    line(L, top, R);
    line(L, top + 34, R);
    ["S. No.", "DESCRIPTION OF GOODS", "HSN CODE", "QTY", "RATE"].forEach(
      (v, i) => put(v, X[i], top + 21, X[i + 1], 10, true),
    );
    put("AMOUNT", 459, top + 13, R, 10, true);
    put("Rs.", 459, top + 28, 545, 10, true);
    put("P.", 545, top + 28, R, 10, true);
    return top + 53;
  }
  function close(bottom: number, last = false) {
    X.forEach((x, i) =>
      line(
        x,
        i === 6 ? top + 34 : top,
        x,
        last && i < 3 ? bottom + (end - base) / labels.length : bottom,
      ),
    );
    line(last ? 330 : L, bottom, R);
  }
  function amount(v: number, y: number, strong = false) {
    const [a, b] = fmt(v).split(".");
    put(a, 459, y, 545, strong ? 12 : 10, strong, "right");
    put(b, 545, y, R, 10, strong);
  }
  let y = header();
  for (const [i, item] of d.items.entries()) {
    const desc = wrap(
      item.description,
      162,
      10,
      Math.min(19, Math.floor((579 - top - 53) / 12)),
    );
    if (y + desc.length * 12 > 579) {
      close(732);
      put("Continued on next page", L, 754, R, 10, true, "right");
      y = header();
    }
    put(String(i + 1), L, y, 66);
    desc.forEach((v, j) => put(v, 66, y + j * 12, 238, 10, false, "left"));
    put(item.hsn, 238, y, 330);
    put(Number(item.qty).toFixed(3) + " " + item.unit, 330, y, 395, 9);
    put(fmt(scaled(item.rate)), 395, y, 459, 10, false, "right");
    amount(c.items[i], y);
    y += desc.length * 12 + 9;
  }
  const base = 582,
    end = 733;

  const labels = [
    "Sub Total",
    "Making Charges Etc.",
    ...["CGST", "SGST", "IGST"].map((v, i) => v + " " + c.rates[i] / 100 + "%"),
    ...(c.round ? ["Round Off"] : []),
    "Total",
  ];
  const values = [
    c.subtotal,
    c.making,
    c.cgst,
    c.sgst,
    c.igst,
    ...(c.round ? [c.round] : []),
    c.total,
  ];
  const h = (end - base) / labels.length;
  close(base, true);
  for (const x of [330, 395, 459, 545, R]) line(x, base, x, end);
  labels.forEach((t, i) => {
    const yy = base + i * h,
      last = i === labels.length - 1;
    if (i) line(i === 1 ? L : 330, yy, R);
    if (i === 1) {
      put("Making", 331, yy + h / 2 - 1, 395, 8, true, "left");
      put("Charges Etc.", 331, yy + h / 2 + 8, 395, 8, true, "left");
    } else put(t, 331, yy + h / 2 + 4, 395, last ? 15 : 10, true, "left");
    amount(values[i], yy + h / 2 + 4, last);
  });
  line(L, end, R);
  put("TOTAL INVOICE VALUE (IN WORDS)", L, base + h + 12, 330, 9, true, "left");
  line(194, base + h + 13, 324, base + h + 13, true);
  const words = wrap(c.words, 285, 9, 4);
  const spacing = words.length > 2 ? 10 : 15;
  for (let i = 0; i < Math.max(2, words.length); i++) {
    const yy = base + h + spacing * (i + 1) + 12;
    put(words[i] || "", L, yy, 330, 9, false, "left");
    line(L + 4, yy + 2, 324, yy + 2, true);
  }
  line(L, 664, 330);
  line(136, 664, 136, end);
  [
    ["Bank Details:", s.holder],
    ["Bank Account Number", s.account],
    ["IFSC Code", s.ifsc],
    ["Bank Name", s.bank],
  ].forEach(([k, v], i) => {
    put(k, L, 678 + i * 15, 136, 9, true, "left");
    put(v, 136, 678 + i * 15, 330, 9, false, "left");
  });
  put("Terms & Conditions", L, 747, 254, 10, true, "left");
  wrap(
    s.terms.replace(
      "applicable jurisdiction",
      s.jurisdiction
        ? s.jurisdiction + " jurisdiction"
        : "applicable jurisdiction",
    ),
    216,
    8,
    7,
  ).forEach((v, i) => put(v, L, 758 + i * 9, 254, 8, false, "left"));
  line(267, 788, 365);
  put("Receiver's Signature", 250, 802, 385, 10, true);
  put(
    "For " + (s.name === "SHIVALIK JEWELLERS" ? "Shivalik Jewellers" : s.name),
    390,
    748,
    R,
    12,
    true,
    "right",
  );
  put("Authorised Signatory", 390, 808, R, 11, true, "right");
  return doc.save();
}
