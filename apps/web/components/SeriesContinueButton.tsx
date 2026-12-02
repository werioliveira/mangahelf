"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchReadingProgress, type ReadingProgress } from "@/lib/api";

export default function SeriesContinueButton({ slug, seriesId }: { slug: string; seriesId: string }) {
  const [progress, setProgress] = useState<ReadingProgress | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    fetchReadingProgress(seriesId)
      .then((p) => setProgress(p))
      .catch(() => setProgress(null))
      .finally(() => setLoaded(true));
  }, [seriesId]);

  if (!loaded) return null;

  const href = progress?.last_chapter_id
    ? `/manga/${slug}/capitulos/${progress.last_chapter_number}`
    : null;

  if (progress && href) {
    return (
      <Link href={href} className="inline-flex items-center gap-2 rounded-lg bg-primary px-6 py-2 font-medium text-white">
        Continuar do cap. {progress.last_chapter_number}
      </Link>
    );
  }
  return (
    <Link href={`/manga/${slug}/capitulos/1`} className="inline-flex items-center gap-2 rounded-lg bg-primary px-6 py-2 font-medium text-white">
      Começar a ler
    </Link>
  );
}
