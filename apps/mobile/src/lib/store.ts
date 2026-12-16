import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { sqliteStorage } from './storage';
import type { DownloadedChapterMeta } from './downloads';

export interface ReadingProgress {
  chapter: number;
  page: number;
  pageCount: number;
  updatedAt?: number;
}

export interface AuthUser {
  email: string;
}

// Preferência padrão de leitura: aplicada ao abrir qualquer capítulo.
export type ReaderMode = 'webtoon' | 'ltr' | 'rtl';
export type ScaleType = 'fit' | 'stretch' | 'width' | 'height' | 'original' | 'smart';

interface LibraryState {
  user: AuthUser | null;
  favorites: string[];
  following: string[];
  readChapters: Record<string, boolean>;
  progress: Record<string, ReadingProgress>;
  readNotificationIds: string[];
  downloads: Record<string, DownloadedChapterMeta>;
  includeAdult: boolean;
  readerMode: ReaderMode;
  readerScale: ScaleType;
  login: (email: string) => void;
  logout: () => void;
  toggleFavorite: (slug: string) => void;
  toggleFollow: (slug: string) => void;
  setFavorites: (slugs: string[]) => void;
  setFollowing: (slugs: string[]) => void;
  markRead: (slug: string, chapter: number) => void;
  setProgress: (slug: string, progress: ReadingProgress) => void;
  removeProgress: (slug: string) => void;
  clearHistory: () => void;
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: (ids: string[]) => void;
  addDownload: (meta: DownloadedChapterMeta) => void;
  removeDownload: (slug: string, chapter: number) => void;
  setIncludeAdult: (value: boolean) => void;
  setReaderMode: (mode: ReaderMode) => void;
  setReaderScale: (scale: ScaleType) => void;
}

export const chapterKey = (slug: string, chapter: number): string => `${slug}:${chapter}`;

function toggle(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [value, ...list];
}

export const useLibraryStore = create<LibraryState>()(
  persist(
    (set) => ({
      user: null,
      favorites: [],
      following: [],
      readChapters: {},
      progress: {},
      readNotificationIds: [],
      downloads: {},
      includeAdult: false,
      readerMode: 'webtoon',
      readerScale: 'fit',
      login: (email) => set({ user: { email } }),
      logout: () => set({ user: null }),
      toggleFavorite: (slug) =>
        set((state) => ({ favorites: toggle(state.favorites, slug) })),
      toggleFollow: (slug) => set((state) => ({ following: toggle(state.following, slug) })),
      setFavorites: (slugs) => set({ favorites: slugs }),
      setFollowing: (slugs) => set({ following: slugs }),
      markRead: (slug, chapter) =>
        set((state) => ({
          readChapters: { ...state.readChapters, [chapterKey(slug, chapter)]: true },
        })),
      setProgress: (slug, progress) =>
        set((state) => ({ progress: { ...state.progress, [slug]: progress } })),
      removeProgress: (slug) =>
        set((state) => {
          const next = { ...state.progress };
          delete next[slug];
          return { progress: next };
        }),
      clearHistory: () => set({ progress: {} }),
      markNotificationRead: (id) =>
        set((state) =>
          state.readNotificationIds.includes(id)
            ? state
            : { readNotificationIds: [...state.readNotificationIds, id] },
        ),
      markAllNotificationsRead: (ids) =>
        set((state) => ({
          readNotificationIds: [...new Set([...state.readNotificationIds, ...ids])],
        })),
      addDownload: (meta) =>
        set((state) => ({
          downloads: { ...state.downloads, [chapterKey(meta.slug, meta.chapter)]: meta },
        })),
      removeDownload: (slug, chapter) =>
        set((state) => {
          const next = { ...state.downloads };
          delete next[chapterKey(slug, chapter)];
          return { downloads: next };
        }),
      setIncludeAdult: (value) => set({ includeAdult: value }),
      setReaderMode: (mode) => set({ readerMode: mode }),
      setReaderScale: (scale) => set({ readerScale: scale }),
    }),
    {
      name: 'mangashelf-store',
      version: 1,
      storage: createJSONStorage(() => sqliteStorage),
      partialize: (state) => ({
        user: state.user,
        favorites: state.favorites,
        following: state.following,
        readChapters: state.readChapters,
        progress: state.progress,
        readNotificationIds: state.readNotificationIds,
        downloads: state.downloads,
        includeAdult: state.includeAdult,
        readerMode: state.readerMode,
        readerScale: state.readerScale,
      }),
    },
  ),
);
