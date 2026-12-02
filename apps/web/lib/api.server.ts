export const API_URL = process.env.NEXT_PUBLIC_API_URL || "/api";
export const API_INTERNAL_URL = process.env.API_INTERNAL_URL || "http://localhost:8080";
export const IMGPROXY_URL = process.env.IMGPROXY_BASE_URL || "http://localhost:8081";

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
  public_at: string | null;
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
  chapter_count: number;
  rating_avg?: number;
  rating_count?: number;
  created_at: string;
  updated_at: string;
};

export type ThemeSettings = {
  primary: string;
  secondary: string;
  accent: string;
};

async function fetchAuthServer(url: string, options: RequestInit = {}): Promise<Response> {
  const headers = new Headers(options.headers);
  if (url.startsWith("/admin/")) headers.set("X-MS-Admin", "1");
  const res = await fetch(`${API_INTERNAL_URL}${url}`, { ...options, headers, credentials: "include" });
  return res;
}

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetchAuthServer(path);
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
): Promise<SearchSeriesResponse> {
  const params = new URLSearchParams({ q: query, limit: String(limit), offset: String(offset) });
  if (publicOnly) params.set("public_only", "true");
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

