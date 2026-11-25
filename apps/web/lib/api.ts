"use client";

import useSWR from "swr";

export const API_URL = process.env.NEXT_PUBLIC_API_URL || "/api";
export const IMGPROXY_URL = process.env.NEXT_PUBLIC_IMGPROXY_URL || "http://localhost:8081";

export function coverUrl(storageKey: string | null | undefined): string | null {
  if (!storageKey) return null;
  return `${IMGPROXY_URL}/insecure/plain/s3://mangashelf/${storageKey}`;
}

export type Chapter = {
  id: string;
  series_id: string;
  number: number;
  title: string;
  state: string;
  access: string;
  created_at: string;
};

export type Page = {
  number: number;
  url: string;
  width: number;
  height: number;
  storage_key: string;
};

export type ChapterPagesResponse = Page[];

export type SearchSeriesResult = {
  id: string;
  title: string;
  slug: string;
  synopsis: string;
  access: string;
  group_id: string | null;
  rank: number;
  chapters: number;
};

export type SearchSeriesResponse = {
  query: string;
  limit: number;
  offset: number;
  total: number;
  results: SearchSeriesResult[];
};

export type Setting = {
  key: string;
  value: string;
  type: string;
  setting_group: string;
  updated_at: string;
};

export type SettingsResponse = {
  settings: Setting[];
  total: number;
};

export type Series = {
  id: string;
  title: string;
  slug: string;
  synopsis: string;
  type: string;
  status: string;
  demography: string;
  original_language: string;
  release_year: number | null;
  access: string;
  publication_status: string;
  published_at: string | null;
  public_at: string | null;
  cover_storage_key: string | null;
  group_id: string | null;
  created_at: string;
  updated_at: string;
};

export type ThemeSettings = {
  primary: string;
  secondary: string;
  accent: string;
};

// ---------------------------------------------------------------------------
// Fetch com autenticação (client) — trata 401 redirecionando para login
// ---------------------------------------------------------------------------

async function fetchAuth(url: string, options: RequestInit = {}): Promise<Response> {
  const res = await fetch(`${API_URL}${url}`, { ...options, credentials: "include" });
  if (res.status === 401 && typeof window !== "undefined") {
    window.location.href = "/auth/login";
  }
  return res;
}

export { fetchAuth };

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetchAuth(path);
  if (!res.ok) {
    throw new Error(`Falha ao buscar ${path}: ${res.status}`);
  }
  return res.json();
}

// ---------------------------------------------------------------------------
// SWR hooks (Client Components) — deduplicação automática
// ---------------------------------------------------------------------------

export function useSearchSeries(query: string, limit = 20, publicOnly = false) {
  return useSWR<SearchSeriesResponse | null>(
    query ? `/search?q=${encodeURIComponent(query)}&limit=${limit}&public_only=${publicOnly}` : null,
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) return { query, limit, offset: 0, total: 0, results: [] };
      return res.json();
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
}

export function useSettings(group?: string) {
  return useSWR<SettingsResponse | null>(
    group ? `/admin/settings?group=${encodeURIComponent(group)}` : "/admin/settings",
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) return { settings: [], total: 0 };
      return res.json();
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
}

export function useThemeSettings() {
  return useSWR<ThemeSettings | null>(
    "/admin/settings?group=ui",
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) return null;
      const data = await res.json();
      const settings = data.settings ?? [];
      const get = (key: string) => settings.find((s: Setting) => s.key === key)?.value;
      return {
        primary: get("ui_primary_color") ?? "#3b82f6",
        secondary: get("ui_secondary_color") ?? "#1e293b",
        accent: get("ui_accent_color") ?? "#f59e0b",
      };
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
}

export function useChapterLookup(slug: string | null, number: number | null) {
  return useSWR<Chapter | null>(
    slug && number ? `/chapters/lookup?series_slug=${encodeURIComponent(slug)}&number=${number}` : null,
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) return null;
      return res.json();
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
}

export function useChapterPages(chapterId: string | null, variant = "full") {
  return useSWR<ChapterPagesResponse | null>(
    chapterId ? `/chapters/${chapterId}/pages?variant=${encodeURIComponent(variant)}` : null,
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) return [];
      return res.json();
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
}

export function useChapterLookupAndPages(slug: string | null, number: number | null, variant = "full") {
  const { data: chapter, error: chapterError, isLoading: chapterLoading } = useChapterLookup(
    slug,
    number,
  );
  const { data: pages, error: pagesError, isLoading: pagesLoading } = useChapterPages(
    chapter?.id ?? null,
    variant,
  );

  return {
    chapter,
    pages,
    error: chapterError ?? pagesError,
    isLoading: chapterLoading || pagesLoading,
    isReady: !!chapter && (!!pages || chapter == null),
  };
}

