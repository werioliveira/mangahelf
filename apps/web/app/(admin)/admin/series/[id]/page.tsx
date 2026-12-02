"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { API_URL, Btn, SkeletonForm, errMsg, inputCls, useToast } from "../../_components/ui";
import { CoverUploader } from "../../_components/CoverUploader";
import { coverUrl } from "@/lib/api";
import type { Series } from "../../_components/SeriesForm";

/**
 * Rota: /admin/series/new  (criar)  e  /admin/series/[id]  (editar)
 * ATENÇÃO: os campos abaixo foram inferidos da sua listagem. Se o seu
 * SeriesFormValues tiver outros campos (autores, gêneros, upload de capa…),
 * adicione-os em Form, fromSeries e toPayload.
 */

type Form = {
  title: string;
  slug: string;
  alt_titles: string; // um por linha
  synopsis: string;
  type: string;
  status: string;
  access: string;
  publication_status: string;
  cover_url: string;
  cover_storage_key: string;
};

const EMPTY: Form = {
  title: "", slug: "", alt_titles: "", synopsis: "",
  type: "manhwa", status: "ongoing", access: "public", publication_status: "draft", cover_url: "", cover_storage_key: "",
};

const TYPES = [
  { value: "manga", label: "Manga" },
  { value: "manhwa", label: "Manhwa" },
  { value: "manhua", label: "Manhua" },
];

const STATUSES = [
  { value: "ongoing", label: "Em curso" },
  { value: "hiatus", label: "Hiato" },
  { value: "completed", label: "Completo" },
  { value: "cancelled", label: "Cancelado" },
];

const ACCESS = [
  { value: "public", label: "Público", hint: "Qualquer leitor pode ler" },
  { value: "vip_only", label: "VIP", hint: "Somente assinantes" },
];

const slugify = (v: string) =>
  v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

function fromSeries(s: Series & { synopsis?: string }): Form {
  return {
    title: s.title ?? "",
    slug: s.slug ?? "",
    alt_titles: (s.alt_titles ?? []).join("\n"),
    synopsis: s.synopsis ?? "",
    type: s.type ?? "manhwa",
    status: s.status ?? "ongoing",
    access: s.access ?? "public",
    publication_status: (s as any).publication_status ?? "draft",
    cover_url: s.cover_url ?? "",
    cover_storage_key: (s as any).cover_storage_key ?? "",
  };
}

function toPayload(f: Form) {
  return {
    title: f.title.trim(),
    slug: f.slug.trim(),
    alt_titles: f.alt_titles.split("\n").map((t) => t.trim()).filter(Boolean),
    synopsis: f.synopsis.trim(),
    type: f.type,
    status: f.status,
    access: f.access,
    publication_status: f.publication_status,
    cover_url: f.cover_url.trim(),
    cover_storage_key: f.cover_storage_key.trim(),
  };
}

function Field({
  label, hint, error, children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-slate-200">{label}</label>
      {children}
      {error ? (
        <p role="alert" className="mt-1.5 text-xs text-red-300">{error}</p>
      ) : (
        hint && <p className="mt-1.5 text-xs text-slate-500">{hint}</p>
      )}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-white/5 bg-white/[0.02]">
      <h2 className="border-b border-white/5 px-5 py-3.5 text-sm font-semibold text-slate-100">{title}</h2>
      <div className="space-y-5 p-5">{children}</div>
    </section>
  );
}

export default function SeriesEditorPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === "new";
  const router = useRouter();
  const toast = useToast();

  const [loading, setLoading] = useState(!isNew);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [slugTouched, setSlugTouched] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const initial = useRef<string>(JSON.stringify(EMPTY));
  const [coverBroken, setCoverBroken] = useState(false);

  // Carrega a série ao editar (usa a listagem; troque por GET /admin/series/:id se existir)
  useEffect(() => {
    if (isNew) return;
    (async () => {
      try {
        const res = await fetch(`${API_URL}/admin/series`, { credentials: "include" });
        if (!res.ok) throw new Error(`Erro ${res.status}`);
        const list = ((await res.json()) ?? []) as Series[];
        const found = list.find((s) => s.id === id);
        if (!found) throw new Error("Série não encontrada.");
        const f = fromSeries(found);
        setForm(f);
        initial.current = JSON.stringify(f);
      } catch (e) {
        setLoadError(errMsg(e, "Erro ao carregar série"));
      } finally {
        setLoading(false);
      }
    })();
  }, [id, isNew]);

  const dirty = useMemo(() => JSON.stringify(form) !== initial.current, [form]);

  // Avisa antes de sair com alterações não salvas
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => {
    setForm((p) => ({ ...p, [k]: v }));
    setErrors((p) => ({ ...p, [k]: undefined }));
    if (k === "cover_url") setCoverBroken(false);
  };

  const onTitle = (v: string) => {
    setForm((p) => ({ ...p, title: v, slug: slugTouched ? p.slug : slugify(v) }));
    setErrors((p) => ({ ...p, title: undefined, slug: undefined }));
  };

  const validate = () => {
    const e: Partial<Record<keyof Form, string>> = {};
    if (!form.title.trim()) e.title = "Informe o título.";
    if (!form.slug.trim()) e.slug = "Informe o slug.";
    else if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(form.slug)) e.slug = "Use apenas letras minúsculas, números e hífen.";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const save = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const res = await fetch(`${API_URL}/admin/series${isNew ? "" : `/${id}`}`, {
        method: isNew ? "POST" : "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toPayload(form)),
      });
      if (!res.ok) throw new Error((await res.text()) || `Erro ${res.status}`);
      initial.current = JSON.stringify(form); // evita o aviso de "não salvo"
      try {
        sessionStorage.setItem("series-toast", isNew ? "Série criada." : "Série atualizada.");
      } catch {}
      router.push("/admin/series");
    } catch (e) {
      const msg = errMsg(e, "Erro ao salvar série");
      if (/slug/i.test(msg)) setErrors((p) => ({ ...p, slug: "Já existe uma série com esse slug." }));
      toast.show(msg, false);
      setSaving(false);
    }
  };

  if (loading) return <SkeletonForm />;

  if (loadError)
    return (
      <div className="mx-auto max-w-xl space-y-4 py-16 text-center">
        <p className="text-slate-300">{loadError}</p>
        <Link href="/admin/series" className="text-sm text-indigo-300 hover:text-indigo-200">
          Voltar para séries
        </Link>
      </div>
    );

  const errCls = (k: keyof Form) => (errors[k] ? "!border-red-400/50" : "");
  const showCover = (form.cover_url || coverUrl(form.cover_storage_key)) && !coverBroken;

  return (
    <div className="mx-auto max-w-5xl">
      {/* Cabeçalho com breadcrumb */}
      <nav aria-label="Navegação" className="mb-2 flex items-center gap-2 text-sm text-slate-500">
        <Link href="/admin/series" className="transition-colors hover:text-slate-200">Séries</Link>
        <span aria-hidden="true">/</span>
        <span className="truncate text-slate-300">{isNew ? "Nova série" : form.title || "Editar"}</span>
      </nav>
      <h1 className="mb-6 text-2xl font-semibold text-white">{isNew ? "Nova série" : "Editar série"}</h1>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        {/* Coluna principal */}
        <div className="space-y-6">
          <Card title="Informações">
            <Field label="Título" error={errors.title}>
              <input
                value={form.title}
                onChange={(e) => onTitle(e.target.value)}
                className={`${inputCls} ${errCls("title")}`}
                placeholder="Ex.: Solo Leveling"
                autoFocus={isNew}
              />
            </Field>

            <Field
              label="Slug"
              error={errors.slug}
              hint={slugTouched || !isNew ? "Endereço da série no site." : "Gerado a partir do título. Você pode editar."}
            >
              <div className="flex items-center rounded-lg border border-white/10 bg-white/[0.03] focus-within:border-indigo-400/60 focus-within:ring-2 focus-within:ring-indigo-400/20">
                <span className="select-none pl-3 font-mono text-sm text-slate-500">/manga/</span>
                <input
                  value={form.slug}
                  onChange={(e) => {
                    setSlugTouched(true);
                    set("slug", slugify(e.target.value));
                  }}
                  className={`w-full bg-transparent px-1 py-2.5 font-mono text-sm text-slate-100 outline-none ${errCls("slug")}`}
                />
              </div>
            </Field>

            <Field label="Títulos alternativos" hint="Um por linha. Ajuda na busca do site.">
              <textarea
                value={form.alt_titles}
                onChange={(e) => set("alt_titles", e.target.value)}
                rows={3}
                className={inputCls}
              />
            </Field>

            <Field label="Sinopse">
              <textarea
                value={form.synopsis}
                onChange={(e) => set("synopsis", e.target.value)}
                rows={6}
                className={inputCls}
              />
            </Field>
          </Card>
        </div>

        {/* Coluna lateral */}
        <div className="space-y-6">
          <Card title="Capa">
            <div className="relative mx-auto aspect-[3/4] w-full max-w-[220px] overflow-hidden rounded-lg bg-gradient-to-br from-indigo-500/25 to-sky-400/15 ring-1 ring-white/10">
              {showCover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={form.cover_url || coverUrl(form.cover_storage_key) || ""}
                  alt="Pré-visualização da capa"
                  className="h-full w-full object-cover"
                  onError={() => setCoverBroken(true)}
                />
              ) : (
                <div className="grid h-full place-items-center px-4 text-center text-xs text-slate-400">
                  {coverBroken ? "Não foi possível carregar a imagem" : "Sem capa"}
                </div>
              )}
            </div>
            <Field label="Upload de capa">
              <CoverUploader
                 coverUrl={form.cover_url || coverUrl(form.cover_storage_key) || null}
                onUploaded={(url, key) => {
                  set("cover_url", url);
                  set("cover_storage_key", key);
                }}
                onRemoved={() => {
                  set("cover_url", "");
                  set("cover_storage_key", "");
                }}
              />
            </Field>
            <Field label="URL da capa">
              <input
                value={form.cover_url}
                onChange={(e) => set("cover_url", e.target.value)}
                className={inputCls}
                placeholder="https://…"
              />
            </Field>
          </Card>

          <Card title="Classificação">
            <Field label="Tipo">
              <select value={form.type} onChange={(e) => set("type", e.target.value)} className={inputCls}>
                {TYPES.map((o) => (
                  <option key={o.value} value={o.value} className="bg-slate-900">{o.label}</option>
                ))}
              </select>
            </Field>

            <Field label="Status">
              <select value={form.status} onChange={(e) => set("status", e.target.value)} className={inputCls}>
                {STATUSES.map((o) => (
                  <option key={o.value} value={o.value} className="bg-slate-900">{o.label}</option>
                ))}
              </select>
            </Field>

            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-slate-200">Acesso</legend>
              <div className="grid gap-2">
                {ACCESS.map((o) => {
                  const on = form.access === o.value;
                  return (
                    <label
                      key={o.value}
                      className={[
                        "flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors",
                        "focus-within:ring-2 focus-within:ring-indigo-400/40",
                        on
                          ? "border-indigo-400/50 bg-indigo-500/10"
                          : "border-white/10 hover:border-white/20 hover:bg-white/[0.03]",
                      ].join(" ")}
                    >
                      <input
                        type="radio"
                        name="access"
                        value={o.value}
                        checked={on}
                        onChange={() => set("access", o.value)}
                        className="mt-1 accent-indigo-400"
                      />
                      <span>
                        <span className="block text-sm font-medium text-slate-100">{o.label}</span>
                        <span className="block text-xs text-slate-500">{o.hint}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <Field label="Publicação">
              <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 focus-within:border-indigo-400/60 focus-within:ring-2 focus-within:ring-indigo-400/20">
                <button
                  type="button"
                  role="radio"
                  aria-pressed={form.publication_status === "draft"}
                  onClick={() => set("publication_status", "draft")}
                  className={`flex-1 rounded-md py-2 text-sm font-medium transition-colors ${
                    form.publication_status === "draft"
                      ? "bg-indigo-500/20 text-indigo-200"
                      : "text-slate-500 hover:text-slate-300"
                  }`}
                >
                  Rascunho
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-pressed={form.publication_status === "published"}
                  onClick={() => set("publication_status", "published")}
                  className={`flex-1 rounded-md py-2 text-sm font-medium transition-colors ${
                    form.publication_status === "published"
                      ? "bg-indigo-500/20 text-indigo-200"
                      : "text-slate-500 hover:text-slate-300"
                  }`}
                >
                  Publicado
                </button>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                Rascunhos não aparecem para leitores; publicados estão disponíveis conforme o acesso da série.
              </p>
            </Field>
          </Card>
        </div>
      </div>

      {/* Barra de ações fixa */}
      <div className="sticky bottom-4 z-10 mt-8 flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-950/85 px-4 py-3 shadow-lg backdrop-blur">
        <p className="text-sm text-slate-500" aria-live="polite">
          {dirty ? "Alterações não salvas" : isNew ? "Preencha os dados da série" : "Tudo salvo"}
        </p>
        <div className="flex gap-2">
          <Btn variant="ghost" onClick={() => router.push("/admin/series")} disabled={saving}>
            Cancelar
          </Btn>
          <Btn onClick={save} disabled={saving || (!isNew && !dirty)}>
            {saving ? "Salvando…" : isNew ? "Criar série" : "Salvar alterações"}
          </Btn>
        </div>
      </div>

      {toast.node}
    </div>
  );
}