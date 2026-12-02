/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  List,
  BookOpen,
  Rows,
  Square,
  X,
} from "lucide-react";
import { recordReadingProgress, fetchReadingProgress } from "@/lib/api";
import { useReadingProgress } from "@/lib/hooks/useReadingProgress";
import ChapterComments from "@/components/ChapterComments";

export type ReaderChapter = { number: number; title: string };
export type ReaderPage = { number: number; url: string; width: number; height: number };

type Mode = "vertical" | "single";

type Props = {
  slug: string;
  seriesId: string;
  chapterId: string;
  seriesTitle: string;
  chapters: ReaderChapter[];
  chapter: ReaderChapter;
  pages: ReaderPage[];
};

const iconBtn =
  "inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:pointer-events-none disabled:opacity-30";
const segBtn =
  "inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors";

export default function Reader({ slug, seriesId, chapterId, seriesTitle, chapters, chapter, pages }: Props) {
  const router = useRouter();

  const [mode, setMode] = useState<Mode>("vertical");
  const [pageIndex, setPageIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [showTopBtn, setShowTopBtn] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  const sorted = useMemo(
    () => [...chapters].sort((a, b) => a.number - b.number),
    [chapters],
  );
  const chapterIndex = sorted.findIndex((c) => c.number === chapter.number);
  const prev = chapterIndex > 0 ? sorted[chapterIndex - 1] : null;
  const next =
    chapterIndex >= 0 && chapterIndex < sorted.length - 1 ? sorted[chapterIndex + 1] : null;
  const totalChapters = sorted.length;

  const goToChapter = (n: number) => {
    setListOpen(false);
    router.push(`/manga/${slug}/capitulos/${n}`);
  };

  // Reset state when chapter changes
  useEffect(() => {
    setPageIndex(0);
    setProgress(0);
    setShowTopBtn(false);
    window.scrollTo({ top: 0 });
  }, [chapter.number]);

  useReadingProgress({
    seriesId,
    chapterId,
    pageCount: pages.length || 1,
    currentPage,
    enabled: true,
  });

  // Vertical scroll progress
  useEffect(() => {
    if (mode !== "vertical") return;
    const onScroll = () => {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const pct = docHeight > 0 ? (scrollTop / docHeight) * 100 : 0;
      setProgress(Math.min(100, Math.max(0, pct)));
      setShowTopBtn(scrollTop > 600);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [mode, chapter.number]);

  // Keep currentPage in sync with progress for history tracking
  useEffect(() => {
    const total = pages.length || 1;
    const p = mode === "single" ? pageIndex + 1 : Math.max(1, Math.round((progress / 100) * total));
    setCurrentPage(Math.min(total, Math.max(1, p)));
  }, [mode, pageIndex, progress, pages.length]);

  // Single page progress
  useEffect(() => {
    if (mode !== "single") return;
    const total = pages.length || 1;
    setProgress(((pageIndex + 1) / total) * 100);
  }, [mode, pageIndex, pages.length]);

  // Keyboard navigation in single mode
  useEffect(() => {
    if (mode !== "single") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") setPageIndex((p) => Math.min(pages.length - 1, p + 1));
      if (e.key === "ArrowLeft") setPageIndex((p) => Math.max(0, p - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, pages.length]);

  // Close the chapter list on Escape
  useEffect(() => {
    if (!listOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setListOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [listOpen]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top bar */}
      <header className="sticky top-16 z-40 border-b border-border bg-background/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-3 py-2">
          <button
            type="button"
            onClick={() => window.history.back()}
            aria-label="Voltar para página anterior"
            className={iconBtn}
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <Link href={`/manga/${slug}`} aria-label="Voltar para a obra" className={iconBtn}>
            <BookOpen className="h-5 w-5" />
          </Link>

          <div className="ml-1 flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-semibold">{seriesTitle}</span>
            <span className="truncate text-xs text-muted-foreground">
              Cap. {chapter.number}
              {totalChapters > 0 ? `/${totalChapters}` : ""} · {chapter.title}
            </span>
          </div>

          <div className="hidden items-center gap-1 rounded-md border border-border bg-card p-1 sm:flex">
            <button
              type="button"
              onClick={() => setMode("vertical")}
              className={`${segBtn} ${mode === "vertical" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"}`}
            >
              <Rows className="h-3.5 w-3.5" /> Vertical
            </button>
            <button
              type="button"
              onClick={() => setMode("single")}
              className={`${segBtn} ${mode === "single" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"}`}
            >
              <Square className="h-3.5 w-3.5" /> Página
            </button>
          </div>

          <button
            type="button"
            onClick={() => setListOpen(true)}
            aria-label="Lista de capítulos"
            className={iconBtn}
          >
            <List className="h-5 w-5" />
          </button>
        </div>

        {/* Progress: chapter reading (top) + series progress (bottom dots) */}
        <div className="relative h-1.5 w-full bg-secondary">
          <div
            className="h-full bg-primary transition-[width] duration-150 ease-out"
            style={{ width: `${progress}%` }}
            role="progressbar"
            aria-label="Progresso do capítulo"
            aria-valuenow={Math.round(progress)}
            aria-valuemin={0}
            aria-valuemax={100}
          />
        </div>
        <div className="mx-auto flex max-w-5xl items-center gap-2 px-3 py-1.5">
          <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
            Obra
          </span>
          <div
            className="flex flex-1 items-center gap-1"
            role="progressbar"
            aria-label="Progresso na obra"
            aria-valuenow={chapterIndex + 1}
            aria-valuemin={1}
            aria-valuemax={Math.max(1, totalChapters)}
          >
            {sorted.map((c, i) => {
              const state =
                i < chapterIndex ? "done" : i === chapterIndex ? "current" : "todo";
              return (
                <button
                  key={c.number}
                  type="button"
                  onClick={() => goToChapter(c.number)}
                  aria-label={`Ir para capítulo ${c.number}`}
                  className={`h-1 flex-1 rounded-full transition ${
                    state === "current"
                      ? "bg-primary"
                      : state === "done"
                        ? "bg-primary/50"
                        : "bg-muted hover:bg-muted-foreground/40"
                  }`}
                />
              );
            })}
          </div>
          <span className="tabular-nums text-[11px] text-muted-foreground">
            {chapterIndex + 1}/{totalChapters}
          </span>
        </div>
      </header>

      {/* Reader content */}
      <main className="mx-auto max-w-3xl px-2 pb-28 pt-4 sm:px-4 sm:pb-10">
        {pages.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border px-6 py-16 text-center text-sm text-muted-foreground">
            Este capítulo não tem páginas disponíveis.
          </div>
        ) : mode === "vertical" ? (
          <div className="flex flex-col">
            {pages.map((p, i) => (
              <img
                key={p.number}
                src={p.url}
                alt={`Página ${i + 1}`}
                width={p.width || 800}
                height={p.height || 1216}
                loading={i === 0 ? "eager" : "lazy"}
                className="block h-auto w-full"
              />
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center">
            <img
              src={pages[pageIndex]?.url}
              alt={`Página ${pageIndex + 1}`}
              width={pages[pageIndex]?.width || 800}
              height={pages[pageIndex]?.height || 1216}
              className="h-auto max-h-[calc(100vh-10rem)] w-auto bg-card"
            />
            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                className={iconBtn}
                disabled={pageIndex === 0}
                onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                aria-label="Página anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-sm tabular-nums text-muted-foreground">
                {pageIndex + 1} / {pages.length}
              </span>
              <button
                type="button"
                className={iconBtn}
                disabled={pageIndex === pages.length - 1}
                onClick={() => setPageIndex((p) => Math.min(pages.length - 1, p + 1))}
                aria-label="Próxima página"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Bottom chapter nav */}
        <nav className="mt-10 flex items-center justify-between gap-2 border-t border-border pt-6">
          <button
            type="button"
            className={btnSecondary}
            disabled={!prev}
            onClick={() => prev && goToChapter(prev.number)}
          >
            <ChevronLeft className="mr-1 h-4 w-4" />
            <span className="hidden sm:inline">Anterior</span>
            {prev && (
              <span className="ml-1 hidden text-xs opacity-70 md:inline">· Cap. {prev.number}</span>
            )}
          </button>
          <Link href={`/manga/${slug}`} className={btnGhost}>
            Lista da obra
          </Link>
          <button
            type="button"
            className={btnSecondary}
            disabled={!next}
            onClick={() => next && goToChapter(next.number)}
          >
            {next && (
              <span className="ml-1 hidden text-xs opacity-80 md:inline">· Cap. {next.number}</span>
            )}
            <span className="hidden sm:inline">Próximo</span>
            <ChevronRight className="ml-1 h-4 w-4" />
          </button>
        </nav>
        <ChapterComments chapterId={chapterId} />
      </main>

      {/* Floating: back to top */}
      {showTopBtn && mode === "vertical" && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          className="fixed bottom-20 right-4 z-40 inline-flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg sm:bottom-6 sm:right-6 sm:h-12 sm:w-12"
          aria-label="Voltar ao topo"
        >
          <ArrowUp className="h-5 w-5" />
        </button>
      )}

      {/* Floating bottom action bar (mobile) */}
      <div
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur-md sm:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div className="flex items-center gap-2 px-3 py-2">
          <button
            type="button"
            className={`${btnSecondary} flex-1`}
            disabled={!prev}
            onClick={() => prev && goToChapter(prev.number)}
            aria-label="Capítulo anterior"
          >
            <ChevronLeft className="h-4 w-4" />
            <span className="ml-1 text-xs">Cap. {prev?.number ?? "—"}</span>
          </button>

          <div className="flex items-center gap-1 rounded-md border border-border bg-card p-1">
            <button
              type="button"
              onClick={() => setMode("vertical")}
              className={`${segBtn} ${mode === "vertical" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
              aria-label="Modo vertical"
            >
              <Rows className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setMode("single")}
              className={`${segBtn} ${mode === "single" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
              aria-label="Modo página"
            >
              <Square className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            className={`${btnSecondary} flex-1`}
            disabled={!next}
            onClick={() => next && goToChapter(next.number)}
            aria-label="Próximo capítulo"
          >
            <span className="mr-1 text-xs">Cap. {next?.number ?? "—"}</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {listOpen && (
        <ChapterListSheet
          chapters={sorted}
          currentChapter={chapter.number}
          onSelect={goToChapter}
          onClose={() => setListOpen(false)}
        />
      )}
    </div>
  );
}

const btnSecondary =
  "inline-flex h-9 items-center justify-center gap-1 rounded-lg border border-border bg-secondary px-3 text-sm font-medium text-foreground transition-colors hover:bg-secondary/70 disabled:pointer-events-none disabled:opacity-30";
const btnGhost =
  "inline-flex h-9 items-center justify-center rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground";

function ChapterListSheet({
  chapters,
  currentChapter,
  onSelect,
  onClose,
}: {
  chapters: ReaderChapter[];
  currentChapter: number;
  onSelect: (n: number) => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Capítulos"
        className="relative flex h-full w-80 max-w-[85vw] flex-col border-l border-border bg-card shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">Capítulos</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className={iconBtn}>
            <X className="h-5 w-5" />
          </button>
        </header>
        <ul className="mt-2 flex-1 overflow-y-auto p-2">
          {chapters.map((c) => {
            const active = c.number === currentChapter;
            return (
              <li key={c.number}>
                <button
                  type="button"
                  onClick={() => onSelect(c.number)}
                  className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-sm transition ${
                    active
                      ? "bg-primary text-primary-foreground"
                      : "text-foreground hover:bg-muted"
                  }`}
                >
                  <span className="font-medium">Cap. {c.number}</span>
                  <span
                    className={`truncate pl-3 text-xs ${active ? "opacity-90" : "text-muted-foreground"}`}
                  >
                    {c.title}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>
    </div>
  );
}