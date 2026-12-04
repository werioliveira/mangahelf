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
  type Tone,
} from "../_components/ui";
import { Select } from "@/components/Select";

const CATEGORY_LABEL: Record<string, string> = {
  genre: "Gênero",
  content_warning: "Aviso de conteúdo",
  theme: "Tema",
};

const CATEGORY_TONE: Record<string, Tone> = {
  genre: "sky",
  content_warning: "amber",
  theme: "violet",
};

async function request(path: string, init?: RequestInit) {
  const res = await fetch(`${API_URL}${path}`, { credentials: "include", ...init });
  if (!res.ok) throw new Error((await res.text()) || `Erro ${res.status}`);
  return res;
}

const newBtnCls =
  "inline-flex h-10 items-center gap-2 rounded-lg bg-indigo-500 px-4 text-sm font-medium text-white transition-colors hover:bg-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300";

type ContentTag = {
  id: string;
  slug: string;
  label: string;
  description?: string;
  category: "genre" | "content_warning" | "theme";
  color: string;
  created_at: string;
  updated_at: string;
};

export default function ContentTagsPage() {
  const [items, setItems] = useState<ContentTag[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const sentinelRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");

  const [toDelete, setToDelete] = useState<ContentTag | null>(null);
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<ContentTag | null>(null);
  const [formData, setFormData] = useState({ slug: "", label: "", description: "", category: "genre", color: "#6366f1" });
  const toast = useToast();

  const load = useCallback(async (cur: string | null = null, append = false) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("limit", "50");
      if (cur) params.set("cursor", cur);
      if (filterCategory !== "all") params.set("category", filterCategory);
      const res = await request(`/admin/content-tags?${params.toString()}`);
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
      setError(errMsg(e, "Erro ao carregar tags"));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [filterCategory]);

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

  const visible = items.filter((t) => {
    if (!query) return true;
    const q = query.toLowerCase();
    return t.slug.includes(q) || t.label.toLowerCase().includes(q) || (t.description ?? "").toLowerCase().includes(q);
  });

  const openCreate = () => {
    setFormData({ slug: "", label: "", description: "", category: "genre", color: "#6366f1" });
    setEditing(null);
    setCreating(true);
  };

  const openEdit = (tag: ContentTag) => {
    setFormData({ slug: tag.slug, label: tag.label, description: tag.description ?? "", category: tag.category, color: tag.color });
    setEditing(tag);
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
        await request(`/admin/content-tags/${editing.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            label: formData.label,
            description: formData.description || undefined,
            category: formData.category,
            color: formData.color,
          }),
        });
        toast.show("Tag atualizada.");
      } else {
        await request("/admin/content-tags", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(formData),
        });
        toast.show("Tag criada.");
      }
      closeModal();
      load();
    } catch (e) {
      toast.show(errMsg(e, "Erro ao salvar tag"), false);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await request(`/admin/content-tags/${toDelete.id}`, { method: "DELETE" });
      setItems((p) => (Array.isArray(p) ? p : []).filter((t) => t.id !== toDelete.id));
      toast.show("Tag excluída.");
      setToDelete(null);
    } catch (e) {
      toast.show(errMsg(e, "Erro ao excluir tag"), false);
    } finally {
      setBusy(false);
    }
  };

  const categoryOptions = [
    { value: "all", label: "Todas as categorias" },
    { value: "genre", label: "Gênero" },
    { value: "content_warning", label: "Aviso de conteúdo" },
    { value: "theme", label: "Tema" },
  ];

  if (loading) return <SkeletonTable rows={8} cols={6} />;

  const newBtn = (
    <button onClick={openCreate} className={newBtnCls} disabled={creating || editing !== null}>
      <Icon name="plus" /> Nova tag
    </button>
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        title="Tags de conteúdo"
        subtitle={`${items.length} tags cadastradas. Classifique séries por gênero, aviso de conteúdo ou tema.`}
        action={newBtn}
      />

      {error && (
        <div role="alert" className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="min-w-[260px] flex-1 sm:max-w-md">
          <SearchBox value={query} onChange={setQuery} placeholder="Buscar por slug, label ou descrição" />
        </div>
        <div className="w-48">
          <Select
            value={filterCategory}
            onChange={(v) => setFilterCategory(v ?? "all")}
            options={categoryOptions}
          />
        </div>
        <p className="ml-auto text-sm text-slate-500" aria-live="polite">
          {visible.length === items.length ? `${items.length} tags` : `${visible.length} de ${items.length}`}
        </p>
      </div>

      <Panel>
        {visible.length === 0 ? (
          <Empty
            icon="tag"
            title={items.length === 0 ? "Nenhuma tag cadastrada" : "Nada encontrado"}
            text={items.length === 0 ? "Crie a primeira tag para começar a classificar séries." : "Tente outro termo ou limpe os filtros."}
            action={items.length === 0 ? newBtn : undefined}
          />
        ) : (
          <div ref={containerRef} className="max-h-[65vh] overflow-auto">
            <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/5 bg-white/[0.02] sticky top-0 bg-[#111830] z-10">
                <tr>
                  <Th>Tag</Th>
                  <Th>Slug</Th>
                  <Th>Categoria</Th>
                  <Th>Cor</Th>
                  <Th>Criada em</Th>
                  <Th right>Ações</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {visible.map((t) => (
                  <tr key={t.id} className="group transition-colors hover:bg-white/[0.03]">
                    <td className="max-w-md px-5 py-3.5">
                      <span className="inline-flex items-center gap-2 px-2.5 py-1 text-xs font-semibold rounded-full border" style={{ backgroundColor: `${t.color}20`, borderColor: `${t.color}60`, color: t.color }}>
                        <Tag className="h-3 w-3" />
                        {t.label}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-400">{t.slug}</td>
                    <td className="px-5 py-3.5">
                      <Badge tone={CATEGORY_TONE[t.category] as Tone}>{CATEGORY_LABEL[t.category]}</Badge>
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded border" style={{ backgroundColor: t.color }} />
                        <span className="text-xs font-mono text-slate-400">{t.color}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-slate-500">{fmtDate(t.created_at)}</td>
                    <td className="px-5 py-3.5">
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={() => openEdit(t)}
                          aria-label={`Editar ${t.label}`}
                          className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
                        >
                          <Icon name="edit" />
                        </button>
                        <button
                          onClick={() => setToDelete(t)}
                          aria-label={`Excluir ${t.label}`}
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
          title={editing ? "Editar tag" : "Nova tag"}
          onClose={closeModal}
          footer={
            <>
              <Btn variant="ghost" onClick={closeModal} disabled={busy}>
                Cancelar
              </Btn>
              <Btn onClick={handleSubmit} disabled={busy} type="submit" form="tag-form">
                {busy ? "Salvando…" : editing ? "Atualizar" : "Criar"}
              </Btn>
            </>
          }
        >
          <form id="tag-form" onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-300">Slug</label>
                <input
                  type="text"
                  value={formData.slug}
                  onChange={(e) => setFormData({ ...formData, slug: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "") })}
                  placeholder="ex: isekai"
                  className="w-full rounded-lg border border-white/10 bg-[#0b1020] px-3 py-2.5 text-sm text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-indigo-400/60 focus:ring-2 focus:ring-indigo-400/20 [color-scheme:dark]"
                  required
                  disabled={!!editing}
                />
                <p className="text-xs text-slate-500">Apenas letras minúsculas, números, hífen e underscore.</p>
              </div>
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-300">Label</label>
                <input
                  type="text"
                  value={formData.label}
                  onChange={(e) => setFormData({ ...formData, label: e.target.value })}
                  placeholder="ex: Isekai"
                  className="w-full rounded-lg border border-white/10 bg-[#0b1020] px-3 py-2.5 text-sm text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-indigo-400/60 focus:ring-2 focus:ring-indigo-400/20 [color-scheme:dark]"
                  required
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium text-slate-300">Descrição</label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Descrição opcional da tag"
                rows={3}
                className="w-full rounded-lg border border-white/10 bg-[#0b1020] px-3 py-2.5 text-sm text-slate-100 outline-none transition-colors placeholder:text-slate-600 focus:border-indigo-400/60 focus:ring-2 focus:ring-indigo-400/20 [color-scheme:dark]"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-300">Categoria</label>
                <Select
                  value={formData.category}
                  onChange={(v) => setFormData({ ...formData, category: (v ?? "genre") as "genre" | "content_warning" | "theme" })}
                  options={[
                    { value: "genre", label: "Gênero" },
                    { value: "content_warning", label: "Aviso de conteúdo" },
                    { value: "theme", label: "Tema" },
                  ]}
                />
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
            </div>
          </form>
        </Modal>
      )}

      {toDelete && (
        <Modal
          title="Excluir tag"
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
              Tags em uso por séries não podem ser excluídas.
            </span>
          </p>
        </Modal>
      )}

      {toast.node}
    </div>
  );
}