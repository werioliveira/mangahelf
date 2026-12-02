"use client";

import { useState } from "react";
import { Search } from "lucide-react";
import type { Series } from "@/lib/data";
import { CoverCard } from "./CoverCard";
import { Select } from "./Select";

export function LibraryBrowser({ series }: { series: Series[] }) {
  const [q, setQ] = useState("");
  const [type, setType] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [access, setAccess] = useState<string | null>(null);

  const types = [...new Set(series.map((s) => s.type))].sort();
  const statuses = [...new Set(series.map((s) => s.status).filter(Boolean))].sort() as string[];
  const accesses = [...new Set(series.map((s) => s.access).filter(Boolean))].sort() as string[];

  const filtered = series.filter(
    (s) =>
      (!type || s.type === type) &&
      (!status || s.status === status) &&
      (!access || s.access === access) &&
      s.title.toLowerCase().includes(q.trim().toLowerCase())
  );

  return (
    <div>
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por título..." className="w-full h-10 pl-9 pr-3 bg-card border border-border rounded-xl text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring" />
        </div>
        <Select value={type} onChange={setType} placeholder="Tipo" options={types.map((t) => ({ value: t, label: t }))} />
        <Select value={status} onChange={setStatus} placeholder="Status" options={statuses.map((s) => ({ value: s, label: s }))} />
        <Select value={access} onChange={setAccess} placeholder="Acesso" options={accesses.map((a) => ({ value: a, label: a }))} />
      </div>
      {filtered.length === 0 ? (
        <div className="bg-card border border-border rounded-xl p-10 text-center">
          <p className="text-sm text-muted-foreground">Nenhum título encontrado.</p>
        </div>
      ) : (
        <div className="flex flex-wrap gap-4">
          {filtered.map((s) => (<CoverCard key={s.slug} series={s} />))}
        </div>
      )}
    </div>
  );
}
