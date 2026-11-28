"use client";

import { API_URL, fetchAuth } from "./api";

export const PART_SIZE_DEFAULT = 8 * 1024 * 1024;
export const MAX_PARTS_CONCURRENT = 3;
export const MAX_FILES_CONCURRENT = 2;
export const MAX_RETRIES = 3;

export type PartRange = { part: number; start: number; end: number };

export function computeParts(size: number, partSize: number): PartRange[] {
  if (size <= 0) return [];
  const ps = Math.max(1, partSize);
  const total = Math.ceil(size / ps);
  const parts: PartRange[] = [];
  for (let i = 0; i < total; i++) {
    const start = i * ps;
    const end = Math.min(size, start + ps);
    parts.push({ part: i + 1, start, end });
  }
  return parts;
}

export type UrlEntry = { part: number; url: string };

export async function createBatch(seriesId: string): Promise<string> {
  const res = await fetchAuth("/admin/batches", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ series_id: seriesId }),
  });
  if (!res.ok) throw new Error((await res.text()) || "Erro ao criar lote");
  const data = (await res.json()) as { id: string };
  return data.id;
}

export async function createItem(
  batchId: string,
  originalName: string,
  itemType: string,
  sizeBytes: number,
): Promise<{ itemId: string; uploadId: string; partSize: number; urls: UrlEntry[] }> {
  const res = await fetchAuth(`/admin/batches/${batchId}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ original_name: originalName, item_type: itemType, size_bytes: sizeBytes }),
  });
  if (!res.ok) throw new Error((await res.text()) || "Erro ao criar item");
  const data = await res.json();
  const presigned: string[] = data.presigned_urls || [];
  const urls: UrlEntry[] = presigned.map((url, i) => ({ part: i + 1, url }));
  return {
    itemId: data.item_id,
    uploadId: data.upload_id,
    partSize: data.part_size || PART_SIZE_DEFAULT,
    urls,
  };
}

export async function renewParts(batchId: string, itemId: string, parts: number[]): Promise<UrlEntry[]> {
  const res = await fetchAuth(`/admin/batches/${batchId}/items/${itemId}/parts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ parts }),
  });
  if (!res.ok) throw new Error((await res.text()) || "Erro ao renovar URLs");
  const data = await res.json();
  const map: Record<string, string> = data.urls || {};
  return Object.keys(map).map((k) => ({ part: Number(k), url: map[k] }));
}

export async function getUploadedParts(batchId: string, itemId: string): Promise<number[]> {
  const res = await fetchAuth(`/admin/batches/${batchId}/items/${itemId}/parts`, { method: "GET" });
  if (!res.ok) return [];
  const data = await res.json();
  return (data.parts || []).map((p: any) => (typeof p === "number" ? p : p.part));
}

export async function completeItem(batchId: string, itemId: string, parts: { part: number; etag: string }[]): Promise<void> {
  const res = await fetchAuth(`/admin/batches/${batchId}/items/${itemId}/complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ parts: parts.map((p) => ({ part_number: p.part, etag: p.etag })) }),
  });
  if (!res.ok && res.status !== 202) throw new Error((await res.text()) || "Erro ao concluir item");
}

export async function cancelItem(batchId: string, itemId: string): Promise<void> {
  await fetchAuth(`/admin/batches/${batchId}/items/${itemId}/cancel`, { method: "POST" });
}

export async function putPart(url: string, blob: Blob, signal?: AbortSignal): Promise<string> {
  const res = await fetch(url, { method: "PUT", body: blob, signal });
  if (!res.ok) {
    const err: any = new Error(`PUT falhou: ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const etag = res.headers.get("ETag") || res.headers.get("etag") || "";
  return etag.replace(/"/g, "");
}

export async function uploadWithRetry(
  fn: () => Promise<string>,
  retries = MAX_RETRIES,
): Promise<string> {
  let lastErr: any;
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (e: any) {
      lastErr = e;
      if (e?.status === 403) throw e; // caller handles renewal
      await new Promise((r) => setTimeout(r, 500 * (i + 1)));
    }
  }
  throw lastErr;
}

// Pool de concorrência simples
export async function runPool<T>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let index = 0;
  const runners: Promise<void>[] = [];
  const runNext = async () => {
    while (index < items.length) {
      const i = index++;
      await worker(items[i], i);
    }
  };
  for (let i = 0; i < Math.min(concurrency, items.length); i++) {
    runners.push(runNext());
  }
  await Promise.all(runners);
}
