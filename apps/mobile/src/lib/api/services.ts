import type { components } from './schema';
import { getApiBaseUrl, getApiClient } from './client';
import { clearToken, setToken } from '../auth';
import type {
  Access,
  AppNotification,
  Chapter,
  ChapterPage,
  Series,
  SeriesStatus,
  SeriesType,
} from '../types';
import { coverUrl, resolveCoverUrl, resolvePageUrl } from '../images';

type Schemas = components['schemas'];
type ApiSeries = Schemas['Series'];
type ApiChapter = Schemas['Chapter'];
type ApiPage = Schemas['PageResponse'];
type ApiSearchResult = Schemas['SearchSeriesResult'];

type FetchResult<T> = { data?: T; error?: unknown; response?: { status: number } };

async function unwrap<T>(pending: Promise<FetchResult<T>>, context: string): Promise<T> {
  const { data, error, response } = await pending;
  if (error !== undefined || data === undefined) {
    throw new Error(`${context} falhou (HTTP ${response?.status ?? 'rede/parse'})`);
  }
  return data;
}

async function expectOk(
  pending: Promise<FetchResult<unknown>>,
  context: string,
): Promise<void> {
  const { error, response } = await pending;
  if (error !== undefined) {
    throw new Error(`${context} falhou (HTTP ${response?.status ?? 'rede/parse'})`);
  }
}

function toAccess(value: string | undefined): Access {
  return value === 'vip_only' || value === 'early_access' ? value : 'public';
}

function toStatus(value: string | undefined): SeriesStatus {
  return value === 'completed' ? 'completed' : 'ongoing';
}

function toType(value: string | undefined): SeriesType {
  const type = (value ?? '').toLowerCase();
  return type === 'manhwa' || type === 'manhua' || type === 'manga' || type === 'other'
    ? type
    : 'other';
}

export function mapSeries(series: ApiSeries): Series {
  const raw = series as ApiSeries & { cover_storage_key?: string };
  return {
    id: series.id ?? series.slug ?? '',
    slug: series.slug ?? '',
    title: series.title ?? 'Sem título',
    author: '',
    status: toStatus(series.status),
    type: toType(series.type),
    genres: (series.genres ?? []).map((genre) => genre.name ?? '').filter(Boolean),
    synopsis: series.synopsis ?? '',
    coverUrl: resolveCoverUrl(series.cover_url, raw.cover_storage_key),
    coverStorageKey: raw.cover_storage_key,
    access: toAccess(series.access),
    rating: series.rating_avg ?? 0,
    chapterCount: series.chapter_count ?? 0,
    updatedAt: series.updated_at ?? series.created_at ?? '',
  };
}

export function mapSearchResult(result: ApiSearchResult): Series {
  return {
    id: result.id ?? result.slug ?? '',
    slug: result.slug ?? '',
    title: result.title ?? 'Sem título',
    author: '',
    status: toStatus(result.status),
    type: toType(result.type),
    genres: [],
    synopsis: result.synopsis ?? '',
    coverUrl: resolveCoverUrl(
      result.cover_url,
      (result as { cover_storage_key?: string }).cover_storage_key,
    ),
    access: toAccess(result.access),
    rating: result.rating ?? 0,
    chapterCount: result.chapters ?? 0,
    updatedAt: '',
  };
}

export function mapChapter(chapter: ApiChapter, seriesSlug: string): Chapter {
  return {
    id: chapter.id ?? `${seriesSlug}-${chapter.number ?? 0}`,
    seriesSlug,
    number: chapter.number ?? 0,
    title: chapter.title ?? '',
    pageCount: chapter.page_count ?? 0,
    access: toAccess(chapter.access),
    isNew: Boolean(chapter.is_new),
    publishedAt: chapter.public_at ?? chapter.created_at ?? '',
  };
}

export function mapPages(pages: ApiPage[]): ChapterPage[] {
  return pages
    .map((page, index) => {
      const storageKey = (page as { storage_key?: string }).storage_key;
      return {
        number: page.number ?? index + 1,
        url: resolvePageUrl(page.url, storageKey),
        width: page.width ?? 0,
        height: page.height ?? 0,
      };
    })
    .filter((page) => Boolean(page.url));
}

export async function fetchPublicSettings(): Promise<Schemas['Setting'][]> {
  const client = await getApiClient();
  const data = await unwrap(client.GET('/public/settings'), 'GET /public/settings');
  return data.settings ?? [];
}

export async function checkServer(url: string): Promise<boolean> {
  const response = await fetch(`${url.replace(/\/$/, '')}/public/settings`);
  if (!response.ok) {
    return false;
  }
  const data: unknown = await response.json();
  if (Array.isArray(data)) {
    return true;
  }
  return (
    typeof data === 'object' &&
    data !== null &&
    Array.isArray((data as { settings?: unknown }).settings)
  );
}

export async function fetchRanking(
  period: 'daily' | 'weekly' | 'monthly' | 'all' = 'weekly',
  limit = 10,
): Promise<Series[]> {
  const client = await getApiClient();
  const data = await unwrap(
    client.GET('/ranking', { params: { query: { period, limit } } }),
    'GET /ranking',
  );
  const results = (data as { results?: ApiSearchResult[] }).results ?? [];
  return results.map(mapSearchResult);
}

export interface SearchParams {
  q?: string;
  type?: string;
  genre?: string;
  content_genre?: string;
  genre_slugs?: string;
  status?: string;
  access?: string;
  sort?: string;
  tag?: string;
  include_adult?: boolean;
  cursor?: string;
  limit?: number;
  offset?: number;
  public_only?: boolean;
}

export interface FilterOptionData {
  value: string;
  label: string;
}

export interface FiltersData {
  genres: FilterOptionData[];
  types: FilterOptionData[];
  statuses: FilterOptionData[];
  accesses: FilterOptionData[];
  sortOptions: FilterOptionData[];
}

export async function fetchFilters(): Promise<FiltersData> {
  const client = await getApiClient();
  const data = await unwrap(client.GET('/filters'), 'GET /filters');
  const payload = data as {
    genres?: FilterOptionData[];
    types?: FilterOptionData[];
    statuses?: FilterOptionData[];
    accesses?: FilterOptionData[];
    sortOptions?: FilterOptionData[];
  };
  return {
    genres: payload.genres ?? [],
    types: payload.types ?? [],
    statuses: payload.statuses ?? [],
    accesses: payload.accesses ?? [],
    sortOptions: payload.sortOptions ?? [],
  };
}

export async function searchSeries(
  params: SearchParams,
): Promise<{ results: Series[]; nextCursor?: string; total: number }> {
  const client = await getApiClient();
  const data = await unwrap(
    // Valores dinâmicos de /filters (ex.: tipo "Manga" como está no banco)
    // não seguem os enums literais do schema gerado.
    client.GET('/search', { params: { query: params as never } }),
    'GET /search',
  );
  const payload = data as { results?: ApiSearchResult[]; next_cursor?: string; total?: number };
  const results = (payload.results ?? []).map(mapSearchResult);
  return {
    results,
    nextCursor: payload.next_cursor,
    total: payload.total ?? results.length,
  };
}

export async function fetchSeriesBySlug(slug: string): Promise<Series> {
  const client = await getApiClient();
  const data = await unwrap(
    client.GET('/series/by-slug/{slug}', { params: { path: { slug } } }),
    'GET /series/by-slug/{slug}',
  );
  return mapSeries(data as ApiSeries);
}

export async function fetchChapters(
  seriesId: string,
  seriesSlug: string,
): Promise<Chapter[]> {
  const client = await getApiClient();
  const all: ApiChapter[] = [];
  let cursor: string | undefined;
  // Modo paginado ({items, next_cursor}); binários antigos retornam array puro.
  for (let pageIndex = 0; pageIndex < 10; pageIndex += 1) {
    const data = await unwrap(
      client.GET('/chapters', {
        params: { query: { series_id: seriesId, limit: 100, cursor } },
      }),
      'GET /chapters',
    );
    const payload = data as
      | ApiChapter[]
      | { items?: ApiChapter[]; chapters?: ApiChapter[]; next_cursor?: string };
    if (Array.isArray(payload)) {
      all.push(...payload);
      break;
    }
    const items = payload.items ?? payload.chapters ?? [];
    all.push(...items);
    cursor = payload.next_cursor || undefined;
    if (!cursor || items.length === 0) {
      break;
    }
  }
  return all
    .map((chapter) => mapChapter(chapter, seriesSlug))
    .sort((a, b) => b.number - a.number);
}

export interface ChapterPagesOptions {
  variant?: 'full' | 'thumb';
  w?: number;
  format?: 'webp';
}

export async function fetchChapterPages(
  chapterId: string,
  options?: ChapterPagesOptions,
): Promise<ChapterPage[]> {
  const client = await getApiClient();
  const data = await unwrap(
    client.GET('/chapters/{id}/pages', {
      params: {
        path: { id: chapterId },
        query: { variant: options?.variant, w: options?.w, format: options?.format },
      },
    }),
    'GET /chapters/{id}/pages',
  );
  const payload = data as { pages?: ApiPage[] } | ApiPage[] | undefined;
  const pages = Array.isArray(payload) ? payload : (payload?.pages ?? []);
  return mapPages(pages);
}

export interface SeriesUpdateData {
  series: Series;
  chapters: Chapter[];
}

export interface RecentUpdatesParams {
  cursor?: string;
  limit?: number;
}

export interface RecentUpdatesResult {
  updates: SeriesUpdateData[];
  nextCursor?: string;
}

export async function fetchRecentUpdates(
  params: RecentUpdatesParams = {},
): Promise<RecentUpdatesResult> {
  const { cursor, limit = 12 } = params;
  const { results, nextCursor } = await searchSeries({ sort: 'updated', limit, cursor });
  const updates = await Promise.all(
    results.map(async (series) => ({
      series,
      chapters: await fetchChapters(series.id, series.slug)
        .then((chapters) => chapters.slice(0, 3))
        .catch(() => []),
    })),
  );
  return { updates, nextCursor };
}

export interface RecommendedSeriesData extends Series {
  reason: string;
  score: number;
}

export function mapRecommendedSeries(
  raw: Schemas['RecommendedSeries'],
): RecommendedSeriesData {
  const genres = (raw.tags ?? [])
    .filter((tag) => tag.category === 'genre')
    .map((tag) => tag.label ?? tag.slug ?? '')
    .filter(Boolean);
  return {
    id: raw.id ?? raw.slug ?? '',
    slug: raw.slug ?? '',
    title: raw.title ?? 'Sem título',
    author: '',
    status: toStatus(raw.status),
    type: toType(raw.type),
    genres,
    synopsis: raw.synopsis ?? '',
    coverUrl: resolveCoverUrl(
      raw.cover_url,
      (raw as { cover_storage_key?: string }).cover_storage_key,
    ),
    access: toAccess(raw.access),
    rating: raw.rating_avg ?? 0,
    chapterCount: raw.chapter_count ?? 0,
    updatedAt: '',
    reason: raw.reason ?? '',
    score: raw.score ?? 0,
  };
}

export async function fetchRecommendationsForUser(
  limit = 12,
  cursor?: string,
): Promise<{ items: RecommendedSeriesData[]; nextCursor?: string }> {
  const client = await getApiClient();
  const data = await unwrap(
    client.GET('/me/recommendations', { params: { query: { limit, cursor } } }),
    'GET /me/recommendations',
  );
  const payload = data as Schemas['RecommendationsResponse'];
  return {
    items: (payload.items ?? []).map(mapRecommendedSeries),
    nextCursor: payload.next_cursor || undefined,
  };
}

export async function fetchSimilarSeries(
  seriesId: string,
  limit = 12,
  cursor?: string,
): Promise<{ items: RecommendedSeriesData[]; nextCursor?: string }> {
  const client = await getApiClient();
  const data = await unwrap(
    client.GET('/recommendations', { params: { query: { series_id: seriesId, limit, cursor } } }),
    'GET /recommendations',
  );
  const payload = data as Schemas['RecommendationsResponse'];
  return {
    items: (payload.items ?? []).map(mapRecommendedSeries),
    nextCursor: payload.next_cursor || undefined,
  };
}

export async function fetchFavorites(): Promise<Series[]> {
  const client = await getApiClient();
  const data = await unwrap(client.GET('/favorites'), 'GET /favorites');
  const payload = data as ApiSeries[] | { items?: ApiSeries[]; favorites?: ApiSeries[] };
  const list = Array.isArray(payload) ? payload : (payload.items ?? payload.favorites ?? []);
  return list.map(mapSeries);
}

export async function addFavorite(seriesId: string): Promise<void> {
  const client = await getApiClient();
  await expectOk(
    client.POST('/favorites', { body: { series_id: seriesId } }),
    'POST /favorites',
  );
}

export async function removeFavorite(seriesId: string): Promise<void> {
  const client = await getApiClient();
  await expectOk(
    client.DELETE('/favorites/{series_id}', { params: { path: { series_id: seriesId } } }),
    'DELETE /favorites/{series_id}',
  );
}

function mapFollowItem(raw: unknown): Series {
  const f = (raw ?? {}) as Record<string, unknown>;
  const id = String(f.seriesId ?? f.series_id ?? f.id ?? '');
  const slug = String(f.slug ?? f.series_slug ?? '');
  const coverRaw = String(
    f.coverStorageKey ?? f.cover_storage_key ?? f.cover_url ?? f.cover ?? '',
  );
  // Backend may send full URL in coverStorageKey; resolveCoverUrl handles both.
  return {
    id,
    slug,
    title: String(f.title ?? f.series_title ?? 'Sem título'),
    author: '',
    status: toStatus(typeof f.status === 'string' ? f.status : undefined),
    type: toType(typeof f.type === 'string' ? f.type : undefined),
    genres: [],
    synopsis: '',
    coverUrl: resolveCoverUrl(coverRaw, ''),
    coverStorageKey: coverRaw,
    access: 'public',
    rating: 0,
    chapterCount: 0,
    updatedAt: typeof f.followedAt === 'string' ? f.followedAt : '',
  };
}

export async function fetchFollows(cursor?: string, limit = 10): Promise<Series[]> {
  const client = await getApiClient();
  const data = await unwrap(
    client.GET('/me/follows', { params: { query: { cursor, limit } } }),
    'GET /me/follows',
  );
  const payload = data as { items?: unknown[]; next_cursor?: string; nextCursor?: string } | unknown[];
  const items = Array.isArray(payload) ? payload : (payload.items ?? []);
  return items.map(mapFollowItem);
}

export async function followSeries(seriesId: string): Promise<void> {
  const client = await getApiClient();
  await expectOk(
    client.POST('/me/follows/{series_id}', { params: { path: { series_id: seriesId } } }),
    'POST /me/follows/{series_id}',
  );
}

export async function unfollowSeries(seriesId: string): Promise<void> {
  const client = await getApiClient();
  await expectOk(
    client.DELETE('/me/follows/{series_id}', { params: { path: { series_id: seriesId } } }),
    'DELETE /me/follows/{series_id}',
  );
}

export function mapNotification(raw: Schemas['NotificationItem']): AppNotification {
  const n = raw as Schemas['NotificationItem'] & {
    series_slug?: string;
    chapter_number?: number;
    chapter_title?: string;
    series_title?: string;
    cover_url?: string;
    cover?: string;
    created_at?: string;
    manga_id?: string;
  };
  return {
    id: n.id ?? '',
    slug: n.series_slug ?? n.manga_id ?? '',
    seriesTitle: n.series_title ?? n.title ?? '',
    coverUrl: n.cover_url ?? n.cover ?? '',
    chapterNumber: n.chapter_number ?? 0,
    chapterTitle: n.chapter_title ?? '',
    publishedAt: n.created_at ?? '',
  };
}

export async function fetchNotifications(): Promise<AppNotification[]> {
  const client = await getApiClient();
  const data = await unwrap(
    client.GET('/me/notifications', { params: { query: { limit: 50 } } }),
    'GET /me/notifications',
  );
  const payload = data as
    | Schemas['NotificationItem'][]
    | { items?: Schemas['NotificationItem'][]; notifications?: Schemas['NotificationItem'][] };
  const list = Array.isArray(payload) ? payload : (payload.items ?? payload.notifications ?? []);
  return list.map(mapNotification);
}

export async function markNotificationRead(
  notificationId: string,
  read: boolean,
): Promise<void> {
  const client = await getApiClient();
  await expectOk(
    client.PATCH('/me/notifications', { body: { notificationId, read } }),
    'PATCH /me/notifications',
  );
}

export async function markAllNotificationsRead(): Promise<void> {
  const client = await getApiClient();
  await expectOk(
    client.POST('/me/notifications/read-all'),
    'POST /me/notifications/read-all',
  );
}

export interface ReadingProgressInput {
  seriesId: string;
  chapterId: string;
  page: number;
  pageCount: number;
  clientTs: number;
}

export async function putReadingProgress(input: ReadingProgressInput): Promise<void> {
  const client = await getApiClient();
  await expectOk(
    client.PUT('/me/reading-progress', {
      body: {
        series_id: input.seriesId,
        chapter_id: input.chapterId,
        page: input.page,
        page_count: input.pageCount,
        client_ts: input.clientTs,
      },
    }),
    'PUT /me/reading-progress',
  );
}

export async function fetchChapterReads(seriesId: string): Promise<string[]> {
  const client = await getApiClient();
  const data = await unwrap(
    client.GET('/me/chapter-reads', { params: { query: { series_id: seriesId } } }),
    'GET /me/chapter-reads',
  );
  return (data as { chapter_ids?: string[] }).chapter_ids ?? [];
}

export async function fetchReadingHistory(
  cursor?: string,
  limit = 10,
): Promise<Schemas['ReadingHistoryItem'][]> {
  const client = await getApiClient();
  const data = await unwrap(
    client.GET('/me/reading-history', { params: { query: { cursor, limit } } }),
    'GET /me/reading-history',
  );
  const payload = data as { items?: Schemas['ReadingHistoryItem'][] };
  return payload.items ?? [];
}

export async function clearReadingHistory(): Promise<void> {
  const client = await getApiClient();
  await expectOk(client.DELETE('/me/reading-history'), 'DELETE /me/reading-history');
}

export async function deleteReadingHistorySeries(seriesId: string): Promise<void> {
  const client = await getApiClient();
  await expectOk(
    client.DELETE('/me/reading-history/{series_id}', {
      params: { path: { series_id: seriesId } },
    }),
    'DELETE /me/reading-history/{series_id}',
  );
}

export interface ApiHistoryEntry {
  seriesId: string;
  slug: string;
  title: string;
  coverUrl: string;
  chapter: number;
  chapterTitle: string;
  page: number;
  pageCount: number;
  progress: number;
  finished: boolean;
  updatedAt: string;
}

export function mapReadingHistoryItem(item: Schemas['ReadingHistoryItem']): ApiHistoryEntry {
  return {
    seriesId: item.series_id ?? '',
    slug: item.series_slug ?? '',
    title: item.series_title ?? 'Sem título',
    coverUrl: coverUrl(item.cover_storage_key),
    chapter: item.last_chapter?.number ?? 0,
    chapterTitle: item.last_chapter?.title ?? '',
    page: item.page ?? 1,
    pageCount: item.page_count ?? 0,
    progress: item.progress ?? 0,
    finished: Boolean(item.finished),
    updatedAt: item.updated_at ?? '',
  };
}

export async function fetchVipMe(): Promise<Schemas['VipStatus']> {
  const client = await getApiClient();
  return unwrap(client.GET('/vip/me'), 'GET /vip/me');
}

export async function fetchAuthMe(): Promise<unknown> {
  const client = await getApiClient();
  return unwrap(client.GET('/auth/me'), 'GET /auth/me');
}

export async function logout(): Promise<void> {
  const client = await getApiClient();
  await expectOk(client.POST('/auth/logout'), 'POST /auth/logout');
  await clearToken();
}

export async function fetchSessions(): Promise<Schemas['Session'][]> {
  const client = await getApiClient();
  const data = await unwrap(client.GET('/auth/sessions'), 'GET /auth/sessions');
  const payload = data as Schemas['Session'][] | { sessions?: Schemas['Session'][] };
  return Array.isArray(payload) ? payload : (payload.sessions ?? []);
}

export async function revokeSession(id: string): Promise<void> {
  const client = await getApiClient();
  await expectOk(
    client.POST('/auth/sessions/{id}/revoke', { params: { path: { id } } }),
    'POST /auth/sessions/{id}/revoke',
  );
}

export async function revokeOtherSessions(): Promise<void> {
  const client = await getApiClient();
  await expectOk(
    client.POST('/auth/sessions/revoke-others'),
    'POST /auth/sessions/revoke-others',
  );
}

export interface MobileAuthResponse {
  token: string;
  user_id?: string;
  email?: string;
}

async function mobileAuthRequest(
  path: '/auth/mobile/login' | '/auth/mobile/register',
  body: Record<string, string>,
): Promise<MobileAuthResponse> {
  const baseUrl = await getApiBaseUrl();
  const response = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Client': 'mobile' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`${path} falhou (${response.status})`);
  }
  const data = (await response.json()) as MobileAuthResponse;
  await setToken(data.token);
  return data;
}

export async function mobileLogin(email: string, password: string): Promise<MobileAuthResponse> {
  return mobileAuthRequest('/auth/mobile/login', { email, password });
}

export async function mobileRegister(
  email: string,
  password: string,
): Promise<MobileAuthResponse> {
  return mobileAuthRequest('/auth/mobile/register', { email, password });
}


