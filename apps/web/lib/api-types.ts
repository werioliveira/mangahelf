export const API_URL = process.env.NEXT_PUBLIC_API_URL || "/api";
export const API_INTERNAL_URL = process.env.API_INTERNAL_URL || "http://localhost:8082";
export const S3_PUBLIC_URL = process.env.S3_PUBLIC_URL || "http://localhost:9000";

export function coverUrl(storageKey: string | null | undefined): string | null {
  if (!storageKey) return null;
  // Imagem servida via backend que decide o pipeline (imgproxy/direct/static)
  // conforme a configuração "image_pipeline" no banco de dados.
  const base = process.env.NEXT_PUBLIC_API_URL || "/api";
  return `${base}/covers?key=${encodeURIComponent(storageKey)}`;
}

export type Chapter = {
  id: string;
  series_id: string;
  number: number;
  title: string;
  state: string;
  access: string;
  created_at: string;
  public_at?: string;
  is_new?: boolean;
};

export type Page = {
  number: number;
  url: string;
  width: number;
  height: number;
  storage_key: string;
};

export type Series = {
  id: string;
  title: string;
  slug: string;
  synopsis: string;
  type: string;
  status: string;
  demography: string;
  original_language: string;
  release_year: number | null;
  access: string;
  genre: string;
  publication_status: string;
  published_at: string | null;
  public_at: string | null;
  cover_storage_key: string | null;
  group_id: string | null;
  chapter_count?: number;
  rating_avg?: number;
  rating_count?: number;
  created_at: string;
  updated_at: string;
  tags?: ContentTag[];
  genres?: Genre[];
  is_new?: boolean;
};

export type ContentTag = {
  id: string;
  slug: string;
  label: string;
  description?: string;
  category: "genre" | "content_warning" | "theme";
  color: string;
  created_at: string;
  updated_at: string;
};

export type Genre = {
  id: string;
  slug: string;
  label: string;
  color: string;
  created_at: string;
  updated_at: string;
};

export type RatingResponse = {
  rating_avg: number;
  rating_count: number;
  user_rating?: number;
};

export type ChapterRating = {
  rating_avg: number;
  rating_count: number;
  user_rating?: number;
};

export type Comment = {
  id: string;
  chapter_id: string;
  user_id: string;
  body: string;
  created_at: string;
  updated_at: string;
  user: {
    id: string;
    username: string;
    avatar_url: string | null;
  };
  like_count: number;
  user_liked: boolean;
};

export type FollowItem = {
  id: string;
  seriesId: string;
  title: string;
  slug: string;
  coverStorageKey: string;
  followedAt: string;
  lastNotifiedChapterNumber: number;
};

export type NotificationItem = {
  id: string;
  title: string;
  message: string;
  cover?: string;
  mangaId?: string;
  read: boolean;
  chapterNumber: number;
  chapterTitle: string;
  seriesId: string;
  seriesTitle: string;
  seriesSlug: string;
  createdAt: string;
  // Force recompile
  _brand: "NotificationItem";
};

export type RecommendedSeries = {
  id: string;
  title: string;
  slug: string;
  synopsis: string;
  type: string;
  status: string;
  demography: string;
  originalLanguage: string;
  releaseYear: number | null;
  access: string;
  publicationStatus: string;
  publishedAt: string | null;
  publicAt: string | null;
  coverUrl: string | null;
  groupId: string | null;
  chapterCount: number;
  ratingAvg: number;
  ratingCount: number;
  createdAt: string;
  updatedAt: string;
  reason: string;
  score: number;
  tags?: ContentTag[];
  genres?: Genre[];
  is_new?: boolean;
};

export type RecommendationsResponse = {
  items: RecommendedSeries[];
  nextCursor: string;
};

export type FilterOption = {
  value: string;
  label: string;
};

export type FiltersResponse = {
  types: FilterOption[];
  statuses: FilterOption[];
  accesses: FilterOption[];
  genres: FilterOption[];
  sortOptions: FilterOption[];
};

export type TagSuggestion = {
  slug: string;
  label: string;
  category: "genre" | "content_warning" | "theme";
  color: string;
};