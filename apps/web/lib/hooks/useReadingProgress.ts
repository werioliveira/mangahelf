"use client";

import { useCallback, useEffect, useRef } from "react";
import { recordReadingProgress } from "@/lib/api";

const STORAGE_KEY = "mangashelf:reading-progress:v1";
const MAX_LOCAL = 50;

type LocalEntry = {
  series_id: string;
  chapter_id: string;
  page: number;
  page_count: number;
  updated_at: number;
};

function readLocal(): Record<string, LocalEntry> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, LocalEntry>;
  } catch {
    return {};
  }
}

function writeLocal(map: Record<string, LocalEntry>) {
  if (typeof window === "undefined") return;
  const entries = Object.values(map).sort((a, b) => b.updated_at - a.updated_at).slice(0, MAX_LOCAL);
  const trimmed: Record<string, LocalEntry> = {};
  for (const e of entries) trimmed[e.series_id] = e;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore
  }
}

export function useReadingProgress(opts: {
  seriesId: string;
  chapterId: string;
  pageCount: number;
  currentPage: number;
  enabled?: boolean;
}) {
  const { seriesId, chapterId, pageCount, currentPage, enabled = true } = opts;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSent = useRef<{ page: number; ts: number } | null>(null);

  const send = useCallback(
    (page: number) => {
      if (!enabled || !seriesId || !chapterId) return;
      const ts = Date.now();
      if (lastSent.current && lastSent.current.page === page && ts - lastSent.current.ts < 1000) return;
      lastSent.current = { page, ts };

      const entry: LocalEntry = {
        series_id: seriesId,
        chapter_id: chapterId,
        page,
        page_count: pageCount,
        updated_at: ts,
      };
      const map = readLocal();
      map[seriesId] = entry;
      writeLocal(map);

      recordReadingProgress({
        series_id: seriesId,
        chapter_id: chapterId,
        page,
        page_count: pageCount,
        client_ts: ts,
      }).catch(() => {});
    },
    [seriesId, chapterId, pageCount, enabled],
  );

  useEffect(() => {
    if (!enabled) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      send(currentPage);
    }, 1500);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [currentPage, enabled, send]);

  useEffect(() => {
    if (!enabled) return;
    const flush = () => {
      send(currentPage);
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [currentPage, enabled, send]);

  return { send };
}

export async function mergeLocalProgressOnLogin() {
  if (typeof window === "undefined") return;
  const map = readLocal();
  const entries = Object.values(map);
  for (const e of entries) {
    try {
      const { fetchReadingProgress } = await import("@/lib/api");
      const server = await fetchReadingProgress(e.series_id);
      if (!server || (server.updated_at && new Date(server.updated_at).getTime() < e.updated_at)) {
        await recordReadingProgress({
          series_id: e.series_id,
          chapter_id: e.chapter_id,
          page: e.page,
          page_count: e.page_count,
          client_ts: e.updated_at,
        });
      }
    } catch {
      // ignore
    }
  }
}

export function getLocalProgress(seriesId: string): LocalEntry | null {
  const map = readLocal();
  return map[seriesId] ?? null;
}
