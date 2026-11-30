"use client";

import { Icon } from "./ui";
import {
  useUploadStore,
  itemBytesText,
  itemLabel,
  itemName,
  itemTone,
} from "@/lib/upload-store";

export default function UploadTray() {
  const { items, cancelItem } = useUploadStore();
  const visible = items.filter((i) => {
    const st = (i.serverStatus ?? i.status) as string;
    return st !== "ready" && st !== "cancelled";
  });
  if (visible.length === 0) return null;

  const total = items.reduce((a, i) => a + i.sizeBytes, 0);
  const done = items.reduce((a, i) => a + (i.serverUploadedBytes ?? i.uploadedBytes), 0);
  const pct = total ? Math.round((done / total) * 100) : 0;

  return (
    <div className="fixed bottom-6 right-6 z-[70] flex flex-col w-[440px] pointer-events-auto">
      <div className="rounded-xl border border-white/10 bg-[#0e1426]/90 backdrop-blur-sm p-4 shadow-2xl pointer-events-auto">
        <div className="flex items-center justify-between gap-2 mb-3">
          <span className="text-xs font-semibold text-slate-300 uppercase tracking-wider">Transferencias</span>
          <span className="text-xs text-slate-500">{pct}%</span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden mb-3">
          <div className="h-full bg-indigo-500" style={{ width: `${pct}%` }} />
        </div>
        <ul className="space-y-2 max-h-[260px] overflow-y-auto pr-2">
          {visible.map((i) => (
            <li key={i.itemId} className="flex items-center gap-3">
              <div className="w-8 h-8 shrink-0 rounded bg-white/10 flex items-center justify-center">
                <Icon name={i.itemType === "archive" ? "layers" : "book"} className="h-4 w-4 text-slate-400" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs text-slate-200 truncate" title={itemName(i)}>
                  {itemName(i)}
                </div>
                <div className="text-[10px] text-slate-500">{itemBytesText(i)}</div>
                <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden mt-1">
                  <div
                    className={`h-full rounded-full ${itemTone(i) === "sky" ? "bg-sky-500 animate-pulse" : "bg-emerald-500"}`}
                    style={{ width: `${i.progress}%` }}
                  />
                </div>
                <div className="text-[10px] text-slate-400">{itemLabel(i)}</div>
              </div>
              <button
                onClick={() => cancelItem(i.itemId)}
                className="shrink-0 rounded-lg p-1 text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-300"
                title="Cancelar"
                aria-label={`Cancelar ${itemName(i)}`}
              >
                <Icon name="x" className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[10px] text-slate-500">
          Os envios continuam em segundo plano ao trocar de pagina.
        </p>
      </div>
    </div>
  );
}
