"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Search, Shield, Crown, X, Loader2, Rss } from "lucide-react";
import { ProfileDropdown } from "./ProfileDropdown";
import { NotificationBell } from "./NotificationBell";
import { MobileMenu } from "./MobileMenu";
import { useSearchSeries } from "@/lib/api";

const links = [
  { href: "/", label: "Home" },
  { href: "/library", label: "Biblioteca" },
  { href: "/favorites", label: "Favoritos" },
];

export function Logo({ size = "text-xl md:text-2xl" }: { size?: string }) {
  return (
    <span className={`font-heading ${size} font-black tracking-tight leading-none`}>
      <span className="text-foreground">MANGA</span>
      <span className="text-primary">SHELF</span>
    </span>
  );
}

const iconBtn =
  "inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

// Hook para debounce
function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const handler = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(handler);
  }, [value, delay]);

  return debouncedValue;
}

type SearchResult = {
  id: string;
  title: string;
  slug: string;
  synopsis: string;
  access: string;
  group_id: string | null;
  rank: number;
  chapters: number;
  type: string;
  status: string;
  rating: number;
  cover_url: string;
};

export function Header() {
  const router = useRouter();
  const pathname = usePathname();

  const [searchExpanded, setSearchExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Debounce da query para busca
  const debouncedQuery = useDebounce(searchQuery, 200);

  // Só busca se tiver query
  const { data, isLoading } = useSearchSeries(
    searchQuery.trim() ? debouncedQuery : "",
    5,
    true,
    "",
    "",
    "",
    "",
    "relevance",
    "",
    "",
    ""
  );
  const results = (data?.results ?? []) as SearchResult[];

  const closeSearch = useCallback(() => {
    setSearchExpanded(false);
    setSearchQuery("");
    setSelectedIndex(-1);
  }, []);

  const goTo = useCallback(
    (href: string) => {
      closeSearch();
      router.push(href);
    },
    [closeSearch, router]
  );

  const submitSearch = useCallback(() => {
    if (selectedIndex >= 0 && results[selectedIndex]) {
      goTo(`/manga/${results[selectedIndex].slug}`);
    } else if (searchQuery.trim()) {
      goTo(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  }, [selectedIndex, results, searchQuery, goTo]);

  // Fechar ao clicar fora
  useEffect(() => {
    if (!searchExpanded) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        closeSearch();
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [searchExpanded, closeSearch]);

  // Navegação por teclado no dropdown
  const handleKeyDown = (e: React.KeyboardEvent) => {
    const maxIndex = results.length - 1;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setSelectedIndex((prev) => (prev < maxIndex ? prev + 1 : 0));
        break;
      case "ArrowUp":
        e.preventDefault();
        setSelectedIndex((prev) => (prev > 0 ? prev - 1 : maxIndex));
        break;
      case "Escape":
        closeSearch();
        (e.target as HTMLElement).blur();
        break;
    }
  };

  const hasQuery = searchQuery.trim() !== "";
  const hasResults = results.length > 0;
  const showDropdown = searchExpanded && hasQuery && (hasResults || !isLoading);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  const navLink = (active: boolean) =>
    `rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
      active ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
    }`;

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1400px] items-center gap-4 px-4 md:px-6">
        {/* Logo */}
        <Link href="/" className="shrink-0" aria-label="MangaShelf — início">
          <Logo />
        </Link>

        {/* Navegação */}
        <nav className="ml-2 hidden items-center gap-1 md:flex" aria-label="Principal">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={navLink(isActive(l.href))}
              aria-current={isActive(l.href) ? "page" : undefined}
            >
              {l.label}
            </Link>
          ))}
          <Link
            href="/vip"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:bg-secondary/60 ${
              isActive("/vip") ? "bg-secondary text-accent" : "text-accent"
            }`}
            aria-current={isActive("/vip") ? "page" : undefined}
          >
            <Crown className="h-3.5 w-3.5" />
            VIP
          </Link>
        </nav>

        <div className="flex-1" />

        {/* Busca */}
        <div ref={searchContainerRef} className="relative hidden w-64 md:block lg:w-80">
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              submitSearch();
            }}
            className="relative"
          >
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSelectedIndex(-1);
              }}
              onFocus={() => setSearchExpanded(true)}
              onKeyDown={handleKeyDown}
              placeholder="Buscar títulos"
              className="h-9 w-full rounded-lg border border-border bg-secondary/40 pl-9 pr-9 text-sm text-foreground placeholder:text-muted-foreground transition-colors focus:border-transparent focus:bg-card focus:outline-none focus:ring-2 focus:ring-ring"
              autoComplete="off"
              role="combobox"
              aria-label="Buscar títulos"
              aria-autocomplete="list"
              aria-controls="search-dropdown"
              aria-expanded={showDropdown}
              aria-activedescendant={selectedIndex >= 0 ? `search-option-${selectedIndex}` : undefined}
            />
            {isLoading && hasQuery ? (
              <Loader2
                className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground"
                aria-hidden="true"
              />
            ) : (
              hasQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedIndex(-1);
                  }}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground transition-colors hover:text-foreground"
                  aria-label="Limpar busca"
                >
                  <X className="h-4 w-4" />
                </button>
              )
            )}
          </form>

          {showDropdown && (
            <div
              id="search-dropdown"
              role="listbox"
              className="absolute right-0 top-full z-50 mt-2 w-full min-w-[320px] overflow-hidden rounded-xl border border-border bg-card shadow-xl"
            >
              {hasResults ? (
                <div className="max-h-96 overflow-y-auto">
                  {results.map((result, index) => {
                    const meta = [
                      result.type ? result.type.charAt(0).toUpperCase() + result.type.slice(1) : null,
                      result.rating > 0 ? `★ ${result.rating.toFixed(1)}` : null,
                      result.chapters > 0 ? `${result.chapters} caps` : null,
                    ].filter(Boolean);
                    return (
                      <button
                        key={result.id}
                        id={`search-option-${index}`}
                        type="button"
                        role="option"
                        aria-selected={index === selectedIndex}
                        onClick={() => goTo(`/manga/${result.slug}`)}
                        onMouseEnter={() => setSelectedIndex(index)}
                        className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors ${
                          index === selectedIndex ? "bg-secondary" : ""
                        }`}
                      >
                        {result.cover_url && (
                          <img
                            src={result.cover_url}
                            alt=""
                            className="h-14 w-10 shrink-0 rounded-md object-cover"
                            loading="lazy"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-foreground">{result.title}</p>
                          {meta.length > 0 && (
                            <p className="mt-0.5 truncate text-xs text-muted-foreground">{meta.join("  ·  ")}</p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="px-4 py-6 text-center text-sm text-muted-foreground">
                  Nenhum resultado para “{searchQuery}”
                </div>
              )}

              <button
                type="button"
                onClick={() => goTo(`/search?q=${encodeURIComponent(searchQuery.trim())}`)}
                className="flex w-full items-center justify-center gap-2 border-t border-border px-3 py-3 text-sm text-muted-foreground transition-colors hover:bg-secondary/50 hover:text-foreground"
              >
                <Search className="h-4 w-4" />
                <span className="truncate">Ver todos os resultados</span>
              </button>
            </div>
          )}
        </div>

        {/* Ações */}
        <div className="flex shrink-0 items-center gap-1">
          <NotificationBell />
          <Link
            href="/rss/all.xml"
            target="_blank"
            rel="noopener noreferrer"
            className={`${iconBtn} hidden sm:inline-flex`}
            title="Feed RSS de todos os capítulos"
            aria-label="Feed RSS de todos os capítulos"
          >
            <Rss className="h-4 w-4" />
          </Link>
          <Link
            href="/admin"
            className={`${iconBtn} hidden sm:inline-flex`}
            title="Admin"
            aria-label="Admin"
          >
            <Shield className="h-4 w-4" />
          </Link>
          <ProfileDropdown />
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}