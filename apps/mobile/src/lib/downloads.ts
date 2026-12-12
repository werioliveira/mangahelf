import { Directory, File, Paths } from 'expo-file-system';
import { pagesOf } from './mock';

export interface DownloadedChapterMeta {
  slug: string;
  chapter: number;
  pageCount: number;
  totalBytes: number;
  downloadedAt: number;
}

export function chapterDirectory(slug: string, chapter: number): Directory {
  return new Directory(Paths.document, 'chapters', slug, String(chapter));
}

export function pageFile(slug: string, chapter: number, page: number): File {
  return new File(Paths.document, 'chapters', slug, String(chapter), `${page}.jpg`);
}

export function localPageUri(slug: string, chapter: number, page: number): string {
  return pageFile(slug, chapter, page).uri;
}

export function hasLocalChapter(slug: string, chapter: number, pageCount: number): boolean {
  if (pageCount <= 0) {
    return false;
  }
  for (let page = 1; page <= pageCount; page += 1) {
    if (!pageFile(slug, chapter, page).exists) {
      return false;
    }
  }
  return true;
}

const CONCURRENCY = 3;

async function downloadPages(
  slug: string,
  chapter: number,
  pages: { number: number; url: string }[],
  onProgress?: (done: number, total: number) => void,
): Promise<DownloadedChapterMeta> {
  const directory = chapterDirectory(slug, chapter);
  if (!directory.exists) {
    directory.create({ intermediates: true });
  }

  const queue = [...pages];
  let done = 0;
  let totalBytes = 0;

  async function worker() {
    let current = queue.shift();
    while (current) {
      const target = pageFile(slug, chapter, current.number);
      if (!target.exists) {
        await File.downloadFileAsync(current.url, target, { idempotent: true });
      }
      totalBytes += target.size ?? 0;
      done += 1;
      onProgress?.(done, pages.length);
      current = queue.shift();
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));

  return {
    slug,
    chapter,
    pageCount: pages.length,
    totalBytes,
    downloadedAt: Date.now(),
  };
}

export async function downloadChapter(
  slug: string,
  chapter: number,
  pageCount: number,
  onProgress?: (done: number, total: number) => void,
): Promise<DownloadedChapterMeta> {
  return downloadPages(slug, chapter, pagesOf(slug, chapter, pageCount), onProgress);
}

// Baixa um capítulo a partir das URLs reais das páginas (API).
export async function downloadChapterFromUrls(
  slug: string,
  chapter: number,
  urls: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<DownloadedChapterMeta> {
  const pages = urls.map((url, index) => ({ number: index + 1, url }));
  return downloadPages(slug, chapter, pages, onProgress);
}

export function deleteDownloadedChapter(slug: string, chapter: number): void {
  const directory = chapterDirectory(slug, chapter);
  if (directory.exists) {
    directory.delete();
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
