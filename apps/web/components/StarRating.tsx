"use client";

import { useState, type ReactNode } from "react";
import { Star } from "lucide-react";

export type StarRatingSize = "sm" | "md" | "lg";

export interface StarRatingProps {
  value?: number;
  max?: number;
  readonly?: boolean;
  disabled?: boolean;
  onRate?: (rating: number) => void;
  size?: StarRatingSize;
  className?: string;
  ariaLabel?: string;
  showValue?: boolean;
}

const sizeClasses: Record<StarRatingSize, string> = {
  sm: "w-3.5 h-3.5",
  md: "w-4 h-4",
  lg: "w-5 h-5",
};

const filledCls = "text-amber-400 fill-amber-400";
const emptyCls = "text-muted-foreground/30 fill-muted-foreground/30";

export function StarRating({
  value = 0,
  max = 5,
  readonly = false,
  disabled = false,
  onRate,
  size = "md",
  className = "",
  ariaLabel = "Avaliacao",
  showValue = false,
}: StarRatingProps) {
  const [hover, setHover] = useState<number | null>(null);

  const interactive = Boolean(onRate) && !readonly && !disabled;
  const display = interactive ? (hover ?? value) : value;
  const filled = Math.floor(display);

  const sizeCls = sizeClasses[size];

  const stars: ReactNode[] = [];
  for (let i = 1; i <= max; i++) {
    const isFull = i <= filled;
    const starCls = isFull
      ? `${filledCls} ${sizeCls}`
      : `${emptyCls} ${sizeCls}`;

    stars.push(
      <button
        key={i}
        type="button"
        role="radio"
        aria-pressed={isFull}
        aria-label={`${ariaLabel}, ${i} de ${max} estrelas`}
        disabled={!interactive}
        onClick={() => {
          if (interactive && onRate) onRate(i);
        }}
        onMouseEnter={() => setHover(i)}
        onMouseLeave={() => setHover(null)}
        className={`p-0.5 rounded-sm transition-colors duration-150 ${starCls} hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/30 disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        <Star className={`${sizeCls} ${isFull ? filledCls : emptyCls}`} />
      </button>
    );
  }

  return (
    <div role="radiogroup" aria-label={ariaLabel} className={`inline-flex items-center gap-1 ${className}`}>
      {stars}
      {showValue && <span className="ml-1 text-xs text-muted-foreground">{display.toFixed(1)}</span>}
    </div>
  );
}
