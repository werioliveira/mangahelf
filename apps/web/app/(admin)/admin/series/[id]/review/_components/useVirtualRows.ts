"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * useVirtualRows virtualiza uma grade de N itens organizados em `columns` colunas.
 * Observa o scrollTop do contêiner e devolve apenas os índices de linhas visíveis
 * (com overscan), além do padding superior e da altura total.
 *
 * Mantém o custo de renderização baixo para capítulos com 300 páginas.
 */
export function useVirtualRows(opts: {
  count: number;
  columns: number;
  rowHeight: number;
  overscan?: number;
}) {
  const { count, columns, rowHeight, overscan = 2 } = opts;
  const ref = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewport, setViewport] = useState(800);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setViewport(el.clientHeight);
    const onScroll = () => setScrollTop(el.scrollTop);
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(() => setViewport(el.clientHeight));
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", onScroll);
      ro.disconnect();
    };
  }, []);

  const rowCount = Math.ceil(count / Math.max(1, columns));
  const totalHeight = rowCount * rowHeight;

  const firstVisibleRow = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
  const lastVisibleRow = Math.min(
    rowCount,
    Math.ceil((scrollTop + viewport) / rowHeight) + overscan,
  );

  const startIndex = firstVisibleRow * columns;
  const endIndex = Math.min(count, lastVisibleRow * columns);
  const padTop = firstVisibleRow * rowHeight;
  const padBottom = Math.max(0, totalHeight - (padTop + (lastVisibleRow - firstVisibleRow) * rowHeight));

  const setRef = useCallback((node: HTMLDivElement | null) => {
    ref.current = node;
  }, []);

  return { ref: setRef, startIndex, endIndex, padTop, padBottom, totalHeight, rowCount };
}