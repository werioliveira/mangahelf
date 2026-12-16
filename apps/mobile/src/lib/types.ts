// Tipos de domínio do app, espelhando os contratos da API
// (docs/api-spec.yaml) já mapeados em lib/api/services.

export type Access = 'public' | 'vip_only' | 'early_access';
export type SeriesStatus = 'ongoing' | 'completed';
export type SeriesType = 'manga' | 'manhwa' | 'manhua' | 'other';

export interface Series {
  id: string;
  slug: string;
  title: string;
  author: string;
  status: SeriesStatus;
  type: SeriesType;
  genres: string[];
  synopsis: string;
  coverUrl: string;
  coverStorageKey?: string;
  access: Access;
  rating: number;
  chapterCount: number;
  updatedAt: string;
}

export interface Chapter {
  id: string;
  seriesSlug: string;
  number: number;
  title: string;
  pageCount: number;
  access: Access;
  isNew: boolean;
  publishedAt: string;
}

export interface ChapterPage {
  number: number;
  url: string;
  width: number;
  height: number;
}

export interface AppNotification {
  id: string;
  slug: string;
  seriesTitle: string;
  coverUrl: string;
  chapterNumber: number;
  chapterTitle: string;
  publishedAt: string;
}

// Dimensões padrão de página usadas como fallback de proporção no leitor
// (capítulos baixados não têm a dimensão real de cada página local).
export const PAGE_WIDTH = 900;
export const PAGE_HEIGHT = 1300;
