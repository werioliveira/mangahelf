"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { coverUrl, fetchReadingHistory, removeReadingHistory, clearReadingHistory, type ReadingHistoryItem } from "@/lib/api";

function formatRelative(date: string): string {
  const then = new Date(date).getTime();
  if (Number.isNaN(then)) return "";
  const diff = Date.now() - then;
  const min = Math.floor(diff / 60000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `há ${days} d`;
  return new Date(date).toLocaleDateString("pt-BR");
}

export default function HistoricoPage() {
  const [items, setItems] = useState<ReadingHistoryItem[]>([]);
  const [cursor, setCursor] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (c?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchReadingHistory(c, 20);
      setItems((prev) => (c ? [...prev, ...res.items] : res.items));
      setCursor(res.next_cursor);
    } catch (e) {
      setError("Erro ao carregar histórico");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleRemove = async (seriesId: string) => {
    try {
      await removeReadingHistory(seriesId);
      setItems((prev) => prev.filter((i) => i.series_id !== seriesId));
    } catch {}
  };

  const handleClear = async () => {
    if (!confirm("Limpar todo o histórico de leitura?")) return;
    try {
      await clearReadingHistory();
      setItems([]);
      setCursor("");
    } catch {}
  };

  return (
    <section className="relative py-8 md:py-12">
      <div className="max-w-[1400px] mx-auto px-6">
        <div className="flex items-center justify-between mb-6">
          <h1 className="font-heading text-2xl md:text-3xl font-black text-foreground">Histórico de leitura</h1>
          {items.length > 0 && (
            <button onClick={handleClear} className="text-sm text-muted-foreground hover:text-foreground">
              Limpar histórico
            </button>
          )}
        </div>

        {loading && items.length === 0 ? (
          <div className="flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="bg-card border border-border rounded-xl overflow-hidden flex flex-col shrink-0 w-44 sm:w-52 snap-start">
                <div className="relative aspect-cover bg-secondary animate-pulse" />
                <div className="p-3 flex-1 flex flex-col gap-2">
                  <div className="h-4 w-3/4 bg-secondary animate-pulse rounded" />
                  <div className="h-3 w-full bg-secondary animate-pulse rounded" />
                  <div className="h-1 w-full bg-secondary animate-pulse rounded" />
                  <div className="flex items-center justify-between mt-auto pt-1">
                    <div className="h-3 w-24 bg-secondary animate-pulse rounded" />
                    <div className="h-5 w-12 bg-secondary animate-pulse rounded" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="p-8 text-red-400">{error}</div>
        ) : items.length === 0 ? (
          <div className="bg-card border border-border rounded-xl p-10 text-center">
            <p className="text-sm text-muted-foreground">Você ainda não começou nenhuma leitura</p>
          </div>
        ) : (
          <>
            <div className="flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory">
              {items.map((h) => {
                const cover = coverUrl(h.cover_storage_key);
                return (
                  <div key={h.series_id} className="bg-card border border-border rounded-xl overflow-hidden flex flex-col shrink-0 w-44 sm:w-52 snap-start">
                    <Link href={`/manga/${h.series_slug}/capitulos/${h.last_chapter.number}`} className="block">
                      <div className="relative aspect-cover bg-secondary">
                        {cover ? <Image src={cover} alt={h.series_title} fill sizes="208px" className="object-cover" /> : null}
                      </div>
                    </Link>
                    <div className="p-3 flex-1 flex flex-col gap-2">
                      <Link href={`/manga/${h.series_slug}/capitulos/${h.last_chapter.number}`} className="font-semibold text-sm text-foreground truncate">
                        {h.series_title}
                      </Link>
                      <p className="text-xs text-muted-foreground">
                        Cap. {h.last_chapter.number} · pág. {h.page}/{h.page_count || "?"} · {formatRelative(h.updated_at)}
                      </p>
                      <div className="h-1 w-full rounded-full bg-secondary overflow-hidden">
                        <div className="h-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, h.progress))}%` }} />
                      </div>
                      <div className="flex items-center justify-between mt-auto pt-1">
                        {h.next_chapter ? (
                          <Link href={`/manga/${h.series_slug}/capitulos/${h.next_chapter.number}`} className="text-xs text-primary hover:underline">
                            Próximo cap.
                          </Link>
                        ) : (
                          <span className="text-xs text-muted-foreground">Em dia</span>
                        )}
                        <button onClick={() => handleRemove(h.series_id)} className="text-xs text-muted-foreground hover:text-foreground">
                          Remover
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            {cursor && (
              <div className="mt-6 text-center">
                <button onClick={() => load(cursor)} disabled={loading} className="px-4 py-2 rounded-lg border border-border text-sm">
                  {loading ? "Carregando..." : "Carregar mais"}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
