"use client";

import { useCallback, useMemo } from "react";
import { Filter, X, SlidersHorizontal, Tag, EyeOff } from "lucide-react";
import { Select } from "./Select";
import type { FilterOption } from "@/lib/api-types";
import { useIncludeAdult } from "@/lib/api";

// ─── Valores estáticos (fallback quando o banco não estiver disponível) ───

const STATIC_GENRES: FilterOption[] = [
  { value: "Ação", label: "Ação" },
  { value: "Aventura", label: "Aventura" },
  { value: "Comédia", label: "Comédia" },
  { value: "Drama", label: "Drama" },
  { value: "Fantasia", label: "Fantasia" },
  { value: "Ficção Científica", label: "Ficção Científica" },
  { value: "Romance", label: "Romance" },
  { value: "Terror", label: "Terror" },
  { value: "Mistério", label: "Mistério" },
  { value: "Slice of Life", label: "Slice of Life" },
  { value: "Esportes", label: "Esportes" },
  { value: "Artes Marciais", label: "Artes Marciais" },
  { value: "Cultivo", label: "Cultivo" },
  { value: "Isekai", label: "Isekai" },
  { value: "Sobrenatural", label: "Sobrenatural" },
  { value: "Histórico", label: "Histórico" },
  { value: "Escolar", label: "Escolar" },
  { value: "Psicológico", label: "Psicológico" },
  { value: "Seinen", label: "Seinen" },
  { value: "Shounen", label: "Shounen" },
  { value: "Shoujo", label: "Shoujo" },
  { value: "Josei", label: "Josei" },
  { value: "Ecchi", label: "Ecchi" },
  { value: "Harem", label: "Harem" },
  { value: "Mecha", label: "Mecha" },
  { value: "Militar", label: "Militar" },
  { value: "Música", label: "Música" },
  { value: "Vida Cotidiana", label: "Vida Cotidiana" },
];

const STATIC_TYPES: FilterOption[] = [
  { value: "Manga", label: "Manga" },
  { value: "Manhwa", label: "Manhwa" },
  { value: "Manhua", label: "Manhua" },
];

const STATUSES: FilterOption[] = [
  { value: "ongoing", label: "Em curso" },
  { value: "completed", label: "Concluído" },
  { value: "hiatus", label: "Hiato" },
  { value: "cancelled", label: "Cancelado" },
];

const ACCESSES: FilterOption[] = [
  { value: "public", label: "Público" },
  { value: "vip_only", label: "VIP" },
  { value: "early_access", label: "Acesso Antecipado" },
];

const SORT_OPTIONS: FilterOption[] = [
  { value: "relevance", label: "Relevância" },
  { value: "views", label: "Mais visualizados" },
  { value: "rating", label: "Melhor avaliado" },
  { value: "updated", label: "Atualizado recentemente" },
];

type FilterKey = "genre" | "type" | "status" | "access" | "sort" | "tag" | "adult";

interface SearchFiltersProps {
  genre: string;
  setGenre: (v: string | null) => void;
  type: string;
  setType: (v: string | null) => void;
  status: string;
  setStatus: (v: string | null) => void;
  access: string;
  setAccess: (v: string | null) => void;
  sort: string;
  setSort: (v: string | null) => void;
  tag: string;
  setTag: (v: string | null) => void;
  includeAdult: boolean;
  setIncludeAdult: (v: boolean) => void;
  showFilters: boolean;
  setShowFilters: (v: boolean) => void;
  hasActiveFilters: boolean;
  // Dados dinâmicos vindos do banco (opcional; fallback para estáticos se omitido)
  genres?: FilterOption[];
  types?: FilterOption[];
  statuses?: FilterOption[];
  accesses?: FilterOption[];
}

// Resolve as opções: usa dinâmico se fornecido, senão cai no estático
function resolveOptions(dynamic: FilterOption[] | undefined, fallback: FilterOption[]): FilterOption[] {
  if (dynamic && dynamic.length > 0) {
    return dynamic;
  }
  return fallback;
}

function labelFor(options: FilterOption[], value: string): string {
  const found = options.find((o) => o.value === value);
  return found ? found.label : value;
}

function useActiveFilters({
  genre,
  type,
  status,
  access,
  sort,
  tag,
  includeAdult,
  genres,
  types,
  statuses,
  accesses,
}: Pick<SearchFiltersProps, "genre" | "type" | "status" | "access" | "sort" | "tag" | "includeAdult"> & {
  genres?: FilterOption[];
  types?: FilterOption[];
  statuses?: FilterOption[];
  accesses?: FilterOption[];
}) {
  const resolvedGenres = resolveOptions(genres, STATIC_GENRES);
  const resolvedTypes = resolveOptions(types, STATIC_TYPES);
  const resolvedStatuses = resolveOptions(statuses, STATUSES);
  const resolvedAccesses = resolveOptions(accesses, ACCESSES);

  return useMemo(
    () =>
      [
        genre && { key: "genre" as FilterKey, label: `Gênero: ${labelFor(resolvedGenres, genre)}` },
        type && { key: "type" as FilterKey, label: `Tipo: ${labelFor(resolvedTypes, type)}` },
        status && { key: "status" as FilterKey, label: `Status: ${labelFor(resolvedStatuses, status)}` },
        access && { key: "access" as FilterKey, label: `Acesso: ${labelFor(resolvedAccesses, access)}` },
        sort !== "relevance" && {
          key: "sort" as FilterKey,
          label: `Ordem: ${labelFor(SORT_OPTIONS, sort)}`,
        },
        tag && { key: "tag" as FilterKey, label: `Tag: ${tag}` },
        includeAdult && { key: "adult" as FilterKey, label: "Conteúdo +18" },
      ].filter(Boolean) as { key: FilterKey; label: string }[],
    [genre, type, status, access, sort, tag, includeAdult, resolvedGenres, resolvedTypes, resolvedStatuses, resolvedAccesses]
  );
}

/**
 * Botão "Filtros" — vai no cabeçalho, ao lado do título.
 */
export function SearchFiltersButton(props: SearchFiltersProps) {
  const { showFilters, setShowFilters, hasActiveFilters } = props;
  const activeFilters = useActiveFilters(props);

  return (
    <button
      type="button"
      onClick={() => setShowFilters(!showFilters)}
      aria-expanded={showFilters}
      className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium border ${
        showFilters
          ? "bg-primary text-primary-foreground border-primary"
          : "bg-transparent text-muted-foreground border-border hover:bg-secondary/50"
      }`}
    >
      <SlidersHorizontal className="w-4 h-4" />
      Filtros
      {hasActiveFilters && (
        <span className="w-5 h-5 rounded-full bg-primary/20 text-primary text-xs flex items-center justify-center">
          {activeFilters.length}
        </span>
      )}
    </button>
  );
}

/**
 * Painel de filtros — vai FORA da linha do cabeçalho, em largura total.
 */
export function SearchFiltersPanel(props: SearchFiltersProps) {
  const {
    genre,
    setGenre,
    type,
    setType,
    status,
    setStatus,
    access,
    setAccess,
    sort,
    setSort,
    tag,
    setTag,
    includeAdult,
    setIncludeAdult,
    showFilters,
    genres,
    types,
    statuses,
    accesses,
  } = props;

  const activeFilters = useActiveFilters(props);

  const resolvedGenres = resolveOptions(genres, STATIC_GENRES);
  const resolvedTypes = resolveOptions(types, STATIC_TYPES);
  const resolvedStatuses = resolveOptions(statuses, STATUSES);
  const resolvedAccesses = resolveOptions(accesses, ACCESSES);

  const clearFilters = useCallback(() => {
    setGenre(null);
    setType(null);
    setStatus(null);
    setAccess(null);
    setSort("relevance");
    setTag(null);
    setIncludeAdult(false);
  }, [setGenre, setType, setStatus, setAccess, setSort, setTag, setIncludeAdult]);

  const clearFilter = useCallback(
    (filter: FilterKey) => {
      switch (filter) {
        case "genre":
          setGenre(null);
          break;
        case "type":
          setType(null);
          break;
        case "status":
          setStatus(null);
          break;
        case "access":
          setAccess(null);
          break;
        case "sort":
          setSort("relevance");
          break;
        case "tag":
          setTag(null);
          break;
        case "adult":
          setIncludeAdult(false);
          break;
      }
    },
    [setGenre, setType, setStatus, setAccess, setSort, setTag, setIncludeAdult]
  );

  if (!showFilters) return null;

  return (
    <div className="w-full space-y-4 p-4 bg-card border border-border rounded-xl animate-in slide-in-from-top-2 duration-200">
      <div className="flex flex-wrap items-center gap-3">
        <Filter className="w-4 h-4 text-muted-foreground shrink-0" />
        <span className="text-sm font-medium text-foreground">Filtros ativos:</span>
        {activeFilters.length === 0 ? (
          <span className="text-sm text-muted-foreground">Nenhum filtro aplicado</span>
        ) : (
          <>
            {activeFilters.map((f) => (
              <span
                key={f.key}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary text-xs text-foreground border border-border"
              >
                {f.label}
                <button
                  type="button"
                  onClick={() => clearFilter(f.key)}
                  className="ml-1 p-0.5 hover:bg-destructive/10 hover:text-destructive rounded-full transition-colors"
                  aria-label={`Remover filtro ${f.label}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={clearFilters}
              className="text-xs text-muted-foreground hover:text-foreground underline"
            >
              Limpar todos
            </button>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-border">
        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1">Gênero</label>
          <Select
            value={genre}
            onChange={setGenre}
            placeholder="Todos os gêneros"
            options={resolvedGenres.map((g) => ({ value: g.value, label: g.label }))}
            searchable
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1">Tipo</label>
          <Select
            value={type}
            onChange={setType}
            placeholder="Todos os tipos"
            options={resolvedTypes.map((t) => ({ value: t.value, label: t.label }))}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1">Status</label>
          <Select
            value={status}
            onChange={setStatus}
            placeholder="Todos os status"
            options={resolvedStatuses.map((s) => ({ value: s.value, label: s.label }))}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1">Acesso</label>
          <Select
            value={access}
            onChange={setAccess}
            placeholder="Todos"
            options={resolvedAccesses.map((a) => ({ value: a.value, label: a.label }))}
          />
        </div>
      </div>

      <div className="pt-2 border-t border-border">
        <label className="block text-xs font-medium text-muted-foreground mb-1">Ordenação</label>
        <Select value={sort} onChange={setSort} placeholder="Relevância" options={SORT_OPTIONS} />
      </div>

      <div className="pt-2 border-t border-border">
        <label className="flex items-center gap-2 cursor-pointer select-none" style={{ userSelect: "none" }}>
          <input
            type="checkbox"
            checked={includeAdult}
            onChange={(e) => setIncludeAdult(e.target.checked)}
            className="rounded border-gray-600 bg-[#0b1020] text-primary focus:ring-primary focus:ring-offset-[#0b1020] h-4 w-4"
          />
          <EyeOff className="w-4 h-4 text-slate-400" />
          <span className="text-sm text-slate-200">Mostrar conteúdo +18</span>
        </label>
        <p className="mt-1 text-xs text-slate-500">
          Quando desmarcado, mangás com tag +18 são ocultados da busca e catálogo.
        </p>
      </div>

      <div className="pt-2 border-t border-border">
        <label className="block text-xs font-medium text-muted-foreground mb-1 flex items-center gap-1">
          <Tag className="w-3.5 h-3.5" />
          Tag
        </label>
        <input
          type="text"
          value={tag}
          onChange={(e) => setTag(e.target.value)}
          placeholder="Filtrar por tag (slug)"
          className="w-full h-10 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-sm outline-none transition-colors focus:border-primary/60 focus:ring-2 focus:ring-primary/20 [&>option]:bg-slate-900 [&>option]:text-slate-100 [color-scheme:dark]"
        />
      </div>
    </div>
  );
}

// Re-export constants for pages that need them (backward compatibility)
export { STATIC_GENRES as GENRES, STATIC_TYPES as TYPES, STATUSES, ACCESSES, SORT_OPTIONS };
