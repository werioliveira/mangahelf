"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  API_URL, Badge, Btn, Empty, Icon, Modal, PageHeader, Panel, SearchBox, SkeletonTable, Th,
  errMsg, fmtDate, useToast, type Tone,
} from "../_components/ui";
import type { Series } from "../_components/SeriesForm";
import { coverUrl } from "@/lib/api";

const ACCESS: Record<string, { label: string; tone: Tone }> = {
  public: { label: "Público", tone: "green" },
  vip_only: { label: "VIP", tone: "violet" },
};

const STATUS: Record<string, { label: string; tone: Tone }> = {
  ongoing: { label: "Em curso", tone: "sky" },
  hiatus: { label: "Hiato", tone: "amber" },
  completed: { label: "Completo", tone: "green" },
  cancelled: { label: "Cancelado", tone: "red" },
};

const TYPE: Record<string, string> = { manga: "Manga", manhwa: "Manhwa", manhua: "Manhua" };
const PUBLICATION_STATUS: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Rascunho", tone: "gray" },
  scheduled: { label: "Agendado", tone: "amber" },
  published: { label: "Publicado", tone: "green" },
  removed: { label: "Removido", tone: "red" },
};

async function request(path: string, init?: RequestInit) {
  const res = await fetch(`${API_URL}${path}`, { credentials: "include", ...init });
  if (!res.ok) throw new Error((await res.text()) || `Erro ${res.status}`);
  return res;
}

function FilterSelect({
  label, value, onChange, options,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="relative">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={[
          "h-10 appearance-none rounded-lg border bg-white/[0.03] pl-3 pr-9 text-sm outline-none transition-colors",
          "focus:border-indigo-400/60 focus:ring-2 focus:ring-indigo-400/20",
          value === "all"
            ? "border-white/10 text-slate-400 hover:border-white/20"
            : "border-indigo-400/40 text-slate-100",
          "[&>option]:bg-slate-900 [&>option]:text-slate-100",
        ].join(" ")}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      >
        <path d="m5 8 5 5 5-5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </label>
  );
}

const newBtnCls =
  "inline-flex h-10 items-center gap-2 rounded-lg bg-indigo-500 px-4 text-sm font-medium text-white transition-colors hover:bg-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300";

export default function SeriesPage() {
  const [items, setItems] = useState<Series[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const sentinelRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [filterAccess, setFilterAccess] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterType, setFilterType] = useState("all");

  const [toDelete, setToDelete] = useState<Series | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  const load = useCallback(async (cur: string | null = null, append = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("limit", "50");
      if (cur) params.set("cursor", cur);
      const res = await request(`/admin/series?${params.toString()}`);
      const data = await res.json();
      const newItems = Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []);
      const next = Array.isArray(data) ? null : (data?.next_cursor ?? null);
      const tot = Array.isArray(data) ? newItems.length : (typeof data?.total === "number" ? data.total : newItems.length);
      setItems((prev) => {
        const prevArr = Array.isArray(prev) ? prev : [];
        return append ? [...prevArr, ...newItems] : newItems;
      });
      setCursor(next);
      setHasMore(!!next && newItems.length > 0);
      setTotal(tot || newItems.length);
      setError("");
    } catch (e) {
      setError(errMsg(e, "Erro ao carregar séries"));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && hasMore && !loading && !loadingMore) {
        load(cursor, true);
      }
    }, { root: containerRef.current, rootMargin: "200px" });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loading, loadingMore, cursor, load]);

  // Mensagem deixada pelo editor ao salvar (o toast do editor some na navegação).
  useEffect(() => {
    try {
      const msg = sessionStorage.getItem("series-toast");
      if (msg) {
        sessionStorage.removeItem("series-toast");
        toast.show(msg);
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const remove = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await request(`/admin/series/${toDelete.id}`, { method: "DELETE" });
      setItems((p) => (Array.isArray(p) ? p : []).filter((s: any) => s.id !== toDelete.id));
      toast.show("Série excluída.");
      setToDelete(null);
    } catch (e) {
      toast.show(errMsg(e, "Erro ao excluir série"), false);
    } finally {
      setBusy(false);
    }
  };

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const safeItems = Array.isArray(items) ? items : ((items as any)?.items ?? []);
    return (Array.isArray(safeItems) ? safeItems : []).filter((s: any) => {
      if (filterAccess !== "all" && s.access !== filterAccess) return false;
      if (filterStatus !== "all" && s.status !== filterStatus) return false;
      if (filterType !== "all" && s.type !== filterType) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.slug.includes(q) ||
        (s.alt_titles ?? []).some((t: string) => t.toLowerCase().includes(q)) ||
        (s.authors ?? []).some((a: any) => a.name.toLowerCase().includes(q))
      );
    });
  }, [items, query, filterAccess, filterStatus, filterType]);

  const hasFilters = query !== "" || filterAccess !== "all" || filterStatus !== "all" || filterType !== "all";
  const clearFilters = () => {
    setQuery("");
    setFilterAccess("all");
    setFilterStatus("all");
    setFilterType("all");
  };

  if (loading) return <SkeletonTable rows={8} cols={7} />;

  const newBtn = (
    <Link href="/admin/series/new" className={newBtnCls}>
      <Icon name="plus" /> Nova série
    </Link>
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Séries"
        subtitle={`${items.length} no catálogo. Cadastre, edite e controle o acesso de cada obra.`}
        action={newBtn}
      />

      {error && (
        <div role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {/* Barra de filtros: uma linha só, em vez de três grupos de botões */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="min-w-[260px] flex-1 sm:max-w-md">
          <SearchBox value={query} onChange={setQuery} placeholder="Buscar por título, slug ou autor" />
        </div>
        <FilterSelect
          label="Tipo"
          value={filterType}
          onChange={setFilterType}
          options={[
            { value: "all", label: "Todos os tipos" },
            { value: "manga", label: "Manga" },
            { value: "manhwa", label: "Manhwa" },
            { value: "manhua", label: "Manhua" },
          ]}
        />
        <FilterSelect
          label="Status"
          value={filterStatus}
          onChange={setFilterStatus}
          options={[
            { value: "all", label: "Todos os status" },
            { value: "ongoing", label: "Em curso" },
            { value: "hiatus", label: "Hiato" },
            { value: "completed", label: "Completo" },
            { value: "cancelled", label: "Cancelado" },
          ]}
        />
        <FilterSelect
          label="Acesso"
          value={filterAccess}
          onChange={setFilterAccess}
          options={[
            { value: "all", label: "Todo acesso" },
            { value: "public", label: "Público" },
            { value: "vip_only", label: "VIP" },
          ]}
        />
        {hasFilters && (
          <button
            onClick={clearFilters}
            className="h-10 rounded-lg px-3 text-sm text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
          >
            Limpar filtros
          </button>
        )}
        <p className="ml-auto text-sm text-slate-500" aria-live="polite">
          {visible.length === items.length ? `${items.length} séries` : `${visible.length} de ${items.length}`}
        </p>
      </div>

      <Panel>
        {visible.length === 0 ? (
          <Empty
            icon="book"
            title={items.length === 0 ? "Nenhuma série cadastrada" : "Nada encontrado"}
            text={
              items.length === 0
                ? "Crie a primeira série para começar a publicar capítulos."
                : "Tente outro termo ou limpe os filtros."
            }
            action={items.length === 0 ? newBtn : undefined}
          />
        ) : (
          <div ref={containerRef} className="max-h-[65vh] overflow-auto">
            <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/5 bg-white/[0.02] sticky top-0 bg-[#111830] z-10">
                <tr>
                  <Th>Série</Th>
                  <Th>Tipo</Th>
                  <Th>Status</Th>
                  <Th>Capítulos</Th>
                  <Th>Acesso</Th>
                  <Th>Criada em</Th>
                  <Th right>Ações</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {visible.map((s) => {
                  const a = ACCESS[s.access] ?? { label: s.access, tone: "gray" as Tone };
                   const st = PUBLICATION_STATUS[s.publication_status] ?? { label: s.publication_status, tone: "gray" as Tone };
                  return (
                    <tr key={s.id} className="group transition-colors hover:bg-white/[0.03]">
                      <td className="max-w-md px-5 py-3.5">
                        {/* A célula inteira leva ao editor: não precisa mirar no ícone */}
                        <Link
                          href={`/admin/series/${s.id}`}
                          className="flex items-center gap-3 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-indigo-400/60"
                        >
                          <div className="relative h-16 w-11 shrink-0 overflow-hidden rounded-md bg-gradient-to-br from-indigo-500/30 to-sky-400/20 ring-1 ring-white/10">
                            {s.cover_storage_key ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={coverUrl(s.cover_storage_key) ?? ""}
                                alt={`Capa de ${s.title}`}
                                className="h-full w-full object-cover"
                                loading="lazy"
                              />
                            ) : (
                              <div className="grid h-full place-items-center text-sm font-bold text-indigo-200">
                                {s.title.charAt(0).toUpperCase()}
                              </div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-100 transition-colors group-hover:text-indigo-200">
                              {s.title}
                            </p>
                            <p className="truncate font-mono text-xs text-slate-500">/{s.slug}</p>
                            {s.alt_titles && s.alt_titles.length > 0 && (
                              <p className="mt-0.5 line-clamp-1 text-xs text-slate-500">
                                {s.alt_titles.slice(0, 2).join(" · ")}
                                {s.alt_titles.length > 2 && ` +${s.alt_titles.length - 2}`}
                              </p>
                            )}
                          </div>
                        </Link>
                      </td>
                      <td className="px-5 py-3.5 text-slate-400">{TYPE[s.type] ?? s.type}</td>
                      <td className="px-5 py-3.5">
                        <Badge tone={st.tone}>{st.label}</Badge>
                      </td>
                      <td className="px-5 py-3.5">
                        <Link
                          href={`/admin/chapters?series=${s.id}`}
                          className="inline-flex items-center gap-1.5 text-slate-300 transition-colors hover:text-indigo-300"
                        >
                          <Icon name="layers" className="h-3.5 w-3.5" />
                          {s.chapter_count}
                        </Link>
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge tone={a.tone}>{a.label}</Badge>
                      </td>
                      <td className="px-5 py-3.5 text-slate-500">{fmtDate(s.created_at)}</td>
                      <td className="px-5 py-3.5">
                        <div className="flex justify-end gap-1">
                          <Link
                            href={`/admin/series/${s.id}/upload`}
                            aria-label={`Enviar capítulos de ${s.title}`}
                            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
                          >
                            <Icon name="book" />
                          </Link>
                          <Link
                            href={`/admin/series/${s.id}`}
                            aria-label={`Editar ${s.title}`}
                            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
                          >
                            <Icon name="edit" />
                          </Link>
                          <button
                            onClick={() => setToDelete(s)}
                            aria-label={`Excluir ${s.title}`}
                            className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-300"
                          >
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

      {/* Modal só para confirmação de exclusão, que é onde ele faz sentido */}
      {toDelete && (
        <Modal
          title="Excluir série"
          onClose={() => setToDelete(null)}
          footer={
            <>
              <Btn variant="ghost" onClick={() => setToDelete(null)}>
                Cancelar
              </Btn>
              <Btn variant="danger" onClick={remove} disabled={busy}>
                {busy ? "Excluindo…" : "Excluir"}
              </Btn>
            </>
          }
        >
          <p className="text-sm text-slate-300">
            Tem certeza que deseja excluir <strong className="text-white">{toDelete.title}</strong>?
            {toDelete.chapter_count > 0 && (
              <span className="mt-2 block text-amber-300">
                Esta série tem {toDelete.chapter_count} capítulo(s) que também podem ser afetados.
              </span>
            )}
          </p>
        </Modal>
      )}

      {toast.node}
    </div>
  );
}