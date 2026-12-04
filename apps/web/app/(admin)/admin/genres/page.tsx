"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, Search, Edit, Trash2, Tag, Loader2 } from "lucide-react";
import {
  API_URL,
  Badge,
  Btn,
  Empty,
  Icon,
  Modal,
  PageHeader,
  Panel,
  SearchBox,
  SkeletonTable,
  Th,
  errMsg,
  fmtDate,
  useToast,
} from "../_components/ui";

async function request(path: string, init?: RequestInit) {
  const res = await fetch(`${API_URL}${path}`, { credentials: "include", ...init });
  if (!res.ok) throw new Error((await res.text()) || `Erro ${res.status}`);
  return res;
}

const newBtnCls =
  "inline-flex h-10 items-center gap-2 rounded-lg bg-indigo-500 px-4 text-sm font-medium text-white transition-colors hover:bg-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300";

type Genre = {
  id: string;
  slug: string;
  label: string;
  color: string;
  created_at: string;
  updated_at: string;
};

export default function GenresPage() {
  const [items, setItems] = useState<Genre[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const sentinelRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");

  const [toDelete, setToDelete] = useState<Genre | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Genre | null>(null);
  const [formData, setFormData] = useState({ slug: "", label: "", color: "#6366f1" });
  const toast = useToast();

  const load = useCallback(async (cur: string | null = null, append = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("limit", "50");
      if (cur) params.set("cursor", cur);
      const res = await request(`/admin/genres?${params.toString()}`);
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
      setError(errMsg(e, "Erro ao carregar generos"));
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

  const visible = items.filter((g) => {
    if (!query) return true;
    const q = query.toLowerCase();
    return g.slug.includes(q) || g.label.toLowerCase().includes(q);
  });

  const openCreate = () => {
    setFormData({ slug: "", label: "", color: "#6366f1" });
    setEditing(null);
    setCreating(true);
  };

  const openEdit = (g: Genre) => {
    setFormData({ slug: g.slug, label: g.label, color: g.color });
    setEditing(g);
    setCreating(false);
  };

  const closeModal = () => {
    setEditing(null);
    setCreating(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (editing) {
        await request(`/admin/genres/${editing.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            label: formData.label,
            color: formData.color,
          }),
        });
        toast.show("Genero atualizado.");
      } else {
        await request("/admin/genres", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(formData),
        });
        toast.show("Genero criado.");
      }
      closeModal();
      load();
    } catch (e) {
      toast.show(errMsg(e, "Erro ao salvar genero"), false);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await request(`/admin/genres/${toDelete.id}`, { method: "DELETE" });
      setItems((p) => (Array.isArray(p) ? p : []).filter((g) => g.id !== toDelete.id));
      toast.show("Genero excluido.");
      setToDelete(null);
    } catch (e) {
      toast.show(errMsg(e, "Erro ao excluir genero"), false);
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <SkeletonTable rows={8} cols={5} />;

  const newBtn = (
    <button onClick={openCreate} className={newBtnCls} disabled={creating || editing !== null}>
      <Icon name="plus" /> Novo genero
    </button>
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Generos"
        subtitle={`${items.length} generos cadastrados. Use para classificar suas series em acao, fantasia, romance e mais.`}
        action={newBtn}
      />

      {error && (
        <div role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="min-w-[260px] flex-1 sm:max-w-md">
          <SearchBox value={query} onChange={setQuery} placeholder="Buscar por slug ou label" />
        </div>
        <p className="ml-auto text-sm text-slate-500" aria-live="polite">
          {visible.length === items.length ? `${items.length} generos` : `${visible.length} de ${items.length}`}
        </p>
      </div>

      <Panel>
        {visible.length === 0 ? (
          <Empty
            icon="tag"
            title={items.length === 0 ? "Nenhum genero cadastrado" : "Nada encontrado"}
            text={items.length === 0 ? "Crie o primeiro genero para classificar series." : "Tente outro termo ou limpe os filtros."}
            action={items.length === 0 ? newBtn : undefined}
          />
        ) : (
          <div ref={containerRef} className="max-h-[65vh] overflow-auto">
            <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/5 bg-white/[0.02] sticky top-0 bg-[#111830] z-10">
                <tr>
                  <Th>Genero</Th>
                  <Th>Slug</Th>
                  <Th>Cor</Th>
                  <Th>Criado em</Th>
                  <Th right>Acoes</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {visible.map((g) => (
                  <tr key={g.id} className="group transition-colors hover:bg-white/[0.03]">
                    <td className="px-5 py-3.5">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-full border" style={{ backgroundColor: `${g.color}20`, borderColor: `${g.color}60`, color: g.color }}>
                        <Tag className="h-2.5 w-2.5" />
                        {g.label}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-400">{g.slug}</td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded border" style={{ backgroundColor: g.color }} />
                        <span className="text-xs font-mono text-slate-400">{g.color}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-slate-500">{fmtDate(g.created_at)}</td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={() => openEdit(g)}
                          aria-label={`Editar ${g.label}`}
                          className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
                        >
                          <Icon name="edit" />
                        </button>
                        <button
                          onClick={() => setToDelete(g)}
                          aria-label={`Excluir ${g.label}`}
                          className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-500/10 hover:text-red-300"
                        >
                          <Icon name="trash" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            <div ref={sentinelRef} className="h-1" />
          </div>
        )}
      </Panel>

      {(creating || editing) && (
        <Modal
          title={editing ? "Editar genero" : "Novo genero"}
          onClose={closeModal}
          footer={
            <>
              <Btn variant="ghost" onClick={closeModal} disabled={busy}>
                Cancelar
              </Btn>
              <Btn onClick={handleSubmit} disabled={busy} type="submit" form="genre-form">
                {busy ? "Salvando…" : editing ? "Atualizar" : "Criar"}
              </Btn>
            </>
          }
        >
          <form id="genre-form" onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-300">Slug</label>
                <input
                  type="text"
                  value={formData.slug}
                  onChange={(e) => setFormData({ ...formData, slug: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "") })}
                  placeholder="ex: acao"
                  className="w-full rounded-lg border border-white/10 bg-[#0b1020] px-3 py-2.5 text-sm text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-indigo-400/60 focus:ring-2 focus:ring-indigo-400/20 [color-scheme:dark]"
                  required
                  disabled={!!editing}
                />
                <p className="text-xs text-slate-500">Apenas letras minusculas, numeros, hifen e underline.</p>
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-300">Label</label>
                <input
                  type="text"
                  value={formData.label}
                  onChange={(e) => setFormData({ ...formData, label: e.target.value })}
                  placeholder="ex: Acao"
                  className="w-full rounded-lg border border-white/10 bg-[#0b1020] px-3 py-2.5 text-sm text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-indigo-400/60 focus:ring-2 focus:ring-indigo-400/20 [color-scheme:dark]"
                  required
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-300">Cor</label>
              <input
                type="color"
                value={formData.color}
                onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                className="w-full h-10 rounded-lg border border-white/10 bg-transparent cursor-pointer"
              />
            </div>
          </form>
        </Modal>
      )}

      {toDelete && (
        <Modal
          title="Excluir genero"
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
            Tem certeza que deseja excluir <strong className="text-white">{toDelete.label}</strong>?
            <span className="mt-2 block text-amber-300">
              Generos em uso por series nao podem ser excluidos.
            </span>
          </p>
        </Modal>
      )}

      {toast.node}
    </div>
  );
}
