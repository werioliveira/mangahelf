"use client";

import useSWR from "swr";
import { useState } from "react";
import { ensureCsrfToken } from "../app/(admin)/admin/_components/ui";
import { coverUrl, API_URL, IMGPROXY_URL } from "./api-types";
import type { Chapter, Page, Series, RatingResponse, FollowItem, NotificationItem, ContentTag, RecommendedSeries, RecommendationsResponse, FiltersResponse } from "./api-types";

export { coverUrl, API_URL, IMGPROXY_URL };
export type { Chapter, Page, Series, RatingResponse, FollowItem, NotificationItem, RecommendedSeries, RecommendationsResponse };

// ---------------------------------------------------------------------------
// Revisão de capítulos (Etapa 7) — contrato /admin/series/{id}/chapters
// ---------------------------------------------------------------------------

export type ReviewPage = {
  page_id: string;
  position: number;
  width: number;
  height: number;
  storage_key: string;
  thumb_url: string;
  url: string;
};

export type ChapterReview = {
  id: string;
  series_id: string;
  number: number;
  title: string;
  state: string;
  access: string;
  version: string;
  page_count: number;
  warnings: string[];
  needs_attention: boolean;
  has_conflict?: boolean;
  number_ambiguous?: boolean;
  pages: ReviewPage[];
};

export type PageOrderItem = { page_id: string; position: number };

export async function getSeriesChapters(seriesId: string): Promise<ChapterReview[]> {
  const res = await fetchAuth(`/admin/series/${seriesId}/chapters`);
  if (!res.ok) {
    throw new Error(`Falha ao buscar capítulos: ${res.status}`);
  }
  const data = (await res.json()) ?? [];
  return data as ChapterReview[];
}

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

export type ThemeSettings = {
  primary: string;
  secondary: string;
  accent: string;
};

export type MFAStatus = {
  totp_enrolled: boolean;
  totp_confirmed: boolean;
  recovery_codes: number;
  passkey_count: number;
};

export type UserMeResponse = {
  user_id: string;
  mfa?: MFAStatus;
};

// ---------------------------------------------------------------------------
// Fetch com autenticação (client) — trata 401 redirecionando para login
// ---------------------------------------------------------------------------

async function fetchAuth(url: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers);
  if (url.startsWith("/admin/")) headers.set("X-MS-Admin", "1");
  const method = (options.method || "GET").toString().toUpperCase();
  const isMutating =
    method === "POST" || method === "PUT" || method === "PATCH" || method === "DELETE";
  if (isMutating) {
    const token = await ensureCsrfToken();
    if (token) headers.set("X-CSRF-Token", token);
  }
  const res = await fetch(`${API_URL}${url}`, { ...options, headers, credentials: "include" });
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
// Ranking de views (client) — GET /ranking?period=&limit=
// ---------------------------------------------------------------------------

export type RankingSeries = Series & {
  views: number;
  rank: number;
};

export type RankingResponse = {
  period: string;
  total: number;
  results: RankingSeries[];
};

export async function fetchRanking(period = "weekly", limit = 50): Promise<RankingResponse> {
  const params = new URLSearchParams({ period, limit: String(limit) });
  return fetchJson<RankingResponse>(`/ranking?${params}`);
}

// ---------------------------------------------------------------------------
// SWR hooks (Client Components) — deduplicação automática
// ---------------------------------------------------------------------------

export function useSearchSeries(
  query: string,
  limit = 20,
  publicOnly = false,
  genre = "",
  type = "",
  status = "",
  access = "",
  sort = "",
  cursor = "",
  tag = "",
  contentGenre = "",
  genreSlugs = "",
  includeAdult = false,
  offset = 0
) {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (limit) params.set("limit", String(limit));
  if (publicOnly) params.set("public_only", "true");
  if (genre) params.set("genre", genre);
  if (contentGenre) params.set("content_genre", contentGenre);
  if (genreSlugs) params.set("genre_slugs", genreSlugs);
  if (type) params.set("type", type);
  if (status) params.set("status", status);
  if (access) params.set("access", access);
  if (sort) params.set("sort", sort);
  if (cursor) params.set("cursor", cursor);
  if (tag) params.set("tag", tag);
  if (includeAdult) params.set("include_adult", "true");
  if (offset > 0) params.set("offset", String(offset));

  // Sempre buscar (mesmo sem query/filtros) para mostrar todos os mangás na biblioteca
  const key = `/search?${params}`;

  return useSWR<SearchSeriesResponse | null>(
    key,
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`Falha na busca: ${res.status} ${text}`);
      }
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

export function usePublicSettings() {
  return useSWR<SettingsResponse | null>(
    "/api/public/settings",
    async (url: string) => {
      const res = await fetch(url, { credentials: "include" });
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

export function useMFAStatus() {
  return useSWR<MFAStatus | null>(
    "/auth/mfa/status",
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) return null;
      return res.json();
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
}

export function useUserMe() {
  return useSWR<UserMeResponse | null>(
    "/auth/me",
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) return null;
      return res.json();
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
}

// ---------------------------------------------------------------------------
// Favoritos (usuario logado)
// ---------------------------------------------------------------------------

export type Favorite = Series;

export function useFavorites() {
  return useSWR<Series[] | null>(
    "/favorites",
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) return [];
      return res.json();
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
}

export async function addFavorite(seriesId: string): Promise<void> {
  const res = await fetchAuth("/favorites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ series_id: seriesId }),
  });
  if (!res.ok) throw new Error(`Falha ao favoritar: ${res.status}`);
}

export async function removeFavorite(seriesId: string): Promise<void> {
  const res = await fetchAuth(`/favorites/${encodeURIComponent(seriesId)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error(`Falha ao desfavoritar: ${res.status}`);
}

// ---------------------------------------------------------------------------
// Series Seguidas (usuario logado)
// ---------------------------------------------------------------------------

export function useFollows() {
  return useSWR<FollowItem[] | null>(
    "/me/follows",
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) return [];
      const data = await res.json();
      return data.items ?? data ?? [];
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
}

export async function followSeries(seriesId: string): Promise<void> {
  const res = await fetchAuth(`/me/follows/${encodeURIComponent(seriesId)}`, {
    method: "POST",
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Falha ao seguir: ${res.status} ${text}`);
  }
}

export async function unfollowSeries(seriesId: string): Promise<void> {
  const res = await fetchAuth(`/me/follows/${encodeURIComponent(seriesId)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Falha ao deixar de seguir: ${res.status} ${text}`);
  }
}

// ---------------------------------------------------------------------------
// Historico de leitura (usuario logado)
// ---------------------------------------------------------------------------

export type ReadingHistoryChapter = {
  id: string;
  number: number;
  title: string;
};

export type ReadingHistoryItem = {
  series_id: string;
  series_title: string;
  series_slug: string;
  cover_storage_key: string | null;
  last_chapter: ReadingHistoryChapter;
  page: number;
  page_count: number;
  progress: number;
  finished: boolean;
  updated_at: string;
  next_chapter: ReadingHistoryChapter | null;
};

export type ReadingProgress = {
  series_id: string;
  last_chapter_id: string;
  last_chapter_number: number;
  page: number;
  page_count: number;
  finished: boolean;
  updated_at: string;
  read_chapter_ids: string[];
};

export function useReadingHistory(cursor?: string, limit = 20) {
  const key = cursor ? `/me/reading-history?cursor=${encodeURIComponent(cursor)}&limit=${limit}` : `/me/reading-history?limit=${limit}`;
  return useSWR<{ items: ReadingHistoryItem[]; next_cursor: string } | null>(
    key,
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) return { items: [], next_cursor: "" };
      return res.json();
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
}

export async function fetchReadingHistory(cursor?: string, limit = 20): Promise<{ items: ReadingHistoryItem[]; next_cursor: string }> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set("cursor", cursor);
  const res = await fetchAuth(`/me/reading-history?${params}`);
  if (!res.ok) return { items: [], next_cursor: "" };
  return res.json();
}

export async function recordReadingProgress(input: {
  series_id: string;
  chapter_id: string;
  page: number;
  page_count: number;
  client_ts?: number;
}): Promise<void> {
  const res = await fetchAuth("/me/reading-progress", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...input, client_ts: input.client_ts ?? Date.now() }),
  });
  if (!res.ok && res.status !== 204) throw new Error(`Falha ao registrar leitura: ${res.status}`);
}

export async function fetchReadingProgress(seriesId: string): Promise<ReadingProgress | null> {
  const res = await fetchAuth(`/me/reading-progress/${encodeURIComponent(seriesId)}`);
  if (!res.ok) return null;
  return res.json();
}

export async function removeReadingHistory(seriesId: string): Promise<void> {
  const res = await fetchAuth(`/me/reading-history/${encodeURIComponent(seriesId)}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`Falha ao remover historico: ${res.status}`);
}

export async function clearReadingHistory(): Promise<void> {
  const res = await fetchAuth("/me/reading-history", { method: "DELETE" });
  if (!res.ok) throw new Error(`Falha ao limpar historico: ${res.status}`);
}

// ---------------------------------------------------------------------------
// Estatisticas de leitura (usuario logado)
// ---------------------------------------------------------------------------

export type ReadingStatsFavoriteSeries = {
  id: string;
  title: string;
  slug: string;
  coverStorageKey: string | null;
  coverUrl: string;
  rating: number;
  ratingAvg: number;
};

export type ReadingStats = {
  chaptersRead: number;
  seriesCompleted: number;
  seriesStarted: number;
  minutesRead: number;
  favoriteSeries: ReadingStatsFavoriteSeries | null;
};

export function useReadingStats() {
  return useSWR<ReadingStats | null>(
    "/me/reading-stats",
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) return null;
      return res.json();
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
}

export async function fetchReadingStats(): Promise<ReadingStats | null> {
  const res = await fetchAuth("/me/reading-stats");
  if (!res.ok) return null;
  return res.json();
}


// ---------------------------------------------------------------------------
// Avaliacoes (estrelas)
// ---------------------------------------------------------------------------

export async function rateSeries(seriesId: string, rating: number): Promise<void> {
  const res = await fetchAuth(`/series/${encodeURIComponent(seriesId)}/rating`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rating }),
  });
  if (!res.ok) throw new Error(`Falha ao avaliar: ${res.status}`);
}

export async function getSeriesRating(seriesId: string): Promise<RatingResponse | null> {
  const res = await fetchAuth(`/series/${encodeURIComponent(seriesId)}/rating`);
  if (!res.ok) return null;
  return (await res.json()) as RatingResponse;
}

export type ChapterComment = {
  id: string;
  chapter_id: string;
  user_id: string;
  username: string;
  parent_id?: string | null;
  root_id?: string | null;
  body: string;
  status: string;
  like_count: number;
  reply_count: number;
  pinned: boolean;
  edited_at?: string | null;
  created_at: string;
};

export async function fetchChapterComments(chapterId: string, cursor = "", limit = 20, sort = "recent"): Promise<{ items: ChapterComment[]; next_cursor: string }> {
  const params = new URLSearchParams({ limit: String(limit), sort });
  if (cursor) params.set("cursor", cursor);
  const res = await fetch(`/api/chapters/${encodeURIComponent(chapterId)}/comments?${params}`);
  if (!res.ok) return { items: [], next_cursor: "" };
  return (await res.json()) as { items: ChapterComment[]; next_cursor: string };
}

export async function postChapterComment(chapterId: string, body: string, parentId?: string): Promise<ChapterComment> {
  const res = await fetchAuth(`/chapters/${encodeURIComponent(chapterId)}/comments`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body, parent_id: parentId ?? null }),
  });
  if (!res.ok) throw new Error(`Falha ao comentar: ${res.status}`);
  return (await res.json()) as ChapterComment;
}

export async function editChapterComment(id: string, body: string): Promise<void> {
  const res = await fetchAuth(`/comments/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ body }),
  });
  if (!res.ok) throw new Error(`Falha ao editar: ${res.status}`);
}

export async function toggleCommentLike(id: string): Promise<number> {
  const res = await fetchAuth(`/comments/${encodeURIComponent(id)}/reaction`, { method: "PUT" });
  if (!res.ok) throw new Error(`Falha ao curtir: ${res.status}`);
  const data = await res.json();
  return data.like_count as number;
}

export async function deleteChapterComment(id: string): Promise<void> {
  const res = await fetchAuth(`/comments/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`Falha ao remover comentario: ${res.status}`);
}

// ---------------------------------------------------------------------------
// Notificações (usuario logado)
// ---------------------------------------------------------------------------

export function useNotifications() {
  return useSWR<NotificationItem[] | null>(
    "/me/notifications",
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) return [];
      return res.json();
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
}

export async function fetchNotifications(): Promise<NotificationItem[]> {
  const res = await fetchAuth("/me/notifications");
  if (!res.ok) return [];
  return res.json();
}

// ---------------------------------------------------------------------------
// Recomendações (usuario logado e público)
// ---------------------------------------------------------------------------

export function useRecommendationsForUser(limit = 20, cursor = "") {
  const key = `/me/recommendations?limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
  return useSWR<RecommendationsResponse | null>(
    key,
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) return { items: [], nextCursor: "" };
      return res.json();
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
}

export async function fetchRecommendationsForUser(limit = 20, cursor = ""): Promise<RecommendationsResponse> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (cursor) params.set("cursor", cursor);
  const res = await fetchAuth(`/me/recommendations?${params}`);
  if (!res.ok) return { items: [], nextCursor: "" };
  return res.json();
}

export function useSimilarSeries(seriesId: string | null, limit = 20, cursor = "") {
  const key = seriesId ? `/recommendations?series_id=${encodeURIComponent(seriesId)}&limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}` : null;
  return useSWR<RecommendationsResponse | null>(
    key,
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) return { items: [], nextCursor: "" };
      return res.json();
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
}

export async function fetchSimilarSeries(seriesId: string, limit = 20, cursor = ""): Promise<RecommendationsResponse> {
  const params = new URLSearchParams({ series_id: seriesId, limit: String(limit) });
  if (cursor) params.set("cursor", cursor);
  const res = await fetchAuth(`/recommendations?${params}`);
  if (!res.ok) return { items: [], nextCursor: "" };
  return res.json();
}

// ---------------------------------------------------------------------------
// Auditoria (audit log)
// ---------------------------------------------------------------------------

export type AuditEntry = {
  id: string;
  actor_id: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  created_at: string;
};

// ---------------------------------------------------------------------------
// Denúncias / Moderação (reports)
// ---------------------------------------------------------------------------

export type ReportTargetType = "series" | "chapter" | "comment";
export type ReportStatus = "pending" | "resolved" | "dismissed";

export type Report = {
  id: string;
  reporter_id: string;
  target_type: ReportTargetType;
  target_id: string;
  reason: string;
  status: ReportStatus;
  created_at: string;
  resolved_at?: string;
  resolved_by?: string;
};

export type ReportsResponse = {
  items: Report[];
  next_cursor: string;
  total: number;
};

export async function createReport(targetType: ReportTargetType, targetId: string, reason: string): Promise<Report> {
  const res = await fetchAuth("/reports", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ target_type: targetType, target_id: targetId, reason }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || `Falha ao denunciar: ${res.status}`);
  }
  return (await res.json()) as Report;
}

export function useAdminReports(status: ReportStatus | "" = "", limit = 50) {
  const key = `/admin/reports?limit=${limit}${status ? `&status=${status}` : ""}`;
  return useSWR<ReportsResponse | null>(
    key,
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) return { items: [], next_cursor: "", total: 0 };
      return res.json();
    },
    { revalidateOnFocus: false, dedupingInterval: 30_000 },
  );
}

export async function fetchAdminReports(status: ReportStatus | "" = "", limit = 50): Promise<ReportsResponse> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (status) params.set("status", status);
  const res = await fetchAuth(`/admin/reports?${params}`);
  if (!res.ok) return { items: [], next_cursor: "", total: 0 };
  return res.json();
}

export async function resolveReport(id: string): Promise<void> {
  const res = await fetchAuth(`/admin/reports/${encodeURIComponent(id)}/resolve`, { method: "POST" });
  if (!res.ok) throw new Error((await res.text()) || `Falha ao resolver: ${res.status}`);
}

export async function dismissReport(id: string): Promise<void> {
  const res = await fetchAuth(`/admin/reports/${encodeURIComponent(id)}/dismiss`, { method: "POST" });
  if (!res.ok) throw new Error((await res.text()) || `Falha ao dispensar: ${res.status}`);
}

export function usePendingReportsCount() {
  return useSWR<{ count: number } | null>(
    "/admin/reports/pending-count",
    async (url: string) => {
      const res = await fetchAuth(url);
      if (!res.ok) return { count: 0 };
      return res.json();
    },
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
}

// ---------------------------------------------------------------------------
// Filtros dinâmicos (busca de valores do banco)
// ---------------------------------------------------------------------------

export function useFilters() {
  return useSWR<FiltersResponse | null>(
    "/filters",
    async (url: string) => {
      const res = await fetch(`${API_URL}${url}`, { credentials: "include" });
      if (!res.ok) return null;
      return res.json();
    },
    { revalidateOnFocus: false, dedupingInterval: 300_000 },
  );
}

export { FiltersResponse };
export type { FilterOption } from "@/lib/api-types";

// ---------------------------------------------------------------------------
// Preferência de conteúdo adulto (+18)
// ---------------------------------------------------------------------------

export function getIncludeAdultCookie(): boolean {
  if (typeof document === "undefined") return false;
  const m = document.cookie.match(/(?:^|; )include_adult=([^;]*)/);
  return m ? m[1] === "true" : false;
}

export function setIncludeAdultCookie(v: boolean): void {
  if (typeof document === "undefined") return;
  document.cookie = `include_adult=${v}; path=/; max-age=31536000; SameSite=Lax`;
}

export function useIncludeAdult() {
  const [includeAdult, setIncludeAdult] = useState<boolean>(() => getIncludeAdultCookie());
  const set = (v: boolean) => {
    setIncludeAdult(v);
    setIncludeAdultCookie(v);
  };
  return { includeAdult, setIncludeAdult: set };
}


