"use client";

/**
 * Revisao de capitulos com ordenacao (Etapa 7).
 *
 * Contrato consumido:
 *   GET   /admin/series/{id}/chapters       -> ChapterReview[] (com pages, version, warnings)
 *   PUT   /admin/chapters/{id}/pages/order  -> { order:[{page_id,position}], version } (409 em conflito)
 *   PATCH /admin/chapters/{id}              -> { number?, title?, state? }
 *   POST  /admin/chapters/renumber          -> { series_id, from, to }
 *
 * Obs. de encoding: este arquivo usa apenas ASCII em simbolos (reticencias via \u2026),
 * so os acentos do portugues ficam como caracteres normais. Salve sempre como UTF-8 sem BOM.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import {
  Badge,
  Btn,
  Empty,
  Icon,
  PageHeader,
  Spinner,
  apiFetch,
  inputCls,
  useToast,
  type Tone,
} from "../../../_components/ui";
import { getSeriesChapters, type ChapterReview, type PageOrderItem } from "../../../../../../lib/api";
import {
  useUploadStore,
  summarizeBatch,
  type UploadItem,
} from "@/lib/upload-store";
import { SortableThumb, ThumbBody } from "./_components/PageThumb";
import { useVirtualRows } from "./_components/useVirtualRows";

type Draft = { order: string[]; removed: string[]; version: string };
type Size = "s" | "m" | "l";

const ELL = "\u2026";

class HttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

const STATE: Record<string, { label: string; tone: Tone }> = {
  published: { label: "Publicado", tone: "green" },
  needs_review: { label: "Para revisar", tone: "sky" },
  scheduled: { label: "Agendado", tone: "violet" },
  processing: { label: "Processando", tone: "amber" },
  draft: { label: "Rascunho", tone: "gray" },
  ready: { label: "Para revisar", tone: "sky" },
  removed: { label: "Removido", tone: "red" },
  conflict: { label: "Conflito", tone: "red" },
};

const WARNING: Record<string, { label: string; tone: Tone }> = {
  duplicate: { label: "Página repetida", tone: "amber" },
  missing: { label: "Página faltando", tone: "amber" },
  ambiguous: { label: "Número ambíguo", tone: "amber" },
};

const warningLabel = (code: string): { label: string; tone: Tone } => {
  const key = code.toLowerCase();
  if (/dup|repet/.test(key)) return WARNING.duplicate;
  if (/miss|falt/.test(key)) return WARNING.missing;
  if (/ambig/.test(key)) return WARNING.ambiguous;
  return { label: code.charAt(0).toUpperCase() + code.slice(1), tone: "gray" };
};

const MIN_COL: Record<Size, number> = { s: 88, m: 120, l: 168 };
const GAP = 12;
const EMPTY: string[] = [];
const EMPTY_PAGES: ChapterReview["pages"] = [];

function WarnIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" className={className} fill="currentColor" aria-hidden="true">
      <path d="M10 2 1 18h18L10 2Zm-1 6h2v5H9V8Zm0 6h2v2H9v-2Z" />
    </svg>
  );
}

const toolBtn =
  "h-9 rounded-lg border border-white/10 px-3 text-sm text-slate-300 transition-colors hover:bg-white/5 hover:text-white disabled:opacity-40";

export default function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();

  const {
    items: uploadItems,
    batchStatus,
    batchId: storeBatchId,
    setBatch,
    hydrateBatch,
    hydrateActiveBatchForSeries,
  } = useUploadStore();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [seriesTitle, setSeriesTitle] = useState("");
  const [batchId, setBatchId] = useState<string | null>(null);

  const [chapters, setChapters] = useState<ChapterReview[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [showPublished, setShowPublished] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());

  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [size, setSize] = useState<Size>("m");
  const [selectedPages, setSelectedPages] = useState<Record<string, boolean>>({});

  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [renumbering, setRenumbering] = useState(false);
  const [meta, setMeta] = useState<{ number: string; title: string } | null>(null);
  const [metaError, setMetaError] = useState("");
  const [metaSaving, setMetaSaving] = useState(false);
  const [renumber, setRenumber] = useState<{ from: string; to: string } | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  /* ---------- carregamento ---------- */

  const loadChapters = useCallback(
    async (first = false) => {
      try {
        const list = await getSeriesChapters(id);
        list.sort((a, b) => a.number - b.number);
        setChapters(list);
        if (first) {
          const pending = list.filter((c) => c.state !== "published");
          setSelectedId(pending[0]?.id ?? null);
        }
      } catch (e) {
        if (first) setError((e as Error)?.message ?? "Erro ao carregar capítulos");
      } finally {
        if (first) setLoading(false);
      }
    },
    [id],
  );

  useEffect(() => {
    const batchFromQuery = new URLSearchParams(window.location.search).get("batch");
    let cancelled = false;
    (async () => {
      if (batchFromQuery) {
        setBatchId(batchFromQuery);
        // Garante que o provider conecte o SSE do lote, mesmo em navegacao direta/refresh.
        setBatch(batchFromQuery, id, "uploading");
        await hydrateBatch(batchFromQuery, id);
      } else if (storeBatchId && storeBatchId !== batchFromQuery) {
        // já há um lote no provider (navegação a partir da tela de upload)
        setBatchId(storeBatchId);
      } else {
        // refresh / outra aba: descobre o lote ativo da série no servidor
        const activeId = await hydrateActiveBatchForSeries(id);
        if (!cancelled && activeId) {
          setBatchId(activeId);
          setBatch(activeId, id, batchStatus);
        }
      }
      if (!cancelled) await loadChapters(true);
    })();
    (async () => {
      try {
        const res = await apiFetch(`/admin/series`);
        const data = (await res.json()) as Array<{ id: string; title: string }>;
        if (!cancelled) setSeriesTitle(data.find((s) => s.id === id)?.title ?? "");
      } catch {
        // o titulo da serie e opcional
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, loadChapters, setBatch]);

  const anyProcessing = chapters.some((c) => c.state === "processing");
  const batchActive = uploadItems.some(
    (it) => it.status === "uploading" || it.status === "queued" || it.status === "processing",
  );
  // O lote ainda não chegou ao estado terminal (review/published/failed):
  // o worker pode estar criando capítulos que ainda não apareceram na lista.
  const batchPending = !!batchId && batchStatus !== "review" && batchStatus !== "published" && batchStatus !== "failed";

  // Refetch de capítulos disparado pelo SSE: quando um item vira ready/failed,
  // busca a lista na hora (mantendo um polling lento só como fallback).
  const readySignature = uploadItems
    .map((i) => `${i.itemId}:${i.serverStatus ?? i.status}:${i.chapterId ?? ""}`)
    .join("|");
  useEffect(() => {
    loadChapters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readySignature]);

  useEffect(() => {
    // Fallback lento: cobre SSE caindo e capítulos criados em outra sessão.
    const active = anyProcessing || batchActive || batchPending || chapters.length === 0;
    const t = setInterval(() => loadChapters(), active ? 4000 : 10000);
    return () => clearInterval(t);
  }, [anyProcessing, batchActive, batchPending, chapters.length, loadChapters]);

  /* ---------- estado derivado do capitulo aberto ---------- */

  // Re-hidratação periódica a partir do servidor (GET /batch, auth por sessão):
  // garante que serverStatus/chapterId convirjam mesmo se o SSE cair. Enquanto
  // houver itens não-terminais, busca a cada 3s.
  const activeBatchId = batchId ?? storeBatchId;
  useEffect(() => {
    if (!activeBatchId) return;
    let stop = false;
    const tick = async () => {
      await hydrateBatch(activeBatchId, id);
      if (!stop) await loadChapters();
    };
    const t = setInterval(() => void tick(), 3000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [activeBatchId, id, hydrateBatch, loadChapters]);

  const chapterIds = useMemo(() => new Set(chapters.map((c) => c.id)), [chapters]);

  // Itens do lote que ainda não viraram capítulo (pendentes). Reconciliado com
  // os capítulos já carregados: se o capítulo correspondente já existe, o card
  // some (evita duplicar "processando" + capítulo pronto na mesma lista).
  const pendingItems = useMemo<UploadItem[]>(
    () =>
      uploadItems.filter((i) => {
        const st = (i.serverStatus ?? i.status) as string;
        if (st === "ready" || st === "cancelled") return false;
        if (i.chapterId && chapterIds.has(i.chapterId)) return false;
        return true;
      }),
    [uploadItems, chapterIds],
  );
  const batchSummary = useMemo(() => summarizeBatch(uploadItems), [uploadItems]);
  const hasPending = pendingItems.length > 0;

  // Toast "Capítulo X pronto para revisar" quando um item vira ready.
  const prevReadyRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const nowReady = new Set(
      uploadItems
        .filter((i) => (i.serverStatus ?? i.status) === "ready" && i.chapterId)
        .map((i) => i.chapterId as string),
    );
    const newlyReady = [...nowReady].filter((cid) => !prevReadyRef.current.has(cid));
    if (newlyReady.length > 0) {
      const ch = chapters.find((c) => c.id === newlyReady[0]);
      toast.show(ch ? `Capítulo ${ch.number} pronto para revisar` : "Capítulo pronto para revisar");
      // seleciona o primeiro que ficou pronto, se nada estiver selecionado
      setSelectedId((cur) => cur ?? newlyReady[0]);
    }
    prevReadyRef.current = nowReady;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uploadItems, chapters]);

  const selected = chapters.find((c) => c.id === selectedId) ?? null;
  const basePages = selected?.pages ?? EMPTY_PAGES;
  const origIds = useMemo(() => basePages.map((p) => p.page_id), [basePages]);
  const pageById = useMemo(() => new Map(basePages.map((p) => [p.page_id, p])), [basePages]);

  const draft = selectedId ? drafts[selectedId] : undefined;
  const order = draft?.order ?? origIds;
  const removed = draft?.removed ?? EMPTY;
  const version = draft?.version ?? selected?.version ?? "";

  const visibleIds = useMemo(() => order.filter((k) => !removed.includes(k)), [order, removed]);
  const origIndex = useMemo(() => new Map(origIds.map((k, i) => [k, i])), [origIds]);
  const dirty = removed.length > 0 || order.some((k, i) => k !== origIds[i]);

  const chapterDirty = useCallback(
    (cid: string) => {
      const d = drafts[cid];
      const ch = chapters.find((c) => c.id === cid);
      const orig = (ch?.pages ?? []).map((p) => p.page_id);
      return !!d && (d.removed.length > 0 || d.order.some((k, i) => k !== orig[i]));
    },
    [drafts, chapters],
  );
  const anyDirty = chapters.some((c) => chapterDirty(c.id));

  useEffect(() => {
    if (!anyDirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [anyDirty]);

  const updateDraft = useCallback(
    (fn: (d: Draft) => Draft) => {
      if (!selectedId) return;
      const cid = selectedId;
      setDrafts((p) => ({
        ...p,
        [cid]: fn(p[cid] ?? { order: origIds, removed: [], version: selected?.version ?? "" }),
      }));
    },
    [selectedId, origIds, selected],
  );

  /* ---------- largura e grade virtualizada ---------- */

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  const setScrollRef = useCallback((node: HTMLDivElement | null) => {
    scrollRef.current = node;
  }, []);

  // O container da grade so existe quando ha paginas para mostrar,
  // por isso o efeito depende do capitulo, do estado e da quantidade de paginas.
  const gridMounted = !!selected && selected.state !== "processing" && origIds.length > 0;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [selectedId, loading, gridMounted]);

  const columns = Math.max(1, Math.floor((width + GAP) / (MIN_COL[size] + GAP)));
  const colWidth = (width - (columns - 1) * GAP) / columns;
  const rowHeight = Math.round((colWidth > 0 ? colWidth : MIN_COL[size]) * 1.5) + GAP;

  const { ref: virtualRef, startIndex, endIndex, padTop, totalHeight } = useVirtualRows({
    count: visibleIds.length,
    columns,
    rowHeight,
  });

  const setRefs = useCallback(
    (node: HTMLDivElement | null) => {
      setScrollRef(node);
      virtualRef(node);
    },
    [setScrollRef, virtualRef],
  );

  /* ---------- acoes de ordenacao ---------- */

  const onDragStart = (e: DragStartEvent) => setActiveKey(String(e.active.id));
  const onDragEnd = (e: DragEndEvent) => {
    setActiveKey(null);
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    updateDraft((d) => {
      const visible = d.order.filter((k) => !d.removed.includes(k));
      const from = visible.indexOf(String(active.id));
      const to = visible.indexOf(String(over.id));
      if (from < 0 || to < 0) return d;
      const moved = arrayMove(visible, from, to);
      const removedSet = new Set(d.removed);
      const kept = d.order.filter((k) => removedSet.has(k));
      return { ...d, order: [...moved, ...kept] };
    });
  };

  const removePages = (keys: string[]) => {
    if (keys.length === 0) return;
    updateDraft((d) => ({
      ...d,
      order: d.order.filter((k) => !keys.includes(k)),
      removed: Array.from(new Set([...d.removed, ...keys])),
    }));
    setSelectedPages({});
  };

  const restoreRemoved = () =>
    updateDraft((d) => {
      if (d.removed.length === 0) return d;
      // recoloca cada pagina removida na posicao original, sem perder as reordenacoes
      const removedSet = new Set(d.removed);
      const result = d.order.filter((k) => !removedSet.has(k));
      origIds.forEach((k, i) => {
        if (!removedSet.has(k)) return;
        result.splice(Math.min(i, result.length), 0, k);
      });
      return { ...d, order: result, removed: [] };
    });

  const reverse = () => updateDraft((d) => ({ ...d, order: [...d.order].reverse() }));
  const resetToSaved = () => updateDraft((d) => ({ ...d, order: [...origIds], removed: [] }));

  const moveTo = (keys: string[], where: "start" | "end") =>
    updateDraft((d) => {
      const set = new Set(keys);
      const moving = d.order.filter((k) => set.has(k));
      const rest = d.order.filter((k) => !set.has(k));
      return { ...d, order: where === "start" ? [...moving, ...rest] : [...rest, ...moving] };
    });

  const discard = () => {
    if (!selectedId) return;
    const cid = selectedId;
    setDrafts((p) => {
      const n = { ...p };
      delete n[cid];
      return n;
    });
    setSelectedPages({});
  };

  const saveOrder = async () => {
    if (!selectedId) return;
    const cid = selectedId;
    const payloadOrder: PageOrderItem[] = visibleIds.map((pid, i) => ({ page_id: pid, position: i + 1 }));
    setSaving(true);
    try {
      const res = await apiFetch(`/admin/chapters/${cid}/pages/order`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order: payloadOrder, version }),
      });
      if (res.status === 409) throw new Error("Conflito: outra sessão alterou a ordem. Recarregue e tente novamente.");
      if (!res.ok) throw new Error((await res.text()) || "Erro ao salvar a ordem");
      await loadChapters();
      discard();
      toast.show("Ordem salva.");
    } catch (e) {
      toast.show((e as Error)?.message ?? "Erro ao salvar a ordem", false);
    } finally {
      setSaving(false);
    }
  };

  /* ---------- acoes de capitulo ---------- */

  const patchChapter = async (cid: string, body: Record<string, unknown>) => {
    const res = await apiFetch(`/admin/chapters/${cid}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new HttpError((await res.text()) || "Erro ao atualizar capítulo", res.status);
  };

  const saveMeta = async () => {
    if (!selected || !meta) return;
    const number = Number(meta.number);
    if (!Number.isInteger(number) || number <= 0) {
      setMetaError("Informe um número inteiro válido (maior que zero).");
      return;
    }
    setMetaError("");
    setMetaSaving(true);
    try {
      await patchChapter(selected.id, { number, title: meta.title.trim() });
      setMeta(null);
      await loadChapters();
      toast.show("Capítulo atualizado.");
    } catch (e) {
      const err = e as Error & { status?: number };
      if (err.status === 409 || /conflito|version/i.test(err.message)) {
        setMetaError("Conflito: outro usuário alterou este capítulo. Os dados foram recarregados; tente novamente.");
        await loadChapters();
      } else {
        setMetaError(err.message);
      }
    } finally {
      setMetaSaving(false);
    }
  };

  const publishOne = async (cid: string) => {
    if (chapterDirty(cid)) return toast.show("Salve ou descarte a ordem antes de publicar.", false);
    const ch = chapters.find((c) => c.id === cid);
    if (ch && (ch.has_conflict || ch.number_ambiguous))
      return toast.show("Resolva o conflito de numeração antes de publicar.", false);
    if (batchBusy) return toast.show("Aguarde o processamento do lote terminar.", false);
    try {
      await patchChapter(cid, { state: "published" });
      setChapters((p) => p.map((c) => (c.id === cid ? { ...c, state: "published" } : c)));
      toast.show("Capítulo publicado.");
    } catch (e) {
      toast.show((e as Error).message, false);
    }
  };

  const readyChapters = chapters.filter((c) => c.state === "needs_review" || c.state === "ready" || c.state === "draft");
  const cleanReady = readyChapters.filter((c) => !c.needs_attention && !c.has_conflict && !c.number_ambiguous && !chapterDirty(c.id));
  const batchBusy = uploadItems.some((it) => it.status === "processing" || it.status === "failed" || it.status === "uploading" || it.status === "queued");

  const publishAll = async () => {
    if (readyChapters.some((c) => chapterDirty(c.id)))
      return toast.show("Salve ou descarte as alterações de ordem antes de publicar.", false);
    const targets = cleanReady.length > 0 ? cleanReady : readyChapters;
    if (!window.confirm(`Publicar ${targets.length} capítulo(s)?`)) return;
    setPublishing(true);
    let ok = 0;
    for (const c of targets) {
      try {
        await patchChapter(c.id, { state: "published" });
        ok++;
        setChapters((p) => p.map((x) => (x.id === c.id ? { ...x, state: "published" } : x)));
      } catch {
        // segue para o proximo; o total publicado aparece no aviso final
      }
    }
    setPublishing(false);
    toast.show(`${ok} de ${targets.length} capítulo(s) publicado(s).`, ok === targets.length);
  };

  /* ---------- selecao e publicacao em massa ---------- */

  const toggleChecked = (cid: string) =>
    setCheckedIds((prev) => {
      const next = new Set(prev);
      next.has(cid) ? next.delete(cid) : next.add(cid);
      return next;
    });

  const toggleCheckAll = () => {
    const selectable = listed.filter((c) => c.state !== "published" && !c.has_conflict && !c.number_ambiguous);
    setCheckedIds((prev) => {
      const allChecked = selectable.length > 0 && selectable.every((c) => prev.has(c.id));
      const next = new Set(prev);
      if (allChecked) selectable.forEach((c) => next.delete(c.id));
      else selectable.forEach((c) => next.add(c.id));
      return next;
    });
  };

  const checkedPublishable = useMemo(
    () =>
      chapters.filter(
        (c) =>
          checkedIds.has(c.id) &&
          c.state !== "published" &&
          !c.has_conflict &&
          !c.number_ambiguous &&
          !chapterDirty(c.id),
      ),
    [chapters, checkedIds, chapterDirty],
  );

  const selectableAllChecked = useMemo(() => {
    const selectable = chapters.filter(
      (c) => c.state !== "published" && !c.has_conflict && !c.number_ambiguous,
    );
    return selectable.length > 0 && selectable.every((c) => checkedIds.has(c.id));
  }, [chapters, checkedIds]);

  const publishChecked = async () => {
    if (checkedPublishable.length === 0) return;
    if (batchBusy) return toast.show("Aguarde o processamento do lote terminar.", false);
    if (!window.confirm(`Publicar ${checkedPublishable.length} capítulo(s) selecionado(s)?`)) return;
    setPublishing(true);
    let ok = 0;
    let failed = 0;
    const failedIds: string[] = [];
    for (const c of checkedPublishable) {
      try {
        await patchChapter(c.id, { state: "published" });
        ok++;
        setChapters((p) => p.map((x) => (x.id === c.id ? { ...x, state: "published" } : x)));
      } catch {
        failed++;
        failedIds.push(c.id);
      }
    }
    setPublishing(false);
    setCheckedIds(new Set());
    if (failed > 0) {
      toast.show(`${ok} publicado(s), ${failed} falharam.`, false);
    } else {
      toast.show(`${ok} capítulo(s) publicado(s).`);
    }
  };

  const doRenumber = async () => {
    if (!renumber) return;
    const from = Number(renumber.from);
    const to = Number(renumber.to);
    if (!Number.isFinite(from) || !Number.isFinite(to) || from <= 0 || to <= 0 || from > to)
      return toast.show("Faixa inválida: o primeiro número deve ser menor ou igual ao segundo.", false);
    setRenumbering(true);
    try {
      const res = await apiFetch(`/admin/chapters/renumber`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ series_id: id, from, to }),
      });
      if (!res.ok) throw new Error((await res.text()) || "Erro ao renumerar");
      setRenumber(null);
      await loadChapters();
      toast.show("Capítulos renumerados.");
    } catch (e) {
      toast.show((e as Error).message, false);
    } finally {
      setRenumbering(false);
    }
  };

  /* ---------- edicao de paginas / conflito ---------- */

  const resolveConflict = async (cid: string, action: "renumber" | "confirm" | "skip", number?: number) => {
    try {
      const res = await apiFetch(`/admin/chapters/${cid}/resolve-conflict`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, number }),
      });
      if (!res.ok) throw new Error((await res.text()) || "Erro ao resolver conflito");
      await loadChapters();
      toast.show("Conflito resolvido.");
    } catch (e) {
      toast.show((e as Error).message, false);
    }
  };

  const addPages = async (cid: string, files: FileList | null) => {
    if (!files || files.length === 0) return;
    let ok = 0;
    for (const file of Array.from(files)) {
      const fd = new FormData();
      fd.append("file", file);
      try {
        const res = await apiFetch(`/admin/chapters/${cid}/pages`, { method: "POST", body: fd });
        if (!res.ok) throw new Error((await res.text()) || "Erro ao adicionar página");
        ok++;
      } catch (e) {
        toast.show((e as Error).message, false);
      }
    }
    if (ok > 0) {
      await loadChapters();
      toast.show(`${ok} página(s) adicionada(s).`);
    }
  };

  const replacePage = async (cid: string, pageNumber: number, file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    try {
      const res = await apiFetch(`/admin/chapters/${cid}/pages/${pageNumber}/content`, { method: "PUT", body: fd });
      if (!res.ok) throw new Error((await res.text()) || "Erro ao substituir página");
      await loadChapters();
      toast.show("Página substituída.");
    } catch (e) {
      toast.show((e as Error).message, false);
    }
  };

  const deletePage = async (cid: string, pageNumber: number) => {
    if (!window.confirm(`Remover a página ${pageNumber}?`)) return;
    try {
      const res = await apiFetch(`/admin/chapters/${cid}/pages/${pageNumber}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.text()) || "Erro ao remover página");
      await loadChapters();
      toast.show("Página removida.");
    } catch (e) {
      toast.show((e as Error).message, false);
    }
  };

  const setCover = async (cid: string, pageNumber: number) => {
    try {
      const res = await apiFetch(`/admin/chapters/${cid}/cover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ page_number: pageNumber }),
      });
      if (!res.ok) throw new Error((await res.text()) || "Erro ao definir capa");
      await loadChapters();
      toast.show("Capa atualizada.");
    } catch (e) {
      toast.show((e as Error).message, false);
    }
  };

  /* ---------- render ---------- */

  if (loading) return <Spinner label={`Carregando revisão${ELL}`} />;

  if (error)
    return (
      <div className="mx-auto max-w-xl space-y-4 py-16 text-center">
        <p className="text-slate-300">{error}</p>
        <Link href={`/admin/series/${id}`} className="text-sm text-indigo-300 hover:text-indigo-200">
          Voltar para a série
        </Link>
      </div>
    );

  const listed = chapters.filter(
    (c) => (showPublished || c.state !== "published") && (!attentionOnly || c.needs_attention),
  );
  const activePage = activeKey ? pageById.get(activeKey) : undefined;
  const selectedIssues = selected?.warnings ?? [];
  const selectedKeys = Object.keys(selectedPages).filter((k) => selectedPages[k]);
  const selectedState = STATE[selected?.state ?? "draft"] ?? { label: selected?.state ?? "", tone: "gray" as Tone };
  const visibleSlice = visibleIds.slice(startIndex, endIndex);

  const toggleSelect = (k: string) => setSelectedPages((p) => ({ ...p, [k]: !p[k] }));
  const clearSelection = () => setSelectedPages({});

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-4">
      <PageHeader
        title="Revisão de capítulos"
        subtitle={`${seriesTitle || "Série"}${batchId ? ` · lote ${batchId.slice(0, 8)}` : ""}. Confira a ordem das páginas e publique.`}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Btn variant="ghost" onClick={() => setRenumber({ from: "1", to: String(chapters.length || 1) })}>
              Renumerar
            </Btn>
            <Link
              href={`/admin/series/${id}/upload`}
              className="inline-flex h-10 items-center rounded-lg border border-white/10 bg-white/5 px-4 text-sm font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              Enviar mais
            </Link>
            <Btn onClick={publishAll} disabled={publishing || batchBusy || cleanReady.length === 0} title={batchBusy ? "Aguarde o processamento do lote terminar" : undefined}>
              {publishing ? `Publicando${ELL}` : `Aprovar limpos (${cleanReady.length})`}
            </Btn>
          </div>
        }
      />
      {batchId && uploadItems.length > 0 && (batchActive || batchPending) && (
        <section className="rounded-xl border border-sky-400/20 bg-sky-400/[0.06] p-3">
          <p className="text-sm text-sky-200">
            {batchActive
              ? `Enviando ${uploadItems.filter((i) => i.status === "uploading" || i.status === "queued").length} arquivo(s) para o lote`
              : `Processando ${uploadItems.length} arquivo(s) no lote`}{" "}
            <span className="font-mono text-xs">{batchId.slice(0, 8)}{ELL}</span>. A lista abaixo é atualizada automaticamente.
          </p>
        </section>
      )}
      {chapters.length === 0 ? (
        anyProcessing ? (
          <div className="rounded-xl border border-dashed border-white/10 px-6 py-16 text-center">
            <Spinner label={`Processando upload${ELL}`} />
            <p className="mt-3 text-sm text-slate-500">Nenhum capítulo ainda: o upload está sendo processado.</p>
            <p className="mt-1 text-xs text-slate-500">A lista é atualizada automaticamente enquanto houver processamento.</p>
          </div>
        ) : (
          <Empty
            icon="layers"
            title="Nenhum capítulo para revisar"
            text="Envie capítulos na tela de upload para que apareçam aqui."
            action={
              <Link href={`/admin/series/${id}/upload`} className="text-sm text-indigo-300 hover:underline">
                Ir para o upload
              </Link>
            }
          />
        )
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
          {/* ---------- Lista mestre ---------- */}
          <aside className="rounded-xl border border-white/5 bg-white/[0.02] lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto">
            <div className="flex items-center justify-between gap-2 border-b border-white/5 px-4 py-3">
              <h2 className="text-sm font-semibold text-slate-100">
                Capítulos <span className="font-normal text-slate-500">({listed.length})</span>
              </h2>
              <div className="flex items-center gap-3 text-xs text-slate-400">
                <label className="flex cursor-pointer items-center gap-1.5" title="Selecionar todos os capítulos não publicados sem conflito">
                  <input
                    type="checkbox"
                    checked={selectableAllChecked}
                    onChange={toggleCheckAll}
                    className="accent-indigo-400"
                  />
                  Todos
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={attentionOnly} onChange={(e) => setAttentionOnly(e.target.checked)} className="accent-indigo-400" />
                  Atenção
                </label>
                <label className="flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={showPublished} onChange={(e) => setShowPublished(e.target.checked)} className="accent-indigo-400" />
                  Publicados
                </label>
              </div>
            </div>
            {checkedIds.size > 0 && (
              <div className="flex items-center justify-between gap-2 border-b border-indigo-400/20 bg-indigo-400/10 px-4 py-2 text-xs text-indigo-200">
                <span>{checkedIds.size} selecionado(s)</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={publishChecked}
                    disabled={publishing || batchBusy || checkedPublishable.length === 0}
                    className="rounded-md bg-indigo-500 px-2.5 py-1 font-medium text-white transition-colors hover:bg-indigo-400 disabled:opacity-40"
                  >
                    {publishing ? `Publicando${ELL}` : `Publicar (${checkedPublishable.length})`}
                  </button>
                  <button onClick={() => setCheckedIds(new Set())} className="text-slate-400 hover:text-white">
                    Limpar
                  </button>
                </div>
              </div>
            )}
            <ul className="p-2">
              {listed.length === 0 && !hasPending && (
                <li className="px-3 py-6 text-center text-sm text-slate-500">Nada para revisar.</li>
              )}
              {listed.map((c) => {
                const st = STATE[c.state] ?? { label: c.state, tone: "gray" as Tone };
                const active = c.id === selectedId;
                const strip = c.pages.slice(0, 5);
                const selectable = c.state !== "published" && !c.has_conflict && !c.number_ambiguous;
                return (
                  <li key={c.id}>
                    <div
                      className={`flex items-start gap-2 rounded-lg px-3 py-2.5 transition-colors ${
                        active ? "bg-indigo-500/15 ring-1 ring-indigo-400/40" : "hover:bg-white/5"
                      }`}
                    >
                      {selectable && (
                        <input
                          type="checkbox"
                          checked={checkedIds.has(c.id)}
                          onChange={() => toggleChecked(c.id)}
                          aria-label={`Selecionar capítulo ${c.number}`}
                          className="mt-1 h-4 w-4 shrink-0 cursor-pointer accent-indigo-500"
                        />
                      )}
                      <button
                        onClick={() => {
                          setSelectedId(c.id);
                          setMeta(null);
                          setMetaError("");
                          setSelectedPages({});
                        }}
                        aria-current={active ? "true" : undefined}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-2">
                          <span className="w-10 shrink-0 font-mono text-sm font-semibold text-indigo-300">#{c.number}</span>
                          <span className={`min-w-0 flex-1 truncate text-sm ${active ? "text-white" : "text-slate-300"}`}>
                            {c.title || "Sem título"}
                          </span>
                          {chapterDirty(c.id) && <span title="Alterações não salvas" className="h-2 w-2 shrink-0 rounded-full bg-amber-400" />}
                          {c.needs_attention && (
                            <span title={c.warnings.join("\n")} className="shrink-0 text-amber-400">
                              <WarnIcon className="h-4 w-4" />
                            </span>
                          )}
                          <Badge tone={st.tone}>{st.label}</Badge>
                        </div>
                        {strip.length > 0 && (
                          <div className="mt-2 flex gap-1 overflow-hidden">
                            {strip.map((p) => (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                key={p.page_id}
                                src={p.thumb_url || p.url}
                                alt=""
                                loading="lazy"
                                className="h-12 w-8 shrink-0 rounded border border-white/10 object-cover object-top"
                              />
                            ))}
                            {c.page_count > strip.length && (
                              <span className="grid h-12 w-8 shrink-0 place-items-center rounded border border-white/10 bg-white/5 text-[10px] text-slate-400">
                                +{c.page_count - strip.length}
                              </span>
                            )}
                          </div>
                        )}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </aside>

          {/* ---------- Detalhe ---------- */}
          <section className="min-w-0 space-y-4">
            {!selected ? (
              <div className="rounded-xl border border-dashed border-white/10 px-6 py-16 text-center">
                {hasPending || batchActive || batchPending || anyProcessing ? (
                  <>
                    <p className="text-sm font-medium text-slate-300">
                      {hasPending
                        ? `Processando ${pendingItems.length} arquivo${pendingItems.length === 1 ? "" : "s"}…`
                        : "Processando capítulos…"}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {batchSummary.ready > 0
                        ? `${batchSummary.ready} de ${batchSummary.total} prontos`
                        : "Eles aparecerão aqui assim que o upload/processamento terminar."}
                      {batchSummary.failed > 0 ? ` · ${batchSummary.failed} falhou(ram)` : ""}
                    </p>
                  </>
                ) : chapters.length > 0 ? (
                  <>
                    <p className="text-sm font-medium text-slate-300">Nenhum capítulo pendente</p>
                    <p className="mt-1 text-xs text-slate-500">Marque “Publicados” para ver os já publicados.</p>
                  </>
                ) : (
                  <p className="text-sm text-slate-500">Nenhum capítulo enviado para esta série ainda.</p>
                )}
              </div>
            ) : (
              <>
                <div className="rounded-xl border border-white/5 bg-white/[0.02] p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      {meta ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="number"
                            step="1"
                            min="1"
                            value={meta.number}
                            onChange={(e) => setMeta({ ...meta, number: e.target.value })}
                            aria-label="Número do capítulo"
                            className={`${inputCls} !w-24 ${metaError ? "!border-red-400/50" : ""}`}
                          />
                          <input
                            value={meta.title}
                            onChange={(e) => setMeta({ ...meta, title: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") saveMeta();
                              if (e.key === "Escape") setMeta(null);
                            }}
                            aria-label="Título do capítulo"
                            placeholder="Título (opcional)"
                            className={`${inputCls} min-w-[200px] flex-1 ${metaError ? "!border-red-400/50" : ""}`}
                            autoFocus
                          />
                          <Btn onClick={saveMeta} disabled={metaSaving}>
                            {metaSaving ? `Salvando${ELL}` : "Salvar"}
                          </Btn>
                          <Btn variant="ghost" onClick={() => { setMeta(null); setMetaError(""); }}>
                            Cancelar
                          </Btn>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-xl font-bold text-white">Capítulo {selected.number}</h2>
                          {selected.title && <span className="text-slate-300">· {selected.title}</span>}
                          <Badge tone={selectedState.tone}>{selectedState.label}</Badge>
                          <button
                            onClick={() => setMeta({ number: String(selected.number), title: selected.title ?? "" })}
                            aria-label="Editar número e título"
                            title="Editar número e título"
                            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-white/5 hover:text-white"
                          >
                            <Icon name="edit" className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                      {metaError && (
                        <p role="alert" className="mt-1.5 text-xs text-red-300">
                          {metaError}
                        </p>
                      )}
                      {selectedIssues.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1" role="alert" aria-label="Avisos do capítulo">
                          {selectedIssues.map((m) => (
                            <span key={m} className="rounded border border-amber-400/20 bg-amber-400/10 px-2 py-0.5 text-xs font-medium text-amber-200">
                              {warningLabel(m).label}
                            </span>
                          ))}
                        </div>
                      )}
                      <p className="mt-1 text-sm text-slate-500">
                        {selected.page_count} página{selected.page_count === 1 ? "" : "s"}
                        {removed.length > 0 ? ` · ${visibleIds.length} visível(is)` : ""}
                      </p>
                    </div>
                    {(selected.state === "needs_review" || selected.state === "ready" || selected.state === "draft") && (
                      <Btn
                        onClick={() => (checkedPublishable.length > 0 ? publishChecked() : publishOne(selected.id))}
                        disabled={dirty || batchBusy || selected.has_conflict || selected.number_ambiguous}
                        title={batchBusy ? "Aguarde o processamento do lote" : undefined}
                      >
                        {checkedPublishable.length > 0 ? `Publicar selecionados (${checkedPublishable.length})` : "Publicar este capítulo"}
                      </Btn>
                    )}
                  </div>
                  {(selected.has_conflict || selected.number_ambiguous) && (
                    <div className="mt-3 rounded-lg border border-red-400/30 bg-red-500/10 p-3" role="alert">
                      <p className="text-sm font-medium text-red-200">
                        {selected.has_conflict ? "Conflito de numeração" : "Número ambíguo"}
                      </p>
                      <p className="mt-1 text-xs text-red-300/80">
                        Resolva antes de publicar. Renumerar, confirmar o número atual ou pular este capítulo.
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <input
                          type="number"
                          min="1"
                          step="any"
                          placeholder="Novo número"
                          defaultValue={String(selected.number)}
                          onChange={(e) => (e.currentTarget.dataset.v = e.target.value)}
                          className={`${inputCls} !w-32`}
                          aria-label="Novo número para renumerar"
                        />
                        <Btn
                          variant="ghost"
                          onClick={(e) => {
                            const v = Number((e.currentTarget.parentElement?.querySelector("input") as HTMLInputElement)?.value);
                            resolveConflict(selected.id, "renumber", Number.isFinite(v) && v > 0 ? v : undefined);
                          }}
                        >
                          Renumerar
                        </Btn>
                        <Btn variant="ghost" onClick={() => resolveConflict(selected.id, "confirm")}>
                          Confirmar número atual
                        </Btn>
                        <Btn variant="ghost" onClick={() => resolveConflict(selected.id, "skip")}>
                          Pular
                        </Btn>
                      </div>
                    </div>
                  )}
                  {dirty && (selected.state === "needs_review" || selected.state === "ready" || selected.state === "draft") && (
                    <p className="mt-3 text-xs text-slate-500">Salve a ordem das páginas para poder publicar.</p>
                  )}
                  {origIds.length > 0 && (
                    <label className="mt-3 inline-flex h-9 cursor-pointer items-center rounded-lg border border-white/10 px-3 text-sm text-slate-300 transition-colors hover:bg-white/5">
                      Adicionar páginas
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          addPages(selected.id, e.target.files);
                          e.currentTarget.value = "";
                        }}
                      />
                    </label>
                  )}
                </div>

                {selected.state === "processing" ? (
                  <div className="rounded-xl border border-white/5 bg-white/[0.02] py-14">
                    <Spinner label={`Processando capítulo${ELL}`} />
                  </div>
                ) : origIds.length === 0 ? (
                  <Empty icon="layers" title="Sem páginas" text="Este capítulo não tem imagens. Reenvie o arquivo." />
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="text-sm text-slate-400">
                        Arraste para reordenar.{" "}
                        <span className="hidden text-slate-500 md:inline">Teclado: Espaço para pegar, setas para mover.</span>
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <button onClick={reverse} className={toolBtn}>Inverter</button>
                        <button onClick={resetToSaved} className={toolBtn} title="Volta à ordem salva no servidor">Ordem salva</button>
                        <button onClick={() => moveTo(selectedKeys, "start")} disabled={selectedKeys.length === 0} className={toolBtn}>Início</button>
                        <button onClick={() => moveTo(selectedKeys, "end")} disabled={selectedKeys.length === 0} className={toolBtn}>Fim</button>
                        <button
                          onClick={() => removePages(selectedKeys)}
                          disabled={selectedKeys.length === 0}
                          className="h-9 rounded-lg border border-red-400/20 px-3 text-sm text-red-300 transition-colors hover:bg-red-500/10 disabled:opacity-40"
                        >
                          Remover ({selectedKeys.length})
                        </button>
                        <div role="group" aria-label="Tamanho das miniaturas" className="flex overflow-hidden rounded-lg border border-white/10">
                          {(["s", "m", "l"] as Size[]).map((s) => (
                            <button
                              key={s}
                              onClick={() => setSize(s)}
                              aria-pressed={size === s}
                              className={`h-9 w-9 text-sm transition-colors ${size === s ? "bg-indigo-500/20 text-white" : "text-slate-400 hover:bg-white/5"}`}
                            >
                              {s === "s" ? "P" : s === "m" ? "M" : "G"}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {selectedKeys.length > 0 && (
                      <div className="flex items-center justify-between rounded-lg border border-indigo-400/20 bg-indigo-400/10 px-3 py-2 text-sm text-indigo-200">
                        <span>{selectedKeys.length} página(s) selecionada(s)</span>
                        <button onClick={clearSelection} className="font-medium underline-offset-2 hover:underline">
                          Limpar seleção
                        </button>
                      </div>
                    )}

                    {removed.length > 0 && (
                      <div className="flex items-center justify-between rounded-lg border border-red-400/20 bg-red-400/10 px-3 py-2 text-sm text-red-200">
                        <span>
                          {removed.length} página{removed.length === 1 ? "" : "s"} marcada{removed.length === 1 ? "" : "s"} para remoção
                        </span>
                        <button onClick={restoreRemoved} className="font-medium underline-offset-2 hover:underline">
                          Restaurar
                        </button>
                      </div>
                    )}

                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragStart={onDragStart}
                      onDragEnd={onDragEnd}
                      onDragCancel={() => setActiveKey(null)}
                    >
                      <SortableContext items={visibleIds} strategy={rectSortingStrategy}>
                        <div ref={setRefs} className="max-h-[70vh] overflow-y-auto">
                          <div style={{ height: totalHeight, position: "relative" }}>
                            <ul
                              className="grid"
                              style={{
                                gap: GAP,
                                transform: `translateY(${padTop}px)`,
                                gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                              }}
                            >
                              {visibleSlice.map((k, i) => {
                                const p = pageById.get(k);
                                if (!p) return null;
                                const absoluteIndex = startIndex + i;
                                return (
                                  <SortableThumb
                                    key={k}
                                    id={k}
                                    page={p}
                                    index={absoluteIndex}
                                    changed={origIndex.get(k) !== absoluteIndex}
                                    selected={!!selectedPages[k]}
                                    onRemove={() => removePages([k])}
                                    onToggleSelect={() => toggleSelect(k)}
                                    onCover={() => selected && setCover(selected.id, p.position)}
                                    onReplace={(f) => selected && replacePage(selected.id, p.position, f)}
                                  />
                                );
                              })}
                            </ul>
                          </div>
                        </div>
                      </SortableContext>
                      <DragOverlay>
                        {activePage ? (
                          <div className="w-32 rotate-2 opacity-95 shadow-2xl">
                            <ThumbBody page={activePage} index={visibleIds.indexOf(activeKey!)} />
                          </div>
                        ) : null}
                      </DragOverlay>
                    </DndContext>
                  </>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {/* Barra fixa de salvar */}
      {dirty && (
        <div className="sticky bottom-4 z-20 mx-auto flex max-w-3xl items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-slate-950/90 px-4 py-3 shadow-xl backdrop-blur">
          <p className="text-sm text-amber-200">
            Alterações não salvas
            {removed.length > 0 && <span className="text-slate-400"> · {removed.length} a remover</span>}
          </p>
          <div className="flex gap-2">
            <Btn variant="ghost" onClick={discard} disabled={saving}>
              Descartar
            </Btn>
            <Btn onClick={saveOrder} disabled={saving}>
              {saving ? `Salvando${ELL}` : "Salvar ordem"}
            </Btn>
          </div>
        </div>
      )}

      {/* Modal de renumeracao */}
      {renumber && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setRenumber(null)} />
          <div role="dialog" aria-modal="true" aria-label="Renumerar em lote" className="relative w-full max-w-md rounded-2xl border border-white/10 bg-[#111830] p-6 shadow-2xl">
            <h3 className="mb-4 text-base font-semibold text-white">Renumerar em lote</h3>
            <p className="mb-4 text-sm text-slate-400">
              Reatribui números sequenciais aos capítulos de <strong className="text-white">#{renumber.from}</strong> até{" "}
              <strong className="text-white">#{renumber.to}</strong>, na ordem atual.
            </p>
            <div className="mb-4 flex items-center gap-3">
              <label className="flex-1 text-sm text-slate-300">
                De
                <input type="number" min="1" step="1" value={renumber.from} onChange={(e) => setRenumber({ ...renumber, from: e.target.value })} className={`${inputCls} mt-1`} />
              </label>
              <label className="flex-1 text-sm text-slate-300">
                Até
                <input type="number" min="1" step="1" value={renumber.to} onChange={(e) => setRenumber({ ...renumber, to: e.target.value })} className={`${inputCls} mt-1`} />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => setRenumber(null)}>
                Cancelar
              </Btn>
              <Btn onClick={doRenumber} disabled={renumbering}>
                {renumbering ? `Renumerando${ELL}` : "Renumerar"}
              </Btn>
            </div>
          </div>
        </div>
      )}

      {toast.node}
    </div>
  );
}