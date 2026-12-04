"use client";

import React from "react";
import { BookOpen } from "lucide-react";
import { ChapterListControls } from "@/components/ChapterListControls";
import { ChapterList } from "@/components/ChapterList";

type ChapterListSectionProps = {
  seriesId: string;
  seriesSlug: string;
  initialSort?: string;
  initialSearch?: string | undefined;
  readChapterIds: Set<string>;
};

export function ChapterListSection({ seriesId, seriesSlug, initialSort = "desc", initialSearch, readChapterIds }: ChapterListSectionProps) {
  const [sort, setSort] = React.useState(initialSort);
  const [search, setSearch] = React.useState(initialSearch ?? "");

  return (
    <div className="bg-card rounded-2xl border border-border overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-5 border-b border-border">
        <div className="flex items-center gap-3">
          <div className="flex items-center justify-center w-9 h-9 rounded-xl bg-primary/10 border border-primary/20">
            <BookOpen className="w-4 h-4 text-primary" />
          </div>
          <div>
            <h2 className="font-heading text-lg font-black text-foreground">LISTA DE CAPÍTULOS</h2>
            <p className="text-xs text-muted-foreground">capítulos disponíveis</p>
          </div>
        </div>

        <ChapterListControls
          initialSort={sort}
          initialSearch={search || undefined}
          onChange={(nextSort, nextSearch) => {
            setSort(nextSort);
            setSearch(nextSearch || "");
          }}
        />
      </div>

      <ChapterList
        seriesId={seriesId}
        seriesSlug={seriesSlug}
        sort={sort}
        search={search || undefined}
        readChapterIds={readChapterIds}
      />
    </div>
  );
}
