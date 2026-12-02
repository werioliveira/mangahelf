"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  API_URL, Badge, Btn, Empty, Field, Icon, Modal, PageHeader, Panel, SearchBox, Segmented, Th,
  errMsg, fmtDate, inputCls, useToast, type Tone,
} from "../_components/ui";
import { getSeriesChapters, type ChapterReview, type PageOrderItem } from "@/lib/api";

type Chapter = {
  id: string;
  series_id: string;
  series_title?: string;
  number: number;
  title: string;
  state: string;
  access: string;
  has_conflict?: boolean;
  number_ambiguous?: boolean;
  scheduled_at?: string | null;
  created_at: string;
};

const STATE: Record<string, { label: string; tone: Tone }> = {
  published: { label: "Publicado", tone: "green" },
  needs_review: { label: "Revisão", tone: "amber" },
  processing: { label: "Processando", tone: "amber" },
  scheduled: { label: "Agendado", tone: "sky" },
  ready: { label: "Pronto", tone: "sky" },
  draft: { label: "Rascunho", tone: "gray" },
  removed: { label: "Removido", tone: "red" },
};

// A API pode devolver "vip" ou "vip_only"; tratamos os dois como VIP.
const normAccess = (a: string) => (a === "vip" ? "vip_only" : a);
const ACCESS: Record<string, { label: string; tone: Tone }> = {
  public: { label: "Público", tone: "sky" },
  early: { label: "Antecipado", tone: "amber" },
  vip_only: { label: "VIP", tone: "violet" },
};

// Estados a partir dos quais é possível publicar (transições do eixo editorial).
const PUBLISHABLE = new Set(["needs_review", "draft", "scheduled", "ready"]);

type ChapterEditForm = {
  state: string;
  access: string;
  scheduled_at: string;
};

const EMPTY_EDIT: ChapterEditForm = { state: "draft", access: "public", scheduled_at: "" };

function fromChapter(c: Chapter): ChapterEditForm {
  return {
    state: c.state,
    access: normAccess(c.access),
    scheduled_at: c.scheduled_at ? toLocalInput(c.scheduled_at) : "",
  };
}

function toPayload(f: ChapterEditForm) {
  const body: Record<string, unknown> = { state: f.state, access: f.access };
  if (f.state === "scheduled" && f.scheduled_at) {
    body.scheduled_at = new Date(f.scheduled_at).toISOString();
  }
  return body;
}

type SortKey = "newest" | "oldest" | "number_asc" | "number_desc";
type BulkAction = "delete" | "publish" | "unpublish";

// Converte ISO timestamp para valor de <input type="datetime-local"> no fuso local.
function toLocalInput(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ChaptersPage() {
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [seriesMap, setSeriesMap] = useState<Map<string, string>>(new Map());
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const sentinelRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState("all");
  const [seriesFilter, setSeriesFilter] = useState("all");
  const [accessFilter, setAccessFilter] = useState("all");
  const [conflictOnly, setConflictOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>("newest");

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState<BulkAction | null>(null);
  const [confirm, setConfirm] = useState<{ action: BulkAction; ids: string[] } | null>(null);

  const [editing, setEditing] = useState<Chapter | null>(null);
  const [editForm, setEditForm] = useState<ChapterEditForm>(EMPTY_EDIT);
  const editInitial = useRef<string>(JSON.stringify(EMPTY_EDIT));
  const editDirty = useMemo(() => JSON.stringify(editForm) !== editInitial.current, [editForm]);
  const [editPages, setEditPages] = useState<ChapterReview["pages"]>([]);
  const [editVersion, setEditVersion] = useState("");
  const [editPagesLoading, setEditPagesLoading] = useState(false);
  const [editPagesSaving, setEditPagesSaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<Chapter | null>(null);
  const [deleting, setDeleting] = useState(false);
  const toast = useToast();

  const loadChapters = useCallback(async (cur?: string | null, append = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("limit", "50");
      if (cur) params.set("cursor", cur);
      const res = await fetch(`${API_URL}/admin/chapters?${params.toString()}`, { credentials: "include", headers: { "X-MS-Admin": "1" } });
      if (!res.ok) throw new Error((await res.text()) || `Erro ${res.status}`);
      const data = await res.json();
      const newItems: Chapter[] = Array.isArray(data) ? data : (data?.items ?? []);
      const next: string | null = Array.isArray(data) ? null : (data?.next_cursor ?? null);
      const tot: number = Array.isArray(data) ? newItems.length : (data?.total ?? 0);
      setChapters((prev) => (append ? [...prev, ...newItems] : newItems));
      setCursor(next);
      setHasMore(!!next && newItems.length > 0);
      setTotal(tot || newItems.length);

      const map = new Map<string, string>();
      let scur: string | null = null;
      do {
        const sp = new URLSearchParams();
        sp.set("limit", "200");
        if (scur) sp.set("cursor", scur);
        const seriesRes = await fetch(`${API_URL}/admin/series?${sp.toString()}`, { credentials: "include", headers: { "X-MS-Admin": "1" } });
        if (!seriesRes.ok) break;
        const seriesData = await seriesRes.json();
        const arr = Array.isArray(seriesData) ? seriesData : (seriesData?.items ?? []);
        (arr ?? []).forEach((s: any) => map.set(s.id, s.title));
        scur = Array.isArray(seriesData) ? null : (seriesData?.next_cursor ?? null);
      } while (scur);
      setSeriesMap(map);
      setError("");
    } catch (e) {
      setError(errMsg(e, "Erro ao carregar capítulos"));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    const sid = new URLSearchParams(window.location.search).get("series");
    if (sid) setSeriesFilter(sid);
    loadChapters();
  }, [loadChapters]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && hasMore && !loading && !loadingMore) {
        loadChapters(cursor, true);
      }
    }, { root: containerRef.current, rootMargin: "200px" });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loading, loadingMore, cursor, loadChapters]);

  // Avisa antes de sair com alterações não salvas no capítulo em edição
  useEffect(() => {
    if (!editing || !editDirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [editing, editDirty]);

  const seriesOptions = useMemo(() => {
    return [...seriesMap.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [seriesMap]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const safeChapters = Array.isArray(chapters) ? chapters : ((chapters as any)?.items ?? []);
    const filtered = (Array.isArray(safeChapters)?safeChapters:[]).filter(
      (c) =>
        (stateFilter === "all" || c.state === stateFilter) &&
        (seriesFilter === "all" || c.series_id === seriesFilter) &&
        (accessFilter === "all" || normAccess(c.access) === accessFilter) &&
        (!conflictOnly || c.has_conflict === true) &&
        (!q || c.title.toLowerCase().includes(q) || String(c.number).includes(q) || (seriesMap.get(c.series_id) ?? "").toLowerCase().includes(q)),
    );
    const sorted = [...filtered];
    switch (sort) {
      case "oldest":
        sorted.sort((a, b) => a.created_at.localeCompare(b.created_at));
        break;
      case "number_asc":
        sorted.sort((a, b) => a.number - b.number || a.created_at.localeCompare(b.created_at));
        break;
      case "number_desc":
        sorted.sort((a, b) => b.number - a.number || a.created_at.localeCompare(b.created_at));
        break;
      default:
        sorted.sort((a, b) => b.created_at.localeCompare(a.created_at));
    }
    return sorted;
  }, [chapters, query, stateFilter, seriesFilter, accessFilter, conflictOnly, sort, seriesMap]);

  const count = (s: string) => (Array.isArray(chapters)?chapters:[]).filter((c: any) => c.state === s).length;
  const conflictCount = useMemo(
    () => (Array.isArray(chapters)?chapters:[]).filter((c: any) => c.has_conflict === true).length,
    [chapters],
  );

  const selectedChapters = useMemo(() => (Array.isArray(chapters)?chapters:[]).filter((c: any) => selected.has(c.id)), [chapters, selected]);
  const publishableIds = useMemo(
    () => selectedChapters.filter((c) => PUBLISHABLE.has(c.state)).map((c) => c.id),
    [selectedChapters],
  );
  const publishedIds = useMemo(
    () => selectedChapters.filter((c) => c.state === "published").map((c) => c.id),
    [selectedChapters],
  );

  const allVisibleSelected = visible.length > 0 && visible.every((c) => selected.has(c.id));

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (visible.every((c) => next.has(c.id))) {
        visible.forEach((c) => next.delete(c.id));
      } else {
        visible.forEach((c) => next.add(c.id));
      }
      return next;
    });
  };

  const clearSelection = () => setSelected(new Set());

  const setEdit = <K extends keyof ChapterEditForm>(k: K, v: ChapterEditForm[K]) => {
    setEditForm((p) => ({ ...p, [k]: v }));
  };

  const openEdit = async (c: Chapter) => {
    setEditing(c);
    setEditForm(fromChapter(c));
    editInitial.current = JSON.stringify(fromChapter(c));
    setEditPages([]);
    setEditVersion("");
    setEditPagesLoading(true);
    try {
      const list = await getSeriesChapters(c.series_id);
      const found = list.find((x) => x.id === c.id);
      if (found) {
        setEditPages([...found.pages].sort((a, b) => a.position - b.position));
        setEditVersion(found.version);
      }
    } catch {
      // silencioso: reordenação é opcional
    } finally {
      setEditPagesLoading(false);
    }
  };

  const moveEditPage = (idx: number, dir: -1 | 1) => {
    setEditPages((prev) => {
      const next = [...prev];
      const j = idx + dir;
      if (j < 0 || j >= next.length) return prev;
      [next[idx], next[j]] = [next[j], next[idx]];
      return next;
    });
  };

  const savePageOrder = async () => {
    if (!editing) return;
    if (editPages.length === 0) return;
    setEditPagesSaving(true);
    try {
      const order: PageOrderItem[] = editPages.map((p, i) => ({ page_id: p.page_id, position: i + 1 }));
      const res = await fetch(`${API_URL}/admin/chapters/${editing.id}/pages/order`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-MS-Admin": "1" },
        body: JSON.stringify({ order, version: editVersion }),
      });
      if (!res.ok) throw new Error((await res.text()) || "Erro ao salvar ordem");
      const data = await res.json().catch(() => ({ version: editVersion }));
      if (data?.version) setEditVersion(data.version);
      toast.show("Ordem das páginas salva.");
    } catch (e) {
      toast.show(errMsg(e, "Erro ao salvar ordem"), false);
    } finally {
      setEditPagesSaving(false);
    }
  };

  const save = async () => {
    if (!editing) return;
    if (editForm.state === "scheduled" && !editForm.scheduled_at) {
      toast.show("Informe a data/hora do agendamento.", false);
      return;
    }
    setSaving(true);
    try {
      const body = toPayload(editForm);
      const res = await fetch(`${API_URL}/admin/chapters/${editing.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-MS-Admin": "1" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error((await res.text()) || "Erro ao salvar");
      const scheduled = editForm.state === "scheduled";
      setChapters((p) =>
        p.map((c) =>
          c.id === editing.id
            ? { ...c, state: editForm.state, access: editForm.access, scheduled_at: scheduled ? (body.scheduled_at as string) : null }
            : c,
        ),
      );
      toast.show(scheduled ? "Capítulo agendado." : "Capítulo atualizado.");
      editInitial.current = JSON.stringify(editForm);
      setEditing(null);
    } catch (e) {
      toast.show(errMsg(e, "Erro ao editar capítulo"), false);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      const res = await fetch(`${API_URL}/admin/chapters/${toDelete.id}`, {
        method: "DELETE",
        credentials: "include",
        headers: { "X-MS-Admin": "1" },
      });
      if (!res.ok) throw new Error((await res.text()) || "Erro ao excluir");
      setChapters((p) => p.filter((c) => c.id !== toDelete.id));
      toast.show("Capítulo excluído.");
      setToDelete(null);
    } catch (e) {
      toast.show(errMsg(e, "Erro ao excluir capítulo"), false);
    } finally {
      setDeleting(false);
    }
  };

  const requestBulk = (action: BulkAction, ids: string[]) => {
    if (ids.length === 0) return;
    setConfirm({ action, ids });
  };

  const runBulk = async () => {
    if (!confirm) return;
    const { action, ids } = confirm;
    setBulkBusy(action);
    try {
      const res = await fetch(`${API_URL}/admin/chapters/bulk`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json", "X-MS-Admin": "1" },
        body: JSON.stringify({ ids, action }),
      });
      if (!res.ok) throw new Error((await res.text()) || "Erro na ação em lote");
      const data = (await res.json()) as { ok: number; failed: number };
      const verb = action === "delete" ? "excluídos" : action === "publish" ? "publicados" : "despublicados";
      if (data.failed > 0) {
        toast.show(`${data.ok} ${verb}, ${data.failed} falharam.`, false);
      } else {
        toast.show(`${data.ok} capítulo(s) ${verb}.`);
      }
      setConfirm(null);
      clearSelection();
      await loadChapters();
    } catch (e) {
      toast.show(errMsg(e, "Erro na ação em lote"), false);
    } finally {
      setBulkBusy(null);
    }
  };

  const confirmCopy = (() => {
    if (!confirm) return { title: "", body: null as ReactNode, cta: "" };
    const n = confirm.ids.length;
    if (confirm.action === "delete") {
      return {
        title: "Excluir capítulos",
        cta: `Excluir ${n}`,
        body: (
          <p className="text-sm text-slate-300">
            Tem certeza que deseja excluir <strong className="text-white">{n} capítulo(s)</strong> selecionado(s)? Esta ação não pode ser desfeita.
          </p>
        ),
      };
    }
    if (confirm.action === "publish") {
      return {
        title: "Publicar capítulos",
        cta: `Publicar ${n}`,
        body: (
          <p className="text-sm text-slate-300">
            Publicar <strong className="text-white">{n} capítulo(s)</strong>? Capítulos com conflito de numeração serão ignorados.
          </p>
        ),
      };
    }
    return {
      title: "Despublicar capítulos",
      cta: `Despublicar ${n}`,
      body: (
        <p className="text-sm text-slate-300">
          Despublicar <strong className="text-white">{n} capítulo(s)</strong>? Eles voltarão para rascunho.
        </p>
      ),
    };
  })();

  const hasFilters = query !== "" || stateFilter !== "all" || seriesFilter !== "all" || accessFilter !== "all" || conflictOnly;
  const clearFilters = () => {
    setQuery("");
    setStateFilter("all");
    setSeriesFilter("all");
    setAccessFilter("all");
    setConflictOnly(false);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Capítulos" subtitle={`${chapters.length} capítulos em ${seriesOptions.length} séries. Controle o estado de publicação e o acesso.`} />

      {error && (
        <div className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <SearchBox value={query} onChange={setQuery} placeholder="Buscar capítulo ou série" />
        <select
          value={seriesFilter}
          onChange={(e) => setSeriesFilter(e.target.value)}
          aria-label="Filtrar por série"
          className={`${inputCls} !w-auto !rounded-xl !bg-[#111830]`}
        >
          <option value="all">Todas as séries</option>
          {seriesOptions.map(([id, name]) => (
            <option key={id} value={id}>{name}</option>
          ))}
        </select>
        <select
          value={accessFilter}
          onChange={(e) => setAccessFilter(e.target.value)}
          aria-label="Filtrar por acesso"
          className={`${inputCls} !w-auto !rounded-xl !bg-[#111830]`}
        >
          <option value="all">Todo acesso</option>
          <option value="public">Público</option>
          <option value="early">Antecipado</option>
          <option value="vip_only">VIP</option>
        </select>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as SortKey)}
          aria-label="Ordenar"
          className={`${inputCls} !w-auto !rounded-xl !bg-[#111830]`}
        >
          <option value="newest">Mais recentes</option>
          <option value="oldest">Mais antigos</option>
          <option value="number_asc">Número ↑</option>
          <option value="number_desc">Número ↓</option>
        </select>
        <button
          onClick={() => setConflictOnly((v) => !v)}
          aria-pressed={conflictOnly}
          className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors ${
            conflictOnly
              ? "border-amber-400/40 bg-amber-400/10 text-amber-300"
              : "border-white/10 bg-white/5 text-slate-400 hover:text-white"
          }`}
        >
          <Icon name="alert" className="h-4 w-4" />
          Conflito
          <span className="rounded-full bg-white/10 px-1.5 text-xs">{conflictCount}</span>
        </button>
        {hasFilters && (
          <button onClick={clearFilters} className="text-sm text-slate-500 underline-offset-4 hover:text-slate-300 hover:underline">
            Limpar filtros
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          value={stateFilter}
          onChange={setStateFilter}
          options={[
            { value: "all", label: "Todos", count: chapters.length },
            { value: "published", label: "Publicados", count: count("published") },
            { value: "needs_review", label: "Revisão", count: count("needs_review") },
            { value: "draft", label: "Rascunhos", count: count("draft") },
            { value: "processing", label: "Processando", count: count("processing") },
          ]}
        />
      </div>

      {selected.size > 0 && (
        <div className="sticky top-16 z-30 flex flex-wrap items-center gap-3 rounded-xl border border-indigo-400/30 bg-indigo-400/10 px-4 py-3 backdrop-blur">
          <span className="text-sm font-medium text-indigo-200">{selected.size} selecionado(s)</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Btn
              variant="ghost"
              onClick={() => requestBulk("publish", publishableIds)}
              disabled={publishableIds.length === 0 || bulkBusy !== null}
            >
              <Icon name="check" className="h-4 w-4" /> Publicar ({publishableIds.length})
            </Btn>
            <Btn
              variant="ghost"
              onClick={() => requestBulk("unpublish", publishedIds)}
              disabled={publishedIds.length === 0 || bulkBusy !== null}
            >
              Despublicar ({publishedIds.length})
            </Btn>
            <Btn
              variant="danger"
              onClick={() => requestBulk("delete", [...selected])}
              disabled={bulkBusy !== null}
            >
              <Icon name="trash" className="h-4 w-4" /> Excluir ({selected.size})
            </Btn>
            <button onClick={clearSelection} className="rounded-lg px-2 py-1 text-sm text-slate-400 hover:text-white">
              Limpar
            </button>
          </div>
        </div>
      )}

      {loading && chapters.length === 0 && (
        <Panel>
          <div className="space-y-3 p-6">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-12 animate-pulse rounded-lg bg-white/5" />
            ))}
          </div>
        </Panel>
      )}

      <Panel>
        {loading && chapters.length === 0 ? null : visible.length === 0 ? (
          <Empty
            icon="layers"
            title={chapters.length === 0 ? "Nenhum capítulo ainda" : "Nenhum capítulo encontrado"}
            text={chapters.length === 0 ? "Os capítulos enviados para as séries aparecem aqui." : "Ajuste a busca ou os filtros."}
          />
        ) : (
          <div ref={containerRef} className="max-h-[65vh] overflow-auto">
            <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/5 bg-white/[0.02] sticky top-0 bg-[#111830] z-10">
                <tr>
                  <Th className="!w-10">
                    <input
                      type="checkbox"
                      aria-label="Selecionar todos"
                      checked={allVisibleSelected}
                      onChange={toggleAll}
                      className="h-4 w-4 cursor-pointer rounded border-white/20 bg-transparent accent-indigo-500"
                    />
                  </Th>
                  <Th>Série</Th>
                  <Th>Capítulo</Th>
                  <Th>Estado</Th>
                  <Th>Acesso</Th>
                  <Th>Criado em</Th>
                  <Th right>Ações</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {visible.map((c) => {
                  const st = STATE[c.state] ?? { label: c.state, tone: "gray" as Tone };
                  const ac = ACCESS[normAccess(c.access)] ?? { label: c.access, tone: "gray" as Tone };
                  const hasConflict = c.has_conflict === true;
                  const isSelected = selected.has(c.id);
                  return (
                    <tr key={c.id} className={`transition-colors ${isSelected ? "bg-indigo-400/[0.07]" : "hover:bg-white/[0.03]"}`}>
                      <td className="px-5 py-3.5">
                        <input
                          type="checkbox"
                          aria-label={`Selecionar capítulo ${c.number}`}
                          checked={isSelected}
                          onChange={() => toggleSelect(c.id)}
                          className="h-4 w-4 cursor-pointer rounded border-white/20 bg-transparent accent-indigo-500"
                        />
                      </td>
                      <td className="px-5 py-3.5 font-medium text-slate-200">{seriesMap.get(c.series_id) || c.series_id}</td>
                      <td className="px-5 py-3.5">
                        <span className="mr-2 font-mono text-xs text-indigo-300">#{c.number}</span>
                        <span className="text-slate-300">{c.title}</span>
                        {hasConflict && <span className="ml-2"><Badge tone="red">Conflito</Badge></span>}
                      </td>
                      <td className="px-5 py-3.5"><Badge tone={st.tone}>{st.label}</Badge></td>
                      <td className="px-5 py-3.5"><Badge tone={ac.tone}>{ac.label}</Badge></td>
                      <td className="px-5 py-3.5 text-slate-500">{fmtDate(c.created_at)}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex justify-end gap-1">
                          <button onClick={() => openEdit(c)} aria-label={`Editar capítulo ${c.number}`} className="rounded-lg p-2 text-slate-400 hover:bg-white/5 hover:text-white">
                            <Icon name="edit" />
                          </button>
                          <button onClick={() => setToDelete(c)} aria-label={`Excluir capítulo ${c.number}`} className="rounded-lg p-2 text-slate-400 hover:bg-red-500/10 hover:text-red-300">
                            <Icon name="trash" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
            <div ref={sentinelRef} className="h-1" />
          </div>
        )}
      </Panel>

      {loadingMore && (
        <div className="flex justify-center py-4 text-sm text-slate-500">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-indigo-400 border-t-transparent" />
        </div>
      )}
      {!hasMore && chapters.length > 0 && (
        <p className="py-4 text-center text-xs text-slate-500">Fim da lista.</p>
      )}

      {editing && (
        <Modal
          title="Editar capítulo"
          onClose={() => setEditing(null)}
          footer={
            <>
              <Btn variant="ghost" onClick={() => setEditing(null)}>Cancelar</Btn>
              <Btn onClick={save} disabled={saving}>{saving ? "Salvando…" : "Salvar alterações"}</Btn>
            </>
          }
        >
          <div className="rounded-lg bg-white/[0.03] px-4 py-3">
            <p className="text-xs text-slate-500">{editing.series_title || editing.series_id}</p>
            <p className="mt-0.5 text-sm font-medium text-slate-100">#{editing.number} · {editing.title}</p>
          </div>
          <Field label="Estado">
            <select value={editForm.state} onChange={(e) => setEdit("state", e.target.value)} className={inputCls}>
              <option value="draft">Rascunho</option>
              <option value="needs_review">Revisão</option>
              <option value="scheduled">Agendado</option>
              <option value="processing">Processando</option>
              <option value="published">Publicado</option>
              <option value="removed">Removido</option>
            </select>
          </Field>
          <Field label="Acesso">
            <select value={editForm.access} onChange={(e) => setEdit("access", e.target.value)} className={inputCls}>
              <option value="public">Público</option>
              <option value="early">Acesso antecipado</option>
              <option value="vip_only">Somente VIP</option>
            </select>
          </Field>
          {editForm.state === "scheduled" && (
            <Field label="Publicar em" hint="O capítulo será publicado automaticamente neste horário.">
              <input
                type="datetime-local"
                value={editForm.scheduled_at}
                onChange={(e) => setEdit("scheduled_at", e.target.value)}
                className={inputCls}
              />
            </Field>
          )}
          <div className="rounded-lg bg-white/[0.03] px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-slate-200">Ordem das páginas</p>
              {editPages.length > 0 && (
                <button
                  onClick={savePageOrder}
                  disabled={editPagesSaving || editPagesLoading}
                  className="rounded-md bg-indigo-500 px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-indigo-400 disabled:opacity-40"
                >
                  {editPagesSaving ? "Salvando…" : "Salvar ordem"}
                </button>
              )}
            </div>
            {editPagesLoading ? (
              <p className="mt-2 text-xs text-slate-500">Carregando páginas…</p>
            ) : editPages.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">Nenhuma página disponível para reordenar.</p>
            ) : (
              <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto pr-1">
                {editPages.map((p, i) => (
                  <li
                    key={p.page_id}
                    className="flex items-center gap-2 rounded-md bg-white/[0.03] px-2 py-1.5 text-xs text-slate-300"
                  >
                    <span className="w-6 text-right text-slate-500">{i + 1}</span>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.thumb_url} alt="" className="h-10 w-8 rounded object-cover" />
                    <span className="flex-1 truncate text-slate-500">{p.storage_key.split("/").pop()}</span>
                    <button
                      onClick={() => moveEditPage(i, -1)}
                      disabled={i === 0}
                      aria-label="Mover para cima"
                      className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-white/5 hover:text-white disabled:opacity-30"
                    >↑</button>
                    <button
                      onClick={() => moveEditPage(i, 1)}
                      disabled={i === editPages.length - 1}
                      aria-label="Mover para baixo"
                      className="rounded px-1.5 py-0.5 text-slate-400 hover:bg-white/5 hover:text-white disabled:opacity-30"
                    >↓</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Modal>
      )}

      {toDelete && (
        <Modal
          title="Excluir capítulo"
          onClose={() => setToDelete(null)}
          footer={
            <>
              <Btn variant="ghost" onClick={() => setToDelete(null)}>Cancelar</Btn>
              <Btn variant="danger" onClick={remove} disabled={deleting}>{deleting ? "Excluindo…" : "Excluir"}</Btn>
            </>
          }
        >
          <p className="text-sm text-slate-300">
            Tem certeza que deseja excluir <strong className="text-white">#{toDelete.number} · {toDelete.title}</strong>?
          </p>
        </Modal>
      )}

      {confirm && (
        <Modal
          title={confirmCopy.title}
          onClose={() => (bulkBusy ? null : setConfirm(null))}
          footer={
            <>
              <Btn variant="ghost" onClick={() => setConfirm(null)} disabled={bulkBusy !== null}>Cancelar</Btn>
              <Btn variant={confirm.action === "delete" ? "danger" : "primary"} onClick={runBulk} disabled={bulkBusy !== null}>
                {bulkBusy ? "Processando…" : confirmCopy.cta}
              </Btn>
            </>
          }
        >
          {confirmCopy.body}
        </Modal>
      )}

      {toast.node}
    </div>
  );
}