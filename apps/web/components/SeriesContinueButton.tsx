"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchReadingProgress, type ReadingProgress } from "@/lib/api";
import { ButtonSkeleton } from "./ButtonSkeleton";

const btnClass =
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap h-8 min-w-[7.5rem] px-3 rounded-lg text-xs font-semibold transition-all bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm shadow-primary/25";

export default function SeriesContinueButton({ slug, seriesId }: { slug: string; seriesId: string }) {
  const [progress, setProgress] = useState<ReadingProgress | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    fetchReadingProgress(seriesId)
      .then((p) => setProgress(p))
      .catch(() => setProgress(null))
      .finally(() => setLoaded(true));
  }, [seriesId]);

  if (!loaded) return <ButtonSkeleton className="w-[7.5rem]" />;

  const href = progress?.last_chapter_id
    ? `/manga/${slug}/capitulos/${progress.last_chapter_number}`
    : null;

  if (progress && href) {
    return (
      <Link href={href} className={btnClass}>
        Continuar do cap. {progress.last_chapter_number}
      </Link>
    );
  }
  return (
    <Link href={`/manga/${slug}/capitulos/1`} className={btnClass}>
      Começar a ler
    </Link>
  );
}
