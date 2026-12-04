"use client";

import { ArrowDownWideNarrow, ArrowUpWideNarrow } from "lucide-react";

type SortSelectProps = {
  sort: string;
  search: string | undefined;
  onChange: (sort: string) => void;
};

export function SortSelect({ sort, search, onChange }: SortSelectProps) {
  const isDesc = sort !== "asc";
  const Icon = isDesc ? ArrowDownWideNarrow : ArrowUpWideNarrow;

  return (
    <form action="" method="GET" className="flex items-center gap-2" onSubmit={(e) => e.preventDefault()}>
      <input type="hidden" name="search" value={search ?? ""} />
      <button
        type="button"
        onClick={() => onChange(isDesc ? "asc" : "desc")}
        title={isDesc ? "Decrescente — clique para crescente" : "Crescente — clique para decrescente"}
        aria-label={isDesc ? "Ordenar crescente" : "Ordenar decrescente"}
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground hover:text-foreground hover:border-primary/50 hover:bg-secondary transition-colors"
      >
        <Icon className="h-4 w-4" />
      </button>
    </form>
  );
}