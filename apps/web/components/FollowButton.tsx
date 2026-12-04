"use client";

import { Bookmark } from "lucide-react";
import { followSeries, unfollowSeries, useFollows, type FollowItem } from "@/lib/api";
import { ButtonSkeleton } from "./ButtonSkeleton";
import { TooltipBox } from "./TooltipBox";

interface FollowButtonProps {
  seriesId: string;
  seriesTitle?: string;
  seriesSlug?: string;
  seriesCoverStorageKey?: string;
}

export function FollowButton({ seriesId, seriesTitle, seriesSlug, seriesCoverStorageKey }: FollowButtonProps) {
  const { data: follows, mutate, isLoading } = useFollows();
  const isFollowing = follows?.some((s) => s.id === seriesId) ?? false;

  async function toggle() {
    // Optimistic update for unfollow
    if (isFollowing) {
      await mutate(
        (current: FollowItem[] | null | undefined) => current?.filter((s) => s.id !== seriesId) ?? [],
        { revalidate: false }
      );
    } else if (seriesTitle && seriesSlug) {
      // Optimistic update for follow
      const newFollow: FollowItem = {
        id: seriesId,
        seriesId,
        title: seriesTitle,
        slug: seriesSlug,
        coverStorageKey: seriesCoverStorageKey ?? "",
        followedAt: new Date().toISOString(),
        lastNotifiedChapterNumber: 0,
      };
      await mutate(
        (current: FollowItem[] | null | undefined) => [newFollow, ...(current ?? [])],
        { revalidate: false }
      );
    }
    try {
      if (isFollowing) {
        await unfollowSeries(seriesId);
      } else {
        await followSeries(seriesId);
      }
      // Force revalidation using hook's mutate with revalidate: true
      await mutate(undefined, { revalidate: true });
    } catch (error) {
      console.error("FollowButton error:", error);
      // Revert on error
      await mutate();
    }
  }

  if (isLoading) {
    return <ButtonSkeleton className="h-10 w-10" />;
  }

  const label = isFollowing ? "Deixar de seguir" : "Seguir série";

  return (
    <TooltipBox content={label} side="top" delayMs={200}>
      <button
        onClick={toggle}
        aria-pressed={isFollowing}
        aria-label={label}
        className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 ${
          isFollowing
            ? "border-primary/40 text-primary hover:bg-primary/10"
            : "border-border text-muted-foreground hover:bg-secondary hover:text-foreground"
        }`}
      >
        <Bookmark className={`h-4 w-4 ${isFollowing ? "fill-current" : ""}`} />
      </button>
    </TooltipBox>
  );
}