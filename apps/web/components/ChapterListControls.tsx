"use client";

import { useState } from "react";
import { Hash, X } from "lucide-react";
import { SortSelect } from "@/components/SortSelect";

type ChapterListControlsProps = {
  initialSort: string;
  initialSearch: string | undefined;
  onChange: (sort: string, search: string | undefined) => void;
};

export function ChapterListControls({ initialSort, initialSearch, onChange }: ChapterListControlsProps) {
  const [sort, setSort] = useState(initialSort);
  const [search, setSearch] = useState(initialSearch ?? "");

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearch(e.target.value);
    onChange(sort, e.target.value || undefined);
  };

  const handleSortChange = (nextSort: string) => {
    setSort(nextSort);
    onChange(nextSort, search || undefined);
  };

  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <div className="relative">
        <Hash className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
        <input
          name="search"
          inputMode="numeric"
          placeholder="Nº do capítulo"
          value={search}
          onChange={handleSearchChange}
          className="w-40 sm:w-48 h-9 pl-9 pr-9 text-sm border border-border rounded-lg bg-secondary/40 text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary focus:bg-card transition-colors"
        />
        {search && (
          <button
            type="button"
            onClick={() => {
              setSearch("");
              onChange(sort, undefined);
            }}
            aria-label="Limpar busca"
            className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-5 h-5 rounded-md text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
      <SortSelect sort={sort} search={search || undefined} onChange={handleSortChange} />
    </div>
  );
}
