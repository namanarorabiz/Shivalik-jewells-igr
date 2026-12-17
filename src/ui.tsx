import { states, units, scaled } from "./core";
import type { ReactNode } from "react";
export async function api(
  path: string,
  body?: unknown,
  method = body ? "POST" : "GET",
) {
  const r = await fetch("/api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw Error((await r.json()).error || "Request failed");
  return r.json();
}
export async function download(path: string) {
  const res = await fetch("/api/" + path);
  if (!res.ok) throw Error("Download failed. Please retry.");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await res.blob());
  a.download =
    res.headers.get("content-disposition")?.split('"')[1] || "Shivalik.pdf";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export function Field({
  label,
  value,
  on,
  type = "text",
  options,
  wide = false,
}: {
  label: string;
  value: string;
  on?: (v: string) => void;
  type?: string;
  options?: readonly string[];
  wide?: boolean;
}) {
  const props = {
    value,
    onChange: (e: { target: { value: string } }) => on?.(e.target.value),
  };
  return (
    <label className={wide ? "wide" : ""}>
      {label}
      {options ? (
        <select {...props}>
          {options.map((v) => (
            <option key={v} value={v}>
              {v || "Select state"}
            </option>
          ))}
        </select>
      ) : type === "area" ? (
        <textarea rows={3} {...props} />
      ) : (
        <input
          {...props}
          readOnly={!on}
          inputMode={type === "decimal" ? "decimal" : undefined}
          type={type === "decimal" ? "text" : type}
        />
      )}
    </label>
  );
}
export function fields<T extends object>(obj: T, change: (v: T) => void) {
  return (
    k: Extract<keyof T, string>,
    label: string,
    type = "text",
    opts?: readonly string[],
  ) => {
    const options =
      k === "state" || k === "supply"
        ? ["", ...Object.keys(states).sort()]
        : k === "unit"
          ? units
          : opts;
    return (
      <Field
        key={k}
        value={String(obj[k])}
        label={label}
        type={type}
        wide={type === "area"}
        options={options}
        on={(v) => {
          if (
            type === "decimal" &&
            (!/^-?\d{0,9}(\.\d{0,3})?$/.test(v) ||
              (k !== "qty" && (v.split(".")[1]?.length || 0) > 2) ||
              (k !== "round" && v.startsWith("-")))
          )
            return;
          if (["ifsc", "gstin"].includes(k)) v = v.toUpperCase();
          change({
            ...obj,
            [k]: v,
            ...(k === "state" && "supply" in obj ? { supply: v } : {}),
            ...(k === "gst" && v && +v <= 100
              ? {
                  igst: v,
                  cgst: (Math.floor(scaled(v) / 2) / 100).toString(),
                  sgst: (scaled(v) - Math.floor(scaled(v) / 2)) / 100 + "",
                }
              : {}),
          });
        }}
      />
    );
  };
}
export function Card({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section>
      <h2>{title}</h2>
      <div className="fields">{children}</div>
    </section>
  );
}
export const pretty = (v: string) =>
  new Date(v + "T12:00:00").toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
