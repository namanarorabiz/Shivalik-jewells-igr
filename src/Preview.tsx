import { useEffect, useRef, useState } from "react";
import { Minus, Plus, Printer, Download, ArrowLeft } from "lucide-react";
import { GlobalWorkerOptions, getDocument } from "pdfjs-dist";
import url from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { pdf } from "../worker/pdf";
import type { Invoice } from "./core";
GlobalWorkerOptions.workerSrc = url;
export default function Preview({
  inv,
  close,
  save,
  get,
  print,
}: {
  inv: Invoice;
  close: () => void;
  save: (v: boolean) => void;
  get: () => void;
  print: boolean;
}) {
  const [zoom, set] = useState(100),
    [status, msg] = useState("Rendering invoice…");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let stopped = false;
    async function show() {
      const data = inv.id
        ? new Uint8Array(
            await (
              await fetch("/api/invoices/" + inv.id + "/pdf")
            ).arrayBuffer(),
          )
        : await pdf(inv);
      const task = getDocument({ data, useSystemFonts: true });
      const doc = await task.promise;
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const canvas = document.createElement("canvas"),
          viewport = page.getViewport({ scale: 2.4 });
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvas, viewport }).promise;
        if (stopped) return;
        ref.current?.append(canvas);
      }
      msg("");
      await task.destroy();
      if (print && !stopped) window.print();
    }
    show().catch(() => msg("Could not render this PDF. Please retry."));
    return () => {
      stopped = true;
    };
  }, [inv, print]);
  return (
    <>
      <section className="toolbar">
        <button onClick={close}>
          <ArrowLeft />
          {inv.id ? "Back" : "Return to editing"}
        </button>
        <strong>
          {inv.id ? inv.status : "Draft"} · {inv.number}
        </strong>
        <button onClick={() => set(Math.max(50, zoom - 25))} title="Zoom out">
          <Minus />
        </button>
        {zoom}%
        <button onClick={() => set(Math.min(300, zoom + 25))} title="Zoom in">
          <Plus />
        </button>
        {inv.id ? (
          <>
            <button disabled={!!status} onClick={() => window.print()}>
              <Printer />
              Print Invoice
            </button>
            <button className="gold" onClick={get}>
              <Download />
              Download PDF
            </button>
          </>
        ) : (
          <>
            <button onClick={() => save(false)}>Save Invoice</button>
            <button className="gold" onClick={() => save(true)}>
              Save & Download PDF
            </button>
          </>
        )}
      </section>
      {inv.reason && <p>Cancellation reason — {inv.reason}</p>}
      {status}
      <div className="paper">
        <div style={{ width: zoom + "%" }} ref={ref} />
      </div>
    </>
  );
}
