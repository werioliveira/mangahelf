"use client";

import { Heart } from "lucide-react";
import { addFavorite, removeFavorite, useFavorites } from "@/lib/api";

export function FavoriteButton({ seriesId }: { seriesId: string }) {
  const { data: favorites, mutate } = useFavorites();
  const isFav = favorites?.some((s) => s.id === seriesId) ?? false;

  async function toggle() {
    if (isFav) {
      await removeFavorite(seriesId);
    } else {
      await addFavorite(seriesId);
    }
    mutate();
  }

  return (
    <button
      onClick={toggle}
      aria-pressed={isFav}
      aria-label={isFav ? "Remover dos favoritos" : "Adicionar aos favoritos"}
      className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
        isFav ? "bg-red-900/90 text-white hover:bg-red-600" : "bg-secondary text-foreground hover:bg-secondary/80"
      }`}
    >
      <Heart className="w-4 h-4 fill-current" />
      {isFav ? "Favoritado" : "Favoritar"}
    </button>
  );
}
