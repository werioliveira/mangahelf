"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { API_URL, Btn, SkeletonForm, errMsg, inputCls, useToast, Icon } from "../../_components/ui";
import { CoverUploader } from "../../_components/CoverUploader";
import { coverUrl } from "@/lib/api";
import type { Series } from "../../_components/SeriesForm";
import type { TagSuggestion, FilterOption, Genre } from "@/lib/api-types";
import { Select } from "@/components/Select";

/**
 * Rota: /admin/series/new  (criar)  e  /admin/series/[id]  (editar)
 * ATENÇÃO: os campos abaixo foram inferidos da sua listagem. Se o seu
 * SeriesFormValues tiver outros campos (autores, gêneros, upload de capa…),
 * adicione-os em Form, fromSeries e toPayload.
 */

type ContentTag = {
  id: string;
  label: string;
  slug: string;
  category: string;
  color: string;
};

type Form = {
  title: string;
  slug: string;
  alt_titles: string;
  synopsis: string;
  type: string;
  status: string;
  access: string;
  publication_status: string;
  cover_url: string;
  cover_storage_key: string;
  tagLabels: TagSuggestion[]; // tags associadas à série (com categoria e cor)
  seriesGenres: Genre[]; // generos associados à série
};

const EMPTY: Form = {
  title: "", slug: "", alt_titles: "", synopsis: "",
  type: "manhwa", status: "ongoing", access: "public", publication_status: "draft",
  cover_url: "", cover_storage_key: "", tagLabels: [], seriesGenres: [],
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
    tagLabels: [],
    seriesGenres: ((s as any).genres ?? []) as Genre[],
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

function TagsInput({
  values,
  onChange,
  suggestionsPath = "/admin/tags-suggestions",
  placeholder = "Digite e pressione Enter",
  availableTags,
}: {
  values: TagSuggestion[];
  onChange: (tags: TagSuggestion[]) => void;
  suggestionsPath?: string;
  placeholder?: string;
  availableTags: TagSuggestion[];
}) {
  const [input, setInput] = useState("");
  const [suggestions, setSuggestions] = useState<TagSuggestion[]>([]);
  const [showSug, setShowSug] = useState(false);
  const [focused, setFocused] = useState(false);
  const [activeSug, setActiveSug] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = { current: undefined as any };
  const mountedRef = useRef(false);
  const userInteractedRef = useRef(false);

  const existingSlugs = useMemo(() => new Set(values.map((t) => t.slug)), [values]);

  useLayoutEffect(() => {
    mountedRef.current = true;
  }, []);

  // Debounce para buscar sugestões por texto
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const q = input.trim().toLowerCase();
      const base = availableTags.filter((t) => !existingSlugs.has(t.slug));
      const filtered = q
        ? base.filter((t) => t.label.toLowerCase().includes(q) || t.slug.includes(q))
        : base;
      setSuggestions(filtered.slice(0, 8));
      setShowSug(filtered.length > 0);
      setActiveSug(-1);
    }, 150);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [input, availableTags, existingSlugs]);

  // Mostrar sugestões ao focar (apenas após interação do usuário)
  useEffect(() => {
    if (userInteractedRef.current && focused && !input.trim() && mountedRef.current) {
      const base = availableTags.filter((t) => !existingSlugs.has(t.slug));
      setSuggestions(base.slice(0, 8));
      setShowSug(base.length > 0);
    }
  }, [focused, input, availableTags, existingSlugs, mountedRef, userInteractedRef]);

  // Fecha sugestões ao clicar fora ou perder foco
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowSug(false);
        setFocused(false);
      }
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [containerRef]);

  const addTag = (rawOrTag: string | TagSuggestion) => {
    if (typeof rawOrTag === "object") {
      const t = rawOrTag;
      if (existingSlugs.has(t.slug)) return;
      onChange([...values, t]);
      setInput("");
      setActiveSug(-1);
      setShowSug(false);
      return;
    }
    const base = rawOrTag.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "");
    if (!base) return;
    if (existingSlugs.has(base)) return;
    // Garante slug único (evita chave duplicada no React)
    let slug = base;
    let i = 1;
    while (existingSlugs.has(slug)) {
      slug = `${base}-${i}`;
      i++;
    }
    onChange([...values, { slug, label: rawOrTag.trim(), category: "genre", color: "#6366f1" }]);
    setInput("");
    setActiveSug(-1);
    setShowSug(false);
  };

  const removeTag = (slug: string) => {
    onChange(values.filter((t) => t.slug !== slug));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      if (activeSug >= 0 && suggestions[activeSug]) {
        addTag(suggestions[activeSug]);
      } else if (input.trim()) {
        addTag(input);
      }
      return;
    }
    if (e.key === "Backspace" && !input && values.length > 0) {
      e.preventDefault();
      removeTag(values[values.length - 1].slug);
      return;
    }
    if (showSug && suggestions.length > 0) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveSug((p) => (p + 1) % suggestions.length);
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveSug((p) => (p <= 0 ? suggestions.length - 1 : p - 1));
      }
      if (e.key === "Escape") {
        setShowSug(false);
      }
    }
  };

  const CATEGORY_BADGE: Record<string, { label: string; tone: string }> = {
    genre: { label: "Gênero", tone: "sky" },
    content_warning: { label: "Aviso", tone: "amber" },
    theme: { label: "Tema", tone: "violet" },
  };

  const catStyle = (tone: string, color: string) => {
    switch (tone) {
      case "sky": return { text: "text-sky-300", border: "border-sky-400/50", bg: "bg-sky-500/10" };
      case "amber": return { text: "text-amber-300", border: "border-amber-400/50", bg: "bg-amber-500/10" };
      case "violet": return { text: "text-violet-300", border: "border-violet-400/50", bg: "bg-violet-500/10" };
      default: return { text: "text-slate-300", border: "border-slate-500/50", bg: "bg-slate-600/20" };
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div
        onClick={() => inputRef.current?.focus()}
        className="flex min-h-[42px] flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 focus-within:border-indigo-400/50"
      >
        {values.map((t, i) => {
          const cat = CATEGORY_BADGE[t.category] ?? { label: (t.category || "—"), tone: "gray" };
          const style = catStyle(cat.tone, t.color);
          const key = `${t.slug}-${i}`;
          return (
            <span
              key={key}
              className="inline-flex items-center gap-1.5 rounded-md bg-indigo-500/20 px-2.5 py-1 text-xs font-medium text-indigo-200 border border-indigo-500/30"
            >
              <span
                className={`inline-flex items-center justify-center min-w-[16px] h-5 rounded-full px-1.5 text-[10px] font-bold border ${style.text} ${style.border} ${style.bg}`}
                style={{ borderColor: t.color }}
              >
                {cat.label.charAt(0)}
              </span>
              <span className="truncate max-w-[140px]">{t.label}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeTag(t.slug);
                }}
                aria-label={`Remover tag ${t.label}`}
                className="rounded hover:bg-indigo-500/30"
              >
                <Icon name="x" className="h-3 w-3" />
              </button>
            </span>
          );
        })}
        <input
          ref={inputRef}
          value={input}
          placeholder={values.length === 0 ? placeholder : ""}
          className="min-w-[120px] flex-1 bg-transparent px-1 py-0.5 text-sm text-slate-200 outline-none placeholder:text-slate-500"
          onChange={(e) => setInput(e.target.value)}
          onFocus={() => {
            userInteractedRef.current = true;
            setFocused(true);
          }}
          onBlur={() => {
            setFocused(false);
            setShowSug(false);
          }}
          onKeyDown={onKeyDown}
          aria-label="Adicionar tag"
        />
      </div>

      {showSug && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-white/10 bg-[#0e1426] py-1 shadow-xl"
        >
          {suggestions.map((s, i) => {
            const cat = CATEGORY_BADGE[s.category] ?? { label: s.category, tone: "gray" };
            const style = catStyle(cat.tone, s.color);
            return (
              <li
                key={s.slug}
                role="option"
                aria-selected={i === activeSug}
                onMouseEnter={() => setActiveSug(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  addTag(s);
                }}
                className={`cursor-pointer px-3 py-2 text-sm ${
                  i === activeSug ? "bg-indigo-500/15 text-indigo-300" : "text-slate-300 hover:bg-white/5"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="truncate">{s.label}</span>
                  {(() => {
                    const c = CATEGORY_BADGE[s.category] ?? { label: (s.category || "—"), tone: "gray" };
                    const st = catStyle(c.tone, s.color);
                    return (
                      <span
                        className={`inline-flex items-center justify-center min-w-[16px] h-5 rounded-full px-1.5 text-[10px] font-bold border ${st.text} ${st.border} ${st.bg}`}
                        style={{ borderColor: s.color }}
                      >
                        {c.label.charAt(0)}
                      </span>
                    );
                  })()}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function GenresInput({
  values,
  onChange,
  availableGenres,
}: {
  values: Genre[];
  onChange: (genres: Genre[]) => void;
  availableGenres: Genre[];
}) {
  const [input, setInput] = useState("");
  const [open, setOpen] = useState(false); // fechado por padrão
  const [activeSug, setActiveSug] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const existingSlugs = useMemo(() => new Set(values.map((g) => g.slug)), [values]);

  // Sugestões derivadas (sem estado/efeito): filtra localmente
  const suggestions = useMemo(() => {
    const q = input.trim().toLowerCase();
    const base = availableGenres.filter((g) => !existingSlugs.has(g.slug));
    return q
      ? base.filter((g) => g.label.toLowerCase().includes(q) || g.slug.includes(q))
      : base;
  }, [input, availableGenres, existingSlugs]);

  // Fecha ao clicar fora
  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, []);

  const openDropdown = () => {
    setOpen(true);
    setActiveSug(-1);
  };

  const addGenre = (genre: Genre) => {
    if (existingSlugs.has(genre.slug)) return;
    onChange([...values, genre]);
    setInput("");
    setActiveSug(-1);
    setOpen(false); // fecha ao selecionar
  };

  const removeGenre = (slug: string) => {
    onChange(values.filter((g) => g.slug !== slug));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      if (open && activeSug >= 0 && suggestions[activeSug]) {
        addGenre(suggestions[activeSug]);
      }
      return;
    }
    if (e.key === "Backspace" && !input && values.length > 0) {
      e.preventDefault();
      removeGenre(values[values.length - 1].slug);
      return;
    }
    if (e.key === "Escape") {
      setOpen(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) return openDropdown();
      if (suggestions.length > 0) setActiveSug((p) => (p + 1) % suggestions.length);
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return openDropdown();
      if (suggestions.length > 0)
        setActiveSug((p) => (p <= 0 ? suggestions.length - 1 : p - 1));
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <div
        onClick={() => {
          inputRef.current?.focus();
          openDropdown();
        }}
        className="flex min-h-[42px] flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 focus-within:border-indigo-400/50"
      >
        {values.map((g, i) => (
          <span
            key={`${g.slug}-${i}`}
            className="inline-flex items-center gap-1.5 rounded-md border border-indigo-500/30 bg-indigo-500/20 px-2.5 py-1 text-xs font-medium text-indigo-200"
          >
            <span
              className="inline-flex h-5 min-w-[16px] items-center justify-center rounded-full border border-sky-400/50 bg-sky-500/10 px-1.5 text-[10px] font-bold text-sky-300"
              style={{ borderColor: g.color }}
            >
              {g.label.charAt(0)}
            </span>
            <span className="max-w-[140px] truncate">{g.label}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                removeGenre(g.slug);
              }}
              aria-label={`Remover gênero ${g.label}`}
              className="rounded hover:bg-indigo-500/30"
            >
              <Icon name="x" className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          value={input}
          placeholder={values.length === 0 ? "Clique ou digite para buscar gêneros…" : ""}
          className="min-w-[120px] flex-1 bg-transparent px-1 py-0.5 text-sm text-slate-200 outline-none placeholder:text-slate-500"
          onChange={(e) => {
            setInput(e.target.value);
            openDropdown();
          }}
          onFocus={openDropdown}
          onClick={openDropdown}
          onKeyDown={onKeyDown}
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-label="Adicionar gênero"
        />
      </div>

      {open && suggestions.length > 0 && (
        <ul
          role="listbox"
          className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-white/10 bg-[#0e1426] py-1 shadow-xl"
        >
          {suggestions.map((g, i) => (
            <li
              key={g.slug}
              role="option"
              aria-selected={i === activeSug}
              onMouseEnter={() => setActiveSug(i)}
              onMouseDown={(e) => {
                e.preventDefault(); // evita perder o foco do input
                addGenre(g);
              }}
              className={`cursor-pointer px-3 py-2 text-sm ${
                i === activeSug ? "bg-indigo-500/15 text-indigo-300" : "text-slate-300 hover:bg-white/5"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="truncate">{g.label}</span>
                <span
                  className="inline-flex h-5 min-w-[16px] items-center justify-center rounded-full border border-sky-400/50 bg-sky-500/10 px-1.5 text-[10px] font-bold text-sky-300"
                  style={{ borderColor: g.color }}
                >
                  {g.label.charAt(0)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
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
  const [allTags, setAllTags] = useState<ContentTag[]>([]);
  const [seriesGenres, setSeriesGenres] = useState<Genre[]>([]);
  const [availableGenres, setAvailableGenres] = useState<Genre[]>([]);
  const initial = useRef<string>(JSON.stringify(EMPTY));
  const [coverBroken, setCoverBroken] = useState(false);

  // Carrega a série ao editar (usa a listagem; troque por GET /admin/series/:id se existir)
  useEffect(() => {
    if (isNew) return;
    (async () => {
      try {
        const [seriesRes, tagsRes, genresRes] = await Promise.all([
          fetch(`${API_URL}/admin/series`, { credentials: "include" }),
          fetch(`${API_URL}/admin/content-tags?limit=200`, { credentials: "include" }),
          fetch(`${API_URL}/admin/genres`, { credentials: "include" }),
        ]);
        if (!seriesRes.ok) throw new Error(`Erro ${seriesRes.status}`);
        if (!tagsRes.ok) throw new Error(`Erro ${tagsRes.status}`);
        const seriesData = await seriesRes.json();
        const tagsData = await tagsRes.json();
        const genresData = await genresRes.json();
        const list = (seriesData.items ?? []) as Series[];
        const found = list.find((s) => s.id === id);
        if (!found) throw new Error("Série não encontrada.");
        const f = fromSeries(found);
        setForm(f);
        setAllTags(tagsData.items ?? []);
        setAvailableGenres((genresData.items ?? []) as Genre[]);

        // Busca tags associadas à série
        const seriesTagsRes = await fetch(`${API_URL}/admin/series/${id}/tags`, { credentials: "include" });
        if (seriesTagsRes.ok) {
          const seriesTagsData = await seriesTagsRes.json();
          // O endpoint retorna SeriesTag { series_id, tag_id, tag: {...} }; extrair o .tag
          const rawItems = (seriesTagsData.items ?? []) as Array<{ tag?: TagSuggestion } | TagSuggestion>;
          const seriesTags: TagSuggestion[] = rawItems
            .map((it) => ("tag" in it && it.tag ? it.tag : (it as TagSuggestion)))
            .filter((t): t is TagSuggestion => !!t && typeof t.label === "string");
          setForm((prev) => ({ ...prev, tagLabels: seriesTags }));
        }

        // Busca generos associados à série
        const seriesGenresRes = await fetch(`${API_URL}/admin/series/${id}/genres`, { credentials: "include" });
        if (seriesGenresRes.ok) {
          const seriesGenresData = await seriesGenresRes.json();
          const genres = (seriesGenresData.items ?? []) as Genre[];
          setForm((prev) => ({ ...prev, seriesGenres: genres }));
          setSeriesGenres(genres);
        }

        initial.current = JSON.stringify(f);
      } catch (e) {
        setLoadError(errMsg(e, "Erro ao carregar série"));
      } finally {
        setLoading(false);
      }
    })();
  }, [id, isNew]);

  // Carrega tags disponíveis ao criar nova série
  useEffect(() => {
    if (!isNew) return;
    (async () => {
      try {
        const res = await fetch(`${API_URL}/admin/content-tags?limit=200`, { credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          setAllTags(data.items ?? []);
        }
      } catch {}
    })();
  }, [isNew]);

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

  // Sincroniza tags da série (adiciona novas, remove removidas)
  const syncTags = async (seriesId: string) => {
    const [seriesTagsRes, allTagsRes] = await Promise.all([
      fetch(`${API_URL}/admin/series/${seriesId}/tags`, { credentials: "include" }),
      fetch(`${API_URL}/admin/content-tags?limit=200`, { credentials: "include" }),
    ]);
    if (!seriesTagsRes.ok || !allTagsRes.ok) return;

    const seriesTagsData = await seriesTagsRes.json();
    const allTagsData = await allTagsRes.json();

    const rawExisting = (seriesTagsData.items ?? []) as Array<{ tag?: ContentTag } | ContentTag>;
    const existingTags: ContentTag[] = rawExisting
      .map((it) => ("tag" in it && it.tag ? it.tag : (it as ContentTag)))
      .filter((t): t is ContentTag => !!t && typeof t.slug === "string");
    const freshAllTags = (allTagsData.items ?? []) as ContentTag[];

    // Slugs selecionados no formulário
    const selectedSlugs = new Set(form.tagLabels.map((t) => t.slug));
    const existingSlugs = new Set(existingTags.map((t) => t.slug));
    const slugToId = new Map(freshAllTags.map((t) => [t.slug, t.id]));

    // Adicionar novas tags
    for (const slug of selectedSlugs) {
      if (!existingSlugs.has(slug)) {
        const tagId = slugToId.get(slug);
        if (tagId) {
          await fetch(`${API_URL}/admin/series/${seriesId}/tags/${tagId}`, {
            method: "POST",
            credentials: "include",
          });
        }
      }
    }
    // Remover tags que não estão mais selecionadas
    for (const tag of existingTags) {
      if (!selectedSlugs.has(tag.slug)) {
        await fetch(`${API_URL}/admin/series/${seriesId}/tags/${tag.id}`, {
          method: "DELETE",
          credentials: "include",
        });
      }
    }
  };

  // Sincroniza generos da série (adiciona novos, remove removidos)
  const syncGenres = async (seriesId: string) => {
    const selectedSlugs = new Set(form.seriesGenres.map((g) => g.slug));
    const existingSlugs = new Set(seriesGenres.map((g) => g.slug));
    const slugToGenre = new Map(availableGenres.map((g) => [g.slug, g]));

    // Adicionar novos generos
    for (const slug of selectedSlugs) {
      if (!existingSlugs.has(slug)) {
        const genre = slugToGenre.get(slug);
        if (genre) {
          await fetch(`${API_URL}/admin/series/${seriesId}/genres/${genre.id}`, {
            method: "POST",
            credentials: "include",
          });
        }
      }
    }
    // Remover generos que não estão mais selecionados
    for (const genre of seriesGenres) {
      if (!selectedSlugs.has(genre.slug)) {
        await fetch(`${API_URL}/admin/series/${seriesId}/genres/${genre.id}`, {
          method: "DELETE",
          credentials: "include",
        });
      }
    }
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
      const savedSeries = await res.json();
      const seriesId = savedSeries.id ?? id;
      if (seriesId) {
        await syncTags(seriesId);
        await syncGenres(seriesId);
      }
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

      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        {/* Coluna lateral: Capa */}
        <div className="space-y-6">
          <Card title="Capa">
            <div className="relative mx-auto aspect-[3/4] w-full max-w-[180px] overflow-hidden rounded-lg bg-gradient-to-br from-indigo-500/25 to-sky-400/15 ring-1 ring-white/10">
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

          <Card title="Tags">
            <Field label="Tags de conteúdo" hint="Avisos de conteúdo e temas. Gênero fica no campo separado acima.">
                <TagsInput
                  values={form.tagLabels}
                  onChange={(tags) => set("tagLabels", tags)}
                  availableTags={allTags as TagSuggestion[]}
                  placeholder="Adicionar tag (aviso/tema)…"
                />
              {form.tagLabels.length > 0 && (
                <p className="mt-2 text-xs text-slate-500">
                  {form.tagLabels.length} tag{form.tagLabels.length !== 1 ? "s" : ""} associada{form.tagLabels.length !== 1 ? "s" : ""}.
                </p>
              )}
            </Field>
          </Card>
        </div>

        {/* Coluna principal */}
        <div className="space-y-6">
          <Card title="Informações">
            <div className="grid gap-5 sm:grid-cols-2">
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
                hint={slugTouched || !isNew ? "Endereço da série no site." : "Gerado a partir do título."}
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
            </div>

            <Field label="Títulos alternativos" hint="Um por linha. Ajuda na busca do site.">
              <textarea
                value={form.alt_titles}
                onChange={(e) => set("alt_titles", e.target.value)}
                rows={2}
                className={inputCls}
              />
            </Field>

            <Field label="Sinopse">
              <textarea
                value={form.synopsis}
                onChange={(e) => set("synopsis", e.target.value)}
                rows={5}
                className={inputCls}
              />
            </Field>
          </Card>

          <Card title="Classificação">
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Tipo">
                <div className="w-full">
                  <Select value={form.type} onChange={(v) => set("type", v ?? "manhwa")} options={TYPES} />
                </div>
              </Field>

              <Field label="Status">
                <div className="w-full">
                  <Select value={form.status} onChange={(v) => set("status", v ?? "ongoing")} options={STATUSES} />
                </div>
              </Field>

              <Field label="Gêneros" hint="Selecione múltiplos gêneros. Eles aparecem como badges na página da série.">
                <GenresInput
                  values={form.seriesGenres}
                  onChange={(genres) => set("seriesGenres", genres)}
                  availableGenres={availableGenres}
                />
              </Field>
            </div>

            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-slate-200">Acesso</legend>
              <div className="grid gap-2 sm:grid-cols-2">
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