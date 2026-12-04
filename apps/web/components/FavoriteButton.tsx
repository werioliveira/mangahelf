"use client";

import { Heart } from "lucide-react";
import { motion } from "motion/react";
import { spring } from "@/lib/motion";
import { addFavorite, removeFavorite, useFavorites } from "@/lib/api";
import { ButtonSkeleton } from "./ButtonSkeleton";
import { TooltipBox } from "./TooltipBox";

export function FavoriteButton({ seriesId }: { seriesId: string }) {
  const { data: favorites, mutate, isLoading } = useFavorites();
  const isFav = favorites?.some((s) => s.id === seriesId) ?? false;

  async function toggle() {
    if (isFav) {
      await removeFavorite(seriesId);
    } else {
      await addFavorite(seriesId);
    }
    mutate();
  }

  if (isLoading) {
    return <ButtonSkeleton className="h-10 w-10" />;
  }

  const label = isFav ? "Remover dos favoritos" : "Adicionar aos favoritos";

  return (
    <TooltipBox content={label} side="top" delayMs={200}>
      <motion.button
        onClick={toggle}
        whileHover={{ y: -2 }}
        whileTap={{ scale: 0.98 }}
        transition={spring}
        aria-pressed={isFav}
        aria-label={label}
        className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
          isFav
            ? "border-rose-500/40 text-rose-400 hover:bg-rose-500/10"
            : "border-border text-muted-foreground hover:bg-secondary hover:text-foreground"
        }`}
      >
        <Heart className={`h-4 w-4 ${isFav ? "fill-current" : ""}`} />
      </motion.button>
    </TooltipBox>
  );
}