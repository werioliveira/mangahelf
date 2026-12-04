"use client";

import Link from "next/link";
import Image from "next/image";
import { Heart, Trash2 } from "lucide-react";
import { SectionHeader } from "@/components/SectionHeader";
import { coverUrl, useFavorites, removeFavorite, type Series } from "@/lib/api";

export default function FavoritesClient() {
  const { data: favorites, isLoading, mutate } = useFavorites();
  const items: Series[] = favorites ?? [];

  async function handleRemove(seriesId: string) {
    const previous = items;
    mutate((current) => (current ?? []).filter((s) => s.id !== seriesId), false);
    try {
      await removeFavorite(seriesId);
      mutate();
    } catch {
      mutate(previous, false);
      mutate();
    }
  }

  return (
    <section className="relative py-8 md:py-12">
      <div className="max-w-[1400px] mx-auto px-6">
        <SectionHeader
          icon={Heart}
          tone="destructive"
          title="MEUS FAVORITOS"
          subtitle={`${items.length} ${items.length === 1 ? "série favoritada" : "séries favoritadas"}`}
        />

        {isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="group relative">
                <div className="relative aspect-cover rounded-xl overflow-hidden ring-1 ring-white/5 bg-secondary animate-pulse" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-32 gap-4 text-center">
            <div className="w-16 h-16 rounded-2xl bg-secondary border border-border flex items-center justify-center">
              <Heart className="w-8 h-8 text-muted-foreground" />
            </div>
            <p className="text-lg font-semibold text-foreground">Nenhum favorito ainda</p>
            <p className="text-sm text-muted-foreground max-w-xs">
              Clique no ❤ em qualquer série para adicioná-la aqui.
            </p>
            <Link
              href="/"
              className="mt-2 px-6 py-2.5 bg-primary text-primary-foreground rounded-xl font-semibold text-sm hover:bg-primary/90 transition-colors"
            >
              Explorar séries
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {items.map((s) => {
              const cover = coverUrl(s.cover_storage_key);
              return (
                <div key={s.id} className="group relative">
                  <Link href={`/manga/${s.slug}`}>
                    <div className="relative aspect-cover rounded-xl overflow-hidden ring-1 ring-white/5 group-hover:ring-primary/30 transition-all bg-card">
                      {cover ? (
                        <Image
                          src={cover}
                          alt={s.title}
                          fill
                          sizes="(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 160px"
                          className="object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      ) : null}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
                      <div className="absolute bottom-0 left-0 right-0 p-3">
                        <p className="text-xs font-semibold text-white line-clamp-2 leading-tight">{s.title}</p>
                        <p className="text-[10px] text-white/50 mt-0.5">{s.type}</p>
                      </div>
                    </div>
                  </Link>
                  <button
                    onClick={() => handleRemove(s.id)}
                    aria-label="Remover dos favoritos"
                    title="Remover dos favoritos"
                    className="absolute top-2 right-2 w-7 h-7 bg-black/60 hover:bg-destructive rounded-lg flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5 text-white" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}