export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";
export const IMGPROXY_URL = process.env.NEXT_PUBLIC_IMGPROXY_URL || "http://localhost:8081";

export function coverUrl(storageKey: string | null | undefined): string | null {
  if (!storageKey) return null;
  return `${IMGPROXY_URL}/insecure/plain/s3://mangashelf/${storageKey}`;
}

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

export type Chapter = {
  id: string;
  series_id: string;
  number: number;
  title: string;
  state: string;
  access: string;
  created_at: string;
};

async function fetchJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Falha ao buscar ${path}: ${res.status}`);
  }
  return res.json();
}

export async function fetchSeriesList(publicOnly = false): Promise<Series[]> {
  const params = new URLSearchParams();
  if (publicOnly) params.set("public_only", "true");
  return fetchJson<Series[]>(`/series?${params}`);
}

export async function fetchSeriesBySlug(slug: string): Promise<Series | null> {
  try {
    return await fetchJson<Series | null>(`/series/by-slug/${encodeURIComponent(slug)}`);
  } catch {
    return null;
  }
}

export async function listChaptersBySeries(seriesId: string): Promise<Chapter[]> {
  return fetchJson<Chapter[]>(`/chapters?series_id=${encodeURIComponent(seriesId)}`);
}
