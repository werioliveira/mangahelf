"use client";

import { useState } from "react";
import Image from "next/image";

/** Capa que preenche o pai (que precisa ser `relative`). Mostra um placeholder se faltar ou falhar. */
export function SeriesCover({
  src,
  title,
  sizes,
  priority = false,
}: {
  src?: string | null;
  title: string;
  sizes: string;
  priority?: boolean;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        role="img"
        aria-label={`Sem capa: ${title}`}
        className="absolute inset-0 grid place-items-center bg-gradient-to-br from-primary/30 via-secondary to-background"
      >
        <span className="font-heading text-6xl font-black text-foreground/20">
          {title.charAt(0).toUpperCase()}
        </span>
      </div>
    );
  }

  return (
    <Image
      src={src}
      alt={`Capa de ${title}`}
      fill
      priority={priority}
      sizes={sizes}
      className="object-cover"
      onError={() => setFailed(true)}
    />
  );
}