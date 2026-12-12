import { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  PAGE_HEIGHT,
  PAGE_WIDTH,
  chapterOf,
  pagesOf,
  seriesBySlug,
  type MockPage,
} from '@/lib/mock';
import { chapterKey, useLibraryStore } from '@/lib/store';
import { localPageUri } from '@/lib/downloads';
import { useApiMode } from '@/lib/useApiMode';
import {
  fetchChapterPages,
  fetchChapters,
  fetchSeriesBySlug,
  putReadingProgress,
} from '@/lib/api/services';
import { colors, spacing } from '@/lib/theme';

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? '';
  }
  return value ?? '';
}

const PRELOAD_AHEAD = 3;

export default function ReaderScreen() {
  const params = useLocalSearchParams<{ slug: string; number: string; page?: string }>();
  const slug = firstParam(params.slug);
  const chapterNumber = Number.parseInt(firstParam(params.number), 10) || 1;
  const initialPage = Number.parseInt(firstParam(params.page), 10) || 1;

  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const [currentPage, setCurrentPage] = useState(initialPage);

  const setProgress = useLibraryStore((state) => state.setProgress);
  const markRead = useLibraryStore((state) => state.markRead);
  const readerMode = useLibraryStore((state) => state.readerMode);
  const setReaderMode = useLibraryStore((state) => state.setReaderMode);
  const downloads = useLibraryStore((state) => state.downloads);
  const user = useLibraryStore((state) => state.user);
  const apiMode = useApiMode();

  const mockSeries = seriesBySlug(slug);
  const mockChapter = mockSeries ? chapterOf(mockSeries, chapterNumber) : undefined;

  const downloadMeta = downloads[chapterKey(slug, chapterNumber)];

  const [apiState, setApiState] = useState<{
    title: string;
    seriesId: string;
    chapterId: string;
    pages: MockPage[];
  } | null>(null);
  const [apiSettled, setApiSettled] = useState(false);
  const apiDone = !apiMode || Boolean(downloadMeta) || apiState !== null || apiSettled;

  useEffect(() => {
    if (!apiMode || downloadMeta) {
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const loadedSeries = await fetchSeriesBySlug(slug);
        const loadedChapters = await fetchChapters(loadedSeries.id, loadedSeries.slug);
        const loadedChapter = loadedChapters.find((c) => c.number === chapterNumber);
        if (!loadedChapter || cancelled) {
          return;
        }
        const loadedPages = await fetchChapterPages(loadedChapter.id, {
          w: 1080,
          format: 'webp',
        });
        if (!cancelled) {
          setApiState({
            title: loadedSeries.title,
            seriesId: loadedSeries.id,
            chapterId: loadedChapter.id,
            pages: loadedPages,
          });
        }
      } catch {
        // Sem rede/API: cai no estado não encontrado (ou offline se baixado).
      } finally {
        if (!cancelled) {
          setApiSettled(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apiMode, slug, chapterNumber, downloadMeta]);

  const seriesTitle = apiState?.title ?? mockSeries?.title ?? slug;
  const hasChapter = apiMode
    ? Boolean(apiState || downloadMeta)
    : Boolean(mockSeries && mockChapter);

  const pages = useMemo<MockPage[]>(() => {
    if (apiMode) {
      if (downloadMeta) {
        return Array.from({ length: downloadMeta.pageCount }, (_, i) => ({
          number: i + 1,
          url: localPageUri(slug, chapterNumber, i + 1),
          width: PAGE_WIDTH,
          height: PAGE_HEIGHT,
        }));
      }
      const remote = apiState?.pages ?? [];
      return remote;
    }
    if (!mockChapter) {
      return [];
    }
    const remote = pagesOf(slug, chapterNumber, mockChapter.pageCount);
    if (!downloadMeta) {
      return remote;
    }
    return remote.map((page) => ({
      ...page,
      url: localPageUri(slug, chapterNumber, page.number),
    }));
  }, [apiMode, apiState, mockChapter, chapterNumber, downloadMeta, slug]);

  const pageHeight = Math.round((screenWidth * PAGE_HEIGHT) / PAGE_WIDTH);
  const paged = readerMode === 'paged';
  const initialIndex = Math.min(
    Math.max(initialPage - 1, 0),
    Math.max(pages.length - 1, 0),
  );

  useEffect(() => {
    const toPreload = pages
      .slice(currentPage, currentPage + PRELOAD_AHEAD)
      .map((page) => page.url);
    if (toPreload.length > 0) {
      void Image.prefetch(toPreload);
    }
  }, [currentPage, pages]);

  const handleViewableItemsChanged = ({
    viewableItems,
  }: {
    viewableItems: { index: number | null }[];
  }) => {
    const first = viewableItems[0];
    if (!first || first.index == null) {
      return;
    }
    const page = first.index + 1;
    setCurrentPage(page);
    if (pages.length > 0) {
        setProgress(slug, {
          chapter: chapterNumber,
          page,
          pageCount: pages.length,
          updatedAt: Date.now(),
        });
      if (apiMode && user && apiState) {
        void putReadingProgress({
          seriesId: apiState.seriesId,
          chapterId: apiState.chapterId,
          page,
          pageCount: pages.length,
          clientTs: Date.now(),
        }).catch(() => {});
      }
      if (page >= pages.length) {
        markRead(slug, chapterNumber);
      }
    }
  };

  if (apiMode && !apiDone && !downloadMeta) {
    return (
      <View style={[styles.notFound, { paddingTop: insets.top + spacing.lg }]}>
        <Text style={styles.notFoundText}>Carregando capítulo…</Text>
      </View>
    );
  }

  if (!hasChapter) {
    return (
      <View style={[styles.notFound, { paddingTop: insets.top + spacing.lg }]}>
        <Text style={styles.notFoundText}>Capítulo não encontrado.</Text>
        <Pressable
          style={styles.backButton}
          onPress={() => router.back()}
          accessibilityRole="button"
        >
          <Text style={styles.backButtonText}>Voltar</Text>
        </Pressable>
      </View>
    );
  }

  const progressPct = pages.length > 0 ? Math.round((currentPage / pages.length) * 100) : 0;

  return (
    <View style={styles.screen}>
      <View style={[styles.topBar, { paddingTop: insets.top + spacing.sm }]}>
        <Pressable
          style={styles.backLink}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Voltar"
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
          <Text style={styles.backLinkText}>Voltar</Text>
        </Pressable>
        <Text style={styles.topTitle} numberOfLines={1}>
          {seriesTitle} — Cap. {chapterNumber}
        </Text>
        <Pressable
          onPress={() => setReaderMode(paged ? 'vertical' : 'paged')}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={paged ? 'Modo vertical' : 'Modo paginado'}
        >
          <Ionicons
            name={paged ? 'swap-vertical-outline' : 'swap-horizontal-outline'}
            size={21}
            color={colors.text}
          />
        </Pressable>
        <Text style={styles.pageCounter}>
          {currentPage}/{pages.length}
        </Text>
      </View>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
      </View>
      <FlashList
        style={{ flex: 1 }}
        data={pages}
        keyExtractor={(page) => String(page.number)}
        horizontal={paged}
        pagingEnabled={paged}
        initialScrollIndex={initialIndex}
        renderItem={({ item }) => (
          <Image
            source={{ uri: item.url }}
            style={
              paged
                ? { width: screenWidth, height: '100%' }
                : { width: screenWidth, height: pageHeight }
            }
            contentFit={paged ? 'contain' : 'cover'}
            cachePolicy="memory-disk"
            recyclingKey={`${slug}-${chapterNumber}-${item.number}`}
            accessible={false}
          />
        )}
        viewabilityConfig={{ itemVisiblePercentThreshold: 50 }}
        onViewableItemsChanged={handleViewableItemsChanged}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#000000',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.background,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
  },
  backLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: spacing.xs,
  },
  backLinkText: {
    color: colors.text,
    fontSize: 16,
    fontWeight: '600',
  },
  topTitle: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  pageCounter: {
    color: colors.textMuted,
    fontSize: 13,
    fontWeight: '600',
    minWidth: 52,
    textAlign: 'right',
  },
  progressTrack: {
    height: 3,
    backgroundColor: colors.surfaceElevated,
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary,
  },
  notFound: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notFoundText: {
    color: colors.textMuted,
    fontSize: 15,
  },
  backButton: {
    backgroundColor: colors.primary,
    borderRadius: 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    marginTop: spacing.md,
  },
  backButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
});
