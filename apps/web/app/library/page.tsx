"use client";

import { useState, useEffect } from "react";
import { Search } from "lucide-react";
import { useSearchSeries, useFilters, useIncludeAdult } from "@/lib/api";
import { CoverCard } from "@/components/CoverCard";
import { SearchFiltersButton, SearchFiltersPanel } from "@/components/SearchFilters";
import { Pagination } from "@/components/Pagination";

const RESULTS_PER_PAGE = 20;

const ALLOWED_TYPES = ["Manga", "Manhwa", "Manhua"] as const;
type SeriesType = (typeof ALLOWED_TYPES)[number];

function validateType(type: string): SeriesType {
  return ALLOWED_TYPES.includes(type as SeriesType) ? (type as SeriesType) : "Manga";
}

// Hook para debounce do search
function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => {
      clearTimeout(handler);
    };
  }, [value, delay]);

  return debouncedValue;
}

export default function LibraryPage() {
  const [query, setQuery] = useState("");
  const [genre, setGenreState] = useState("");
  const [type, setTypeState] = useState("");
  const [status, setStatusState] = useState("");
  const [access, setAccessState] = useState("");
  const [sort, setSortState] = useState("relevance");
  const [tag, setTagState] = useState("");
  const [contentGenre, setContentGenreState] = useState("");
  const [genreSlugs, setGenreSlugsState] = useState("");
  const { includeAdult, setIncludeAdult: setIncludeAdultState } = useIncludeAdult();
  const [showFilters, setShowFilters] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  // Filtros dinâmicos vindos do banco (com fallback estático no componente)
  const { data: filtersData } = useFilters();

  const setGenre = (v: string | null) => setGenreState(v ?? "");
  const setType = (v: string | null) => setTypeState(v ?? "");
  const setStatus = (v: string | null) => setStatusState(v ?? "");
  const setAccess = (v: string | null) => setAccessState(v ?? "");
  const setSort = (v: string | null) => setSortState(v ?? "relevance");
  const setTag = (v: string | null) => setTagState(v ?? "");
  const setContentGenre = (v: string | null) => setContentGenreState(v ?? "");
  const setGenreSlugs = (v: string | null) => setGenreSlugsState(v ?? "");

  // Debounce da query de busca (300ms)
  const debouncedQuery = useDebounce(query, 300);

  // Reset page when filters/query change
  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedQuery, genreSlugs, type, status, access, sort, tag, includeAdult]);

  const { data, isLoading, error } = useSearchSeries(
    debouncedQuery,
    RESULTS_PER_PAGE,
    false, // publicOnly=false: mostra todo conteúdo publicado (filtro de acesso decide)
    "", // genre (demography) — não usado pelo filtro de gêneros
    type,
    status,
    access,
    sort,
    "", // cursor
    tag || undefined, // tag de conteúdo (slug)
    contentGenre || undefined, // content genre (series.genre, legado)
    genreSlugs, // gêneros (nova tabela series_genres -> genres)
    includeAdult, // conteúdo +18
    (currentPage - 1) * RESULTS_PER_PAGE, // offset da página atual
  );

  const results = data?.results ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / RESULTS_PER_PAGE));

  const hasActiveFilters = Boolean(genreSlugs || type || status || access || sort !== "relevance" || tag);
  const hasQuery = debouncedQuery.trim() !== "";

  // Props compartilhadas entre o botão e o painel
  const filterProps = {
    genre: genreSlugs,
    setGenre: setGenreSlugs,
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
    setIncludeAdult: setIncludeAdultState,
    showFilters,
    setShowFilters,
    hasActiveFilters,
    genres: filtersData?.genres ?? undefined,
    types: filtersData?.types ?? undefined,
    statuses: filtersData?.statuses ?? undefined,
    accesses: filtersData?.accesses ?? undefined,
  };

  return (
    <section className="relative py-8 md:py-12">
      <div className="max-w-[1400px] mx-auto px-6">
        <div className="flex items-start justify-between gap-4 mb-8 relative">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">BIBLIOTECA</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {total} título{total !== 1 ? "s" : ""} na coleção
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {/* Apenas o botão fica no cabeçalho */}
            <SearchFiltersButton {...filterProps} />
          </div>
        </div>

        <div className="space-y-4">
          {/* O painel abre em largura total, fora da linha do cabeçalho */}
          <SearchFiltersPanel {...filterProps} />

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por título..."
                className="w-full h-10 pl-9 pr-3 bg-card border border-border rounded-xl text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              />
            </div>
          </div>

          {isLoading && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="group flex-shrink-0 w-full">
                  <div className="relative w-full aspect-cover rounded-xl overflow-hidden bg-secondary animate-pulse" />
                  <div className="mt-3 h-4 w-3/4 bg-secondary animate-pulse rounded" />
                  <div className="mt-1.5 h-3 w-1/2 bg-secondary animate-pulse rounded" />
                </div>
              ))}
            </div>
          )}

          {error && !isLoading && (
            <div className="bg-destructive/10 border border-destructive/20 rounded-xl p-6 text-destructive text-sm">
              Erro ao carregar biblioteca. Tente novamente.
            </div>
          )}

          {!isLoading && !error && (
            <>
              {(hasQuery || hasActiveFilters) && (
                <p className="text-sm text-muted-foreground mb-4">
                  {total} resultado{total !== 1 ? "s" : ""} {hasQuery ? `para "${debouncedQuery}"` : ""} {hasActiveFilters ? "com filtros aplicados" : ""}
                </p>
              )}

              {results.length === 0 ? (
                <div className="bg-card border border-border rounded-xl p-10 text-center">
                  <Search className="w-12 h-12 text-muted-foreground/50 mx-auto mb-4" />
                  <p className="text-sm text-muted-foreground">
                    {hasQuery || hasActiveFilters
                      ? "Nenhum título encontrado."
                      : "Nenhum título na biblioteca."}
                  </p>
                </div>
              ) : (
                <div className="flex flex-wrap gap-4">
                  {results.map((s) => (
                    <CoverCard
                      key={s.id}
                      series={{
                        slug: s.slug,
                        title: s.title,
                        tagline: s.synopsis?.slice(0, 100) || "",
                        synopsis: s.synopsis || "",
                        type: validateType(s.type),
                        status: s.status,
                        access: s.access,
                        genres: [],
                        rating: s.rating,
                        chapters: s.chapters,
                        cover: s.cover_url || "",
                        views: "—",
                        tags: s.tags,
                      }}
                    />
                  ))}
                </div>
              )}

              {totalPages > 1 && (
                <Pagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={(page) => {
                    setCurrentPage(page);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                />
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}