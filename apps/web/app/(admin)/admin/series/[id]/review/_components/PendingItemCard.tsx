"use client";

import { Badge, type Tone } from "../../../../_components/ui";
import {
  type UploadItem,
  itemName,
  itemTone,
  itemLabel,
  itemBytesText,
  isStuck,
} from "@/lib/upload-store";

const STEPS = ["Enviando", "Enviado", "Na fila", "Processando", "Pronto"] as const;

function stageIndex(item: UploadItem): number {
  const st = (item.serverStatus ?? item.status) as string;
  switch (st) {
    case "uploading":
      return 0;
    case "uploaded":
      return 1;
    case "queued":
      return 2;
    case "processing":
      return 3;
    case "ready":
      return 4;
    default:
      return 0;
  }
}

function stageDetail(item: UploadItem): string {
  const st = (item.serverStatus ?? item.status) as string;
  if (st === "uploading") return `Enviando ${item.progress}%`;
  if (st === "processing" && item.pagesTotal && item.pagesTotal > 0) {
    return `Processando ${item.pagesDone ?? 0}/${item.pagesTotal} páginas`;
  }
  return itemLabel(item);
}

export default function PendingItemCard({
  item,
  onCancel,
  onRetry,
}: {
  item: UploadItem;
  onCancel: (itemId: string) => void;
  onRetry: (itemId: string) => void;
}) {
  const st = (item.serverStatus ?? item.status) as string;
  const terminal = st === "ready";
  const failed = st === "failed";
  const cancelled = st === "cancelled";
  const stuck = isStuck(item);
  const tone = itemTone(item) as Tone;
  const current = stageIndex(item);
  const pct = item.progress;

  if (terminal) return null;

  const accent: Record<string, string> = {
    sky: "border-l-sky-400/70",
    amber: "border-l-amber-400/70",
    green: "border-l-emerald-400/70",
    red: "border-l-red-400/70",
    gray: "border-l-slate-500/70",
  };

  return (
    <li
      className={`rounded-lg border border-white/10 border-l-2 bg-white/[0.03] px-3 py-2.5 ${accent[tone] ?? accent.gray}`}
      aria-live="polite"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-semibold text-slate-100" title={itemName(item)}>
              {itemName(item)}
            </span>
            <Badge tone={tone}>{stageDetail(item)}</Badge>
          </div>

          {/* stepper */}
          <ol className="mt-2 flex items-center gap-1 text-[10px] text-slate-500">
            {STEPS.map((label, i) => {
              const done = i < current || terminal;
              const active = i === current && !terminal && !failed && !cancelled;
              return (
                <li key={label} className="flex items-center gap-1">
                  <span
                    className={
                      done
                        ? "text-emerald-400"
                        : active
                          ? "text-sky-300"
                          : "text-slate-600"
                    }
                  >
                    {done ? "●" : active ? "◐" : "○"}
                  </span>
                  <span className={active ? "text-slate-300" : ""}>{label}</span>
                  {i < STEPS.length - 1 && <span className="text-slate-700">›</span>}
                </li>
              );
            })}
          </ol>

          {/* barra de progresso */}
          {!failed && !cancelled && (
            <div className="mt-2 h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className={`h-full rounded-full transition-[width] duration-300 ${tone === "sky" ? "bg-sky-500 animate-pulse" : "bg-emerald-500"}`}
                style={{ width: `${pct}%` }}
              />
            </div>
          )}

          <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-slate-500">
            <span>{itemBytesText(item)}</span>
            {stuck && <span className="text-amber-400">Processamento demorando — o worker pode estar indisponível.</span>}
          </div>

          {failed && (
            <p className="mt-1 text-[11px] text-red-300">
              Falhou: {item.error ?? item.serverError ?? "erro desconhecido"}
              {item.errorCode ? ` (${item.errorCode})` : ""}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-col gap-1">
          {(st === "uploading" || st === "queued") && (
            <button
              onClick={() => onCancel(item.itemId)}
              className="rounded-md px-2 py-1 text-[11px] text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-300"
            >
              Cancelar
            </button>
          )}
          {failed && (
            <button
              onClick={() => onRetry(item.itemId)}
              className="rounded-md bg-indigo-500 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-indigo-400"
            >
              Tentar de novo
            </button>
          )}
        </div>
      </div>
    </li>
  );
}