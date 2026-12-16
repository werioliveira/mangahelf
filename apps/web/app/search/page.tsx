"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Search, SlidersHorizontal } from "lucide-react";
import { useSearchSeries, useFilters, useIncludeAdult } from "@/lib/api";
import { SearchFiltersButton, SearchFiltersPanel } from "@/components/SearchFilters";
import { Pagination } from "@/components/Pagination";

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

const RESULTS_PER_PAGE = 20;

export default function SearchPage() {
  const [query, setQuery] = useState("");
  const [genre, setGenreState] = useState("");
  const [type, setTypeState] = useState("");
  const [status, setStatusState] = useState("");
  const [access, setAccessState] = useState("");
  const [sort, setSortState] = useState("relevance");
  const [tag, setTagState] = useState("");
  const [contentGenre, setContentGenreState] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const { includeAdult, setIncludeAdult: setIncludeAdultState } = useIncludeAdult();
  const [showFilters, setShowFilters] = useState(false);

  // Filtros dinâmicos vindos do banco (com fallback estático no componente)
  const { data: filtersData } = useFilters();

  const setGenre = (v: string | null) => setGenreState(v ?? "");
  const setType = (v: string | null) => setTypeState(v ?? "");
  const setStatus = (v: string | null) => setStatusState(v ?? "");
  const setAccess = (v: string | null) => setAccessState(v ?? "");
  const setSort = (v: string | null) => setSortState(v ?? "relevance");
  const setTag = (v: string | null) => setTagState(v ?? "");
  const setContentGenre = (v: string | null) => setContentGenreState(v ?? "");

  // Debounce da query de busca (300ms)
  const debouncedQuery = useDebounce(query, 300);

  // Reset page when filters/query change
  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedQuery, genre, type, status, access, sort, tag, contentGenre, includeAdult]);

  const { data, isLoading, error } = useSearchSeries(
    debouncedQuery,
    RESULTS_PER_PAGE,
    true,
    "", // genre (demography) — não usado pelo filtro de tags de conteúdo
    type,
    status,
    access,
    sort,
    "", // cursor - não usado para paginação por páginas
    tag || undefined, // tag de conteúdo (slug) enviado pelo parâmetro 'tag'
    contentGenre || undefined, // content genre (series.genre)
    undefined, // genre_slugs (não usado na busca)
    includeAdult, // conteúdo +18
    (currentPage - 1) * RESULTS_PER_PAGE, // offset da página atual
  );

  useEffect(() => {
    setQuery("");
  }, []);

  const results = data?.results ?? [];
  const total = data?.total ?? 0;
  const offset = data?.offset ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / RESULTS_PER_PAGE));

  const hasActiveFilters = Boolean(contentGenre || type || status || access || sort !== "relevance" || tag);
  const hasQuery = debouncedQuery.trim() !== "";

  return (
    <section className="relative py-8 md:py-12">
      <div className="max-w-[1400px] mx-auto px-6">
        <div className="mb-6">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mb-6">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onSubmit={(e) => e.preventDefault()}
                placeholder="Buscar por título ou sinopse..."
                className="w-full h-11 pl-10 pr-4 bg-card border border-border rounded-xl text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
            </div>
            <div className="flex items-center gap-2">
              <SearchFiltersButton
                genre={contentGenre}
                setGenre={setContentGenre}
                type={type}
                setType={setType}
                status={status}
                setStatus={setStatus}
                access={access}
                setAccess={setAccess}
                sort={sort}
                setSort={setSort}
                tag={tag}
                setTag={setTag}
                includeAdult={includeAdult}
                setIncludeAdult={setIncludeAdultState}
                showFilters={showFilters}
                setShowFilters={setShowFilters}
                hasActiveFilters={hasActiveFilters}
                genres={filtersData?.genres ?? undefined}
                types={filtersData?.types ?? undefined}
                statuses={filtersData?.statuses ?? undefined}
                accesses={filtersData?.accesses ?? undefined}
              />
              <SearchFiltersPanel
                genre={contentGenre}
                setGenre={setContentGenre}
                type={type}
                setType={setType}
                status={status}
                setStatus={setStatus}
                access={access}
                setAccess={setAccess}
                sort={sort}
                setSort={setSort}
                tag={tag}
                setTag={setTag}
                includeAdult={includeAdult}
                setIncludeAdult={setIncludeAdultState}
                showFilters={showFilters}
                setShowFilters={setShowFilters}
                hasActiveFilters={hasActiveFilters}
                genres={filtersData?.genres ?? undefined}
                types={filtersData?.types ?? undefined}
                statuses={filtersData?.statuses ?? undefined}
                accesses={filtersData?.accesses ?? undefined}
              />
              <button
                disabled={!hasQuery && !hasActiveFilters}
                className="px-6 py-2.5 rounded-xl font-semibold bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:pointer-events-none"
              >
                Buscar
              </button>
            </div>
          </div>
        </div>

        {(hasQuery || hasActiveFilters) && isLoading && (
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

        {(hasQuery || hasActiveFilters) && error && (
          <div className="bg-destructive/10 border border-destructive/20 rounded-xl p-6 text-destructive text-sm">
            Erro ao buscar títulos. Tente novamente.
          </div>
        )}

        {(hasQuery || hasActiveFilters) && !isLoading && !error && (
          <>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold text-slate-500 uppercase tracking-wider">
                {total} resultado{total !== 1 ? "s" : ""} {hasQuery ? `para "${debouncedQuery}"` : hasActiveFilters ? "com filtros aplicados" : ""}
              </h2>
            </div>

            {results.length === 0 ? (
              <div className="bg-card border border-border rounded-xl p-12 text-center">
                <div className="w-16 h-16 rounded-full bg-muted/50 flex items-center justify-center mx-auto mb-4">
                  <Search className="w-8 h-8 text-muted-foreground/50" />
                </div>
                <p className="text-sm text-muted-foreground">
                  {hasQuery
                    ? `Nenhum título encontrado para "${debouncedQuery}".`
                    : "Nenhum título encontrado com os filtros selecionados."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {results.map((s) => (
                  <div key={s.id} className="group flex-shrink-0 w-full">
                    <Link
                      className="block"
                      href={`/manga/${s.slug}`}
                    >
                      <div className="relative w-full aspect-cover rounded-xl overflow-hidden shadow-lg shadow-black/30 ring-1 ring-white/5 group-hover:ring-primary/30 transition-all duration-300 group-hover:shadow-primary/15">
                        {s.cover_url ? (
                          <img
                            src={s.cover_url}
                            alt={s.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                          />
                        ) : (
                          <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                        <span className="absolute top-2 right-2 px-2 py-0.5 text-[10px] font-bold text-white bg-primary/80 backdrop-blur-sm rounded-md">
                          {s.access === "vip_only" ? "VIP" : s.access === "early_access" ? "Acesso Antecipado" : "Público"}
                        </span>
                        {s.type && (
                          <span className="absolute top-2 left-2 px-2 py-0.5 text-[10px] font-bold text-white bg-secondary/80 backdrop-blur-sm rounded-md">
                            {s.type}
                          </span>
                        )}
                      </div>
                      <h3 className="mt-3 text-sm font-semibold text-foreground leading-tight line-clamp-2 group-hover:text-primary transition-colors">
                        {s.title}
                      </h3>
                      <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                        {s.status && <span className="capitalize">{s.status}</span>}
                        {s.rating > 0 && (
                          <>
                            <span>·</span>
                            <span>★ {s.rating.toFixed(1)}</span>
                          </>
                        )}
                        {s.chapters > 0 && (
                          <>
                            <span>·</span>
                            <span>{s.chapters} caps</span>
                          </>
                        )}
                      </div>
                    </Link>
                  </div>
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

        {!hasQuery && !hasActiveFilters && (
          <div className="bg-card border border-border rounded-xl p-12 text-center">
            <div className="w-16 h-16 rounded-full bg-muted/50 flex items-center justify-center mx-auto mb-4">
              <Search className="w-8 h-8 text-muted-foreground/50" />
            </div>
            <h3 className="text-lg font-semibold text-foreground mb-2">Pesquise títulos</h3>
            <p className="text-sm text-muted-foreground">
              Digite o nome de um mangá, manhwa ou manhua na busca acima ou use os filtros para explorar.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}