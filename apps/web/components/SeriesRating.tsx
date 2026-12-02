"use client";

import { useEffect, useState } from "react";
import { LogIn } from "lucide-react";
import Link from "next/link";
import { useUserMe, getSeriesRating, rateSeries, type RatingResponse } from "@/lib/api";
import { StarRating } from "./StarRating";

export interface SeriesRatingProps {
  seriesId: string;
  avg?: number | null;
  count?: number | null;
  className?: string;
}

export function SeriesRating({
  seriesId,
  avg: avgProp = 0,
  count: countProp = 0,
  className = "",
}: SeriesRatingProps) {
  const { data: me, isLoading: meLoading } = useUserMe();
  const authenticated = !meLoading && me != null;
  const [userRating, setUserRating] = useState<number | null>(null);
  const [tempRating, setTempRating] = useState<number | null>(null);
  const [avg, setAvg] = useState(Number(avgProp || 0));
  const [count, setCount] = useState(Number(countProp || 0));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await getSeriesRating(seriesId);
        if (!cancelled && data) {
          setUserRating(data.user_rating ?? null);
          if (data.rating_avg != null) setAvg(data.rating_avg);
          if (data.rating_count != null) setCount(data.rating_count);
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [seriesId]);

  const displayValue = authenticated ? (tempRating ?? userRating ?? avg) : avg;

  async function onRate(value: number) {
    if (!authenticated) return;
    setTempRating(value);
    setError("");
    setSaving(true);
    try {
      await rateSeries(seriesId, value);
      setUserRating(value);
      const refreshed = await getSeriesRating(seriesId);
      if (refreshed) {
        if (refreshed.rating_avg != null) setAvg(refreshed.rating_avg);
        if (refreshed.rating_count != null) setCount(refreshed.rating_count);
        setUserRating(refreshed.user_rating ?? userRating);
      }
    } catch {
      setError("Não foi possível registrar sua avaliação. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={`flex flex-col items-start gap-1.5 ${className}`}>
      <div className="flex items-center gap-2">
        <StarRating
          value={displayValue}
          readonly={!authenticated}
          disabled={saving}
          onRate={onRate}
          size="md"
          ariaLabel="Avaliacao da serie"
        />
        <span className="text-sm text-muted-foreground">
          {avg.toFixed(1)} ({count} avaliacao{count !== 1 ? "s" : ""})
        </span>
      </div>
      {!authenticated && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <LogIn className="w-3 h-3" />
          <Link
            href="/auth/login"
            className="underline underline-offset-4 hover:text-primary transition-colors"
          >
            Faça login para avaliar
          </Link>
        </div>
      )}
      {error && <span className="text-xs text-destructive">{error}</span>}
    </div>
  );
}
