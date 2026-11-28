"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { ReviewPage } from "../../../../../../../lib/api";

export type ThumbProps = {
  page: ReviewPage;
  index: number;
  changed?: boolean;
  selected?: boolean;
  onRemove?: () => void;
  onToggleSelect?: () => void;
};

/** Corpo visual da miniatura (usado também no DragOverlay). */
export function ThumbBody({ page, index, changed, selected, onRemove, onToggleSelect }: ThumbProps) {
  const wide = page.width > page.height * 1.1 && page.height > 0;
  const src = page.thumb_url || page.url;
  return (
    <div
      className={`group relative aspect-[2/3] overflow-hidden rounded-lg border bg-gradient-to-br from-slate-800 to-slate-900 transition-colors ${
        selected ? "border-indigo-400 ring-2 ring-indigo-400/60" : "border-white/10 hover:border-indigo-400/60"
      }`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={`Página ${index + 1}`}
        draggable={false}
        loading="lazy"
        decoding="async"
        className="h-full w-full select-none object-cover object-top"
        onError={(e) => ((e.currentTarget as HTMLImageElement).style.visibility = "hidden")}
      />
      <span className="absolute left-1.5 top-1.5 grid h-6 min-w-6 place-items-center rounded-md bg-black/75 px-1.5 text-xs font-semibold tabular-nums text-white">
        {index + 1}
      </span>
      {wide && (
        <span className="absolute bottom-1.5 left-1.5 rounded bg-sky-500/85 px-1.5 py-0.5 text-[10px] font-bold text-white">
          DUPLA
        </span>
      )}
      {changed && (
        <span
          title="Posição alterada"
          className="absolute bottom-1.5 right-1.5 h-2.5 w-2.5 rounded-full bg-amber-400 ring-2 ring-black/60"
        />
      )}
      {onToggleSelect && (
        <button
          type="button"
          aria-label={`Selecionar página ${index + 1}`}
          aria-pressed={!!selected}
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={onToggleSelect}
          className={`absolute right-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-md border text-white transition-colors ${
            selected
              ? "border-indigo-300 bg-indigo-500"
              : "border-white/20 bg-black/60 opacity-0 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
          }`}
        >
          {selected ? (
            <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="m4 10 4 4 8-8" />
            </svg>
          ) : (
            <span className="h-3.5 w-3.5 rounded-sm border border-white/70" />
          )}
        </button>
      )}
      {onRemove && (
        <button
          type="button"
          aria-label={`Remover página ${index + 1}`}
          title="Remover página"
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={onRemove}
          className="absolute right-1.5 top-9 grid h-6 w-6 place-items-center rounded-md bg-black/75 text-white opacity-0 transition-opacity hover:bg-red-500 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="m5 5 10 10M15 5 5 15" />
          </svg>
        </button>
      )}
    </div>
  );
}

/** Miniatura ordenável (drag & drop por mouse/toque/teclado). */
export function SortableThumb(props: ThumbProps & { id: string }) {
  const { id, page, index, changed, selected, onRemove, onToggleSelect } = props;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`cursor-grab rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 active:cursor-grabbing ${
        isDragging ? "opacity-30" : ""
      }`}
      {...attributes}
      {...listeners}
    >
      <ThumbBody page={page} index={index} changed={changed} selected={selected} onRemove={onRemove} onToggleSelect={onToggleSelect} />
    </li>
  );
}