export const API_URL = process.env.NEXT_PUBLIC_API_URL || "/api";
export const API_INTERNAL_URL = process.env.API_INTERNAL_URL || "http://localhost:8080";
export const IMGPROXY_URL = process.env.IMGPROXY_BASE_URL || "http://localhost:8081";

import { coverUrl } from "./api-types";
import type { NotificationItem, RecommendedSeries, RecommendationsResponse } from "./api-types";

export { coverUrl };
export type { NotificationItem, RecommendedSeries, RecommendationsResponse };

export type Chapter = {
  id: string;
  series_id: string;
  number: number;
  title: string;
  state: string;
  access: string;
  public_at: string | null;
  created_at: string;
  is_new?: boolean;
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
  type: string;
  status: string;
  rating: number;
  cover_url: string;
  tags?: ContentTag[];
};

export type SearchSeriesResponse = {
  query: string;
  limit: number;
  offset: number;
  total: number;
  next_cursor: string;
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

export type ContentTag = {
  id: string;
  slug: string;
  label: string;
  description?: string;
  category: "genre" | "content_warning" | "theme";
  color: string;
  created_at: string;
  updated_at: string;
};

export type Genre = {
  id: string;
  slug: string;
  label: string;
  color: string;
  created_at: string;
  updated_at: string;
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
  chapter_count: number;
  rating_avg?: number;
  rating_count?: number;
  created_at: string;
  updated_at: string;
  tags?: ContentTag[];
  genres?: Genre[];
  is_new?: boolean;
};

export type ThemeSettings = {
  primary: string;
  secondary: string;
  accent: string;
};

async function fetchAuthServer(url: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers);
  if (url.startsWith("/admin/")) headers.set("X-MS-Admin", "1");
  
  // Forward session cookie from the incoming request
  const { cookies } = await import("next/headers");
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get("ms_session");
  const adultCookie = cookieStore.get("include_adult");
  const cookieParts = [];
  if (sessionCookie) cookieParts.push(`ms_session=${sessionCookie.value}`);
  if (adultCookie) cookieParts.push(`include_adult=${adultCookie.value}`);
  if (cookieParts.length > 0) {
    headers.set("Cookie", cookieParts.join("; "));
  }
  
  const res = await fetch(`${API_INTERNAL_URL}${url}`, { ...options, headers, credentials: "include" });
  return res;
}

// isMaintenanceMode consulta a configuracao publica de manutencao no servidor.
// Usado no SSR para renderizar a tela de manutencao sem quebrar as paginas.
export async function isMaintenanceMode(): Promise<boolean> {
  try {
    const res = await fetchAuthServer("/public/settings");
    if (res.status === 503) return true;
    if (!res.ok) return false;
    const data = (await res.json()) as { settings?: Array<{ key: string; value: unknown }> };
    const s = data.settings?.find((x) => x.key === "maintenance_mode");
    if (!s) return false;
    const v = typeof s.value === "string" ? s.value : JSON.stringify(s.value);
    return v.replace(/"/g, "") === "true";
  } catch {
    return false;
  }
}

// Busca as configuracoes publicas no servidor (SSR). Usado para injetar
// as variaveis de cor do tema no HTML inicial e evitar flash de cor.
export async function getPublicSettingsServer(): Promise<Array<{ key: string; value: unknown }>> {
  try {
    const res = await fetchAuthServer("/public/settings");
    if (!res.ok) return [];
    const data = (await res.json()) as { settings?: Array<{ key: string; value: unknown }> };
    return data.settings ?? [];
  } catch {
    return [];
  }
}

export type HomeSection = { key: string; enabled: boolean };

const DEFAULT_HOME_SECTIONS: HomeSection[] = [
  { key: "hero", enabled: true },
  { key: "latest", enabled: true },
  { key: "popular", enabled: true },
  { key: "recommended", enabled: true },
];

// getHomepageSections le a ordem/visibilidade das secoes da home (homepage_sections).
export async function getHomepageSections(): Promise<HomeSection[]> {
  try {
    const res = await fetchAuthServer("/public/settings");
    if (!res.ok) return DEFAULT_HOME_SECTIONS;
    const data = (await res.json()) as { settings?: Array<{ key: string; value: unknown }> };
    const s = data.settings?.find((x) => x.key === "homepage_sections");
    if (!s) return DEFAULT_HOME_SECTIONS;
    const raw = typeof s.value === "string" ? s.value : JSON.stringify(s.value);
    const parsed = JSON.parse(raw) as HomeSection[];
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_HOME_SECTIONS;
    return parsed
      .filter((x) => x && typeof x.key === "string")
      .map((x) => ({ key: x.key, enabled: x.enabled !== false }));
  } catch {
    return DEFAULT_HOME_SECTIONS;
  }
}

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetchAuthServer(path);
  if (res.status === 503) {
    // Modo manutencao: retorna null para que as paginas renderizem vazias
    // (o overlay de manutencao e exibido pelo PublicSettingsProvider no client).
    return null as T;
  }
  if (!res.ok) {
    throw new Error(`Falha ao buscar ${path}: ${res.status}`);
  }
  return res.json();
}

export async function searchSeries(
  query: string,
  limit = 20,
  offset = 0,
  publicOnly = false,
  genre = "",
  type = "",
  status = "",
  access = "",
  sort = "",
  cursor = "",
  tag = "",
  genreSlugs = "",
): Promise<SearchSeriesResponse> {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (limit) params.set("limit", String(limit));
  if (offset) params.set("offset", String(offset));
  if (publicOnly) params.set("public_only", "true");
  if (genre) params.set("genre", genre);
  if (type) params.set("type", type);
  if (status) params.set("status", status);
  if (access) params.set("access", access);
  if (sort) params.set("sort", sort);
  if (cursor) params.set("cursor", cursor);
  if (tag) params.set("tag", tag);
  if (genreSlugs) params.set("genre_slugs", genreSlugs);
  return fetchJson<SearchSeriesResponse>(`/search?${params}`);
}

export async function fetchSeriesBySlug(slug: string): Promise<Series | null> {
  try {
    return await fetchJson<Series | null>(`/series/by-slug/${encodeURIComponent(slug)}`);
  } catch {
    return null;
  }
}

export async function fetchSeriesList(publicOnly = false, opts?: { q?: string; type?: string; status?: string; access?: string; limit?: number; offset?: number }): Promise<Series[]> {
  const params = new URLSearchParams();
  if (publicOnly) params.set("public_only", "true");
  if (opts?.q) params.set("q", opts.q);
  if (opts?.type) params.set("type", opts.type);
  if (opts?.status) params.set("status", opts.status);
  if (opts?.access) params.set("access", opts.access);
  if (opts?.limit) params.set("limit", String(opts.limit));
  if (opts?.offset) params.set("offset", String(opts.offset));
  const res = await fetchJson<any>(`/series?${params}`);
  return Array.isArray(res) ? res : (res?.items ?? []);
}

export type RankingSeries = Series & {
  views: number;
  rank: number;
};

type RankingResponse = {
  period: string;
  total: number;
  results: RankingSeries[];
};

export async function fetchRanking(period = "weekly", limit = 50): Promise<RankingResponse> {
  const params = new URLSearchParams({ period, limit: String(limit) });
  return fetchJson<RankingResponse>(`/ranking?${params}`);
}

export async function listChaptersBySeries(seriesId: string): Promise<Chapter[]> {
  return fetchJson<Chapter[]>(`/chapters?series_id=${encodeURIComponent(seriesId)}`);
}

export async function fetchSettings(group?: string): Promise<SettingsResponse> {
  const params = new URLSearchParams();
  if (group) params.set("group", group);
  return fetchJson<SettingsResponse>(`/admin/settings?${params}`);
}

export async function updateSetting(
  key: string,
  value: unknown,
  type?: string,
  settingGroup?: string,
): Promise<void> {
  const body: Record<string, unknown> = { value };
  if (type) body.type = type;
  if (settingGroup) body.setting_group = settingGroup;
  const res = await fetch(`${API_URL}/admin/settings/${key}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Falha ao atualizar ${key}: ${res.status} ${text}`);
  }
}

function resOk(data: any): data is Chapter {
  return data != null && typeof data.id === "string";
}

export async function lookupChapter(slug: string, number: number): Promise<Chapter | null> {
  const data = await fetchJson<Chapter | null>(
    `/chapters/lookup?series_slug=${encodeURIComponent(slug)}&number=${number}`,
  );
  if (!resOk(data)) return null;
  return data as Chapter;
}

export async function getChapterPages(chapterId: string, variant = "full"): Promise<ChapterPagesResponse> {
  return fetchJson<ChapterPagesResponse>(
    `/chapters/${chapterId}/pages?variant=${encodeURIComponent(variant)}`,
  );
}

export async function lookupChapterPages(
  slug: string,
  number: number,
  variant = "full",
): Promise<{ chapter: Chapter; pages: ChapterPagesResponse } | null> {
  const chapter = await lookupChapter(slug, number);
  if (!chapter) return null;
  const pages = await getChapterPages(chapter.id, variant);
  return { chapter, pages };
}

export async function fetchNotifications(): Promise<NotificationItem[]> {
  try {
    return await fetchJson<NotificationItem[]>(`/me/notifications`);
  } catch {
    return [];
  }
}

export async function fetchRecommendationsForUser(limit = 20, cursor = ""): Promise<RecommendationsResponse> {
  const params = new URLSearchParams();
  if (limit) params.set("limit", String(limit));
  if (cursor) params.set("cursor", cursor);
  try {
    return await fetchJson<RecommendationsResponse>(`/me/recommendations?${params}`);
  } catch {
    return { items: [], nextCursor: "" };
  }
}

export async function fetchSimilarSeries(seriesId: string, limit = 20, cursor = ""): Promise<RecommendationsResponse> {
  const params = new URLSearchParams();
  params.set("series_id", seriesId);
  if (limit) params.set("limit", String(limit));
  if (cursor) params.set("cursor", cursor);
  try {
    return await fetchJson<RecommendationsResponse>(`/recommendations?${params}`);
  } catch {
    return { items: [], nextCursor: "" };
  }
}

export async function fetchChapterReads(seriesId: string): Promise<string[]> {
  try {
    const res = await fetchAuthServer(`/me/chapter-reads?series_id=${encodeURIComponent(seriesId)}`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.chapter_ids ?? [];
  } catch {
    return [];
  }
}

// ---------- Generos ----------

export async function fetchGenres(): Promise<Genre[]> {
  try {
    const res = await fetch(`${API_URL}/admin/genres`, { credentials: "include" });
    if (!res.ok) return [];
    const data = await res.json();
    const items = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
    return items as Genre[];
  } catch {
    return [];
  }
}

export async function createGenre(body: { slug: string; label: string; color?: string }): Promise<Genre | null> {
  try {
    const res = await fetch(`${API_URL}/admin/genres`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    return (await res.json()) as Genre;
  } catch {
    return null;
  }
}

export async function updateGenre(id: string, body: { label?: string; color?: string }): Promise<Genre | null> {
  try {
    const res = await fetch(`${API_URL}/admin/genres/${encodeURIComponent(id)}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) return null;
    return (await res.json()) as Genre;
  } catch {
    return null;
  }
}

export async function deleteGenre(id: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/admin/genres/${encodeURIComponent(id)}`, {
      method: "DELETE",
      credentials: "include",
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function listSeriesGenres(seriesId: string): Promise<Genre[]> {
  try {
    const res = await fetch(`${API_URL}/admin/series/${encodeURIComponent(seriesId)}/genres`, {
      credentials: "include",
    });
    if (!res.ok) return [];
    const data = await res.json();
    const items = Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : [];
    return items as Genre[];
  } catch {
    return [];
  }
}

export async function addGenreToSeries(seriesId: string, genreId: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/admin/series/${encodeURIComponent(seriesId)}/genres/${encodeURIComponent(genreId)}`, {
      method: "POST",
      credentials: "include",
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function removeGenreFromSeries(seriesId: string, genreId: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/admin/series/${encodeURIComponent(seriesId)}/genres/${encodeURIComponent(genreId)}`, {
      method: "DELETE",
      credentials: "include",
    });
    return res.ok;
  } catch {
    return false;
  }
}

