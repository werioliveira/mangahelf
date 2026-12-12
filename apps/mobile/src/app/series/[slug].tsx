import { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import {
  chaptersOf,
  seriesBySlug,
  type MockChapter,
  type MockSeries,
} from '@/lib/mock';
import { timeAgo } from '@/lib/format';
import { chapterKey, useLibraryStore } from '@/lib/store';
import { downloadChapter, downloadChapterFromUrls } from '@/lib/downloads';
import { useApiMode } from '@/lib/useApiMode';
import {
  addFavorite,
  fetchChapterPages,
  fetchChapters,
  fetchSeriesBySlug,
  followSeries,
  removeFavorite,
  unfollowSeries,
} from '@/lib/api/services';
import { ChapterRow } from '@/components/ChapterRow';
import { colors, radius, spacing } from '@/lib/theme';

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? '';
  }
  return value ?? '';
}

export default function SeriesDetailScreen() {
  const params = useLocalSearchParams<{ slug: string }>();
  const slug = firstParam(params.slug);
  const apiMode = useApiMode();
  const user = useLibraryStore((state) => state.user);
  const mockSeries = seriesBySlug(slug);

  const favorites = useLibraryStore((state) => state.favorites);
  const following = useLibraryStore((state) => state.following);
  const readChapters = useLibraryStore((state) => state.readChapters);
  const progress = useLibraryStore((state) => state.progress);
  const toggleFavorite = useLibraryStore((state) => state.toggleFavorite);
  const toggleFollow = useLibraryStore((state) => state.toggleFollow);
  const downloads = useLibraryStore((state) => state.downloads);
  const addDownload = useLibraryStore((state) => state.addDownload);

  const [downloadingChapters, setDownloadingChapters] = useState<Record<string, boolean>>({});
  const [apiSeries, setApiSeries] = useState<MockSeries | null>(null);
  const [apiChapters, setApiChapters] = useState<MockChapter[] | null>(null);
  const [apiDone, setApiDone] = useState(false);

  useEffect(() => {
    if (!apiMode) {
      return;
    }
    let cancelled = false;
    fetchSeriesBySlug(slug)
      .then(async (loaded) => {
        if (cancelled) {
          return;
        }
        setApiSeries(loaded);
        const loadedChapters = await fetchChapters(loaded.id, loaded.slug);
        if (!cancelled) {
          setApiChapters(loadedChapters);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setApiDone(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [apiMode, slug]);

  const series = apiMode ? apiSeries : mockSeries;
  const chapters = useMemo(() => {
    if (apiMode) {
      return apiChapters ?? [];
    }
    return series ? chaptersOf(series) : [];
  }, [apiMode, apiChapters, series]);

  if (apiMode && !apiDone && !series) {
    return (
      <View style={styles.notFound}>
        <Text style={styles.notFoundText}>Carregando série…</Text>
      </View>
    );
  }

  if (!series) {
    return (
      <View style={styles.notFound}>
        <Text style={styles.notFoundText}>Série não encontrada.</Text>
      </View>
    );
  }

  const isFavorite = favorites.includes(series.slug);
  const currentSlug = series.slug;
  const currentSeries = series;
  const isFollowing = following.includes(series.slug);
  const seriesProgress = progress[series.slug];
  const statusLabel = series.status === 'ongoing' ? 'Em andamento' : 'Concluída';
  const typeLabel = series.type.toUpperCase();

  const openChapter = (chapterNumber: number) => {
    router.push(`/read/${series.slug}/${chapterNumber}`);
  };

  async function handleDownload(chapter: MockChapter) {
    const key = chapterKey(currentSlug, chapter.number);
    if (downloadingChapters[key] || downloads[key]) {
      return;
    }
    setDownloadingChapters((current) => ({ ...current, [key]: true }));
    try {
      if (apiMode) {
        const pages = await fetchChapterPages(chapter.id, { w: 1080, format: 'webp' });
        const meta = await downloadChapterFromUrls(
          currentSlug,
          chapter.number,
          pages.map((page) => page.url),
        );
        addDownload(meta);
      } else {
        const meta = await downloadChapter(currentSlug, chapter.number, chapter.pageCount);
        addDownload(meta);
      }
    } catch {
      // Falha de rede/FS: capítulo continua disponível online.
    } finally {
      setDownloadingChapters((current) => ({ ...current, [key]: false }));
    }
  }

  async function handleToggleFavorite() {
    toggleFavorite(currentSeries.slug);
    if (apiMode && user) {
      try {
        if (isFavorite) {
          await removeFavorite(currentSeries.id);
        } else {
          await addFavorite(currentSeries.id);
        }
      } catch {
        toggleFavorite(currentSeries.slug);
      }
    }
  }

  async function handleToggleFollow() {
    toggleFollow(currentSeries.slug);
    if (apiMode && user) {
      try {
        if (isFollowing) {
          await unfollowSeries(currentSeries.id);
        } else {
          await followSeries(currentSeries.id);
        }
      } catch {
        toggleFollow(currentSeries.slug);
      }
    }
  }

  const firstChapterNumber =
    chapters.length > 0 ? Math.min(...chapters.map((c) => c.number)) : 1;

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      data={chapters}
      keyExtractor={(chapter) => chapter.id}
      renderItem={({ item }) => (
        <ChapterRow
          chapter={item}
          read={Boolean(readChapters[chapterKey(series.slug, item.number)])}
          downloaded={Boolean(downloads[chapterKey(series.slug, item.number)])}
          downloading={Boolean(downloadingChapters[chapterKey(series.slug, item.number)])}
          onDownload={() => void handleDownload(item)}
          onPress={() => openChapter(item.number)}
        />
      )}
      ListHeaderComponent={
        <View>
          <View style={styles.header}>
            <Image
              source={{ uri: series.coverUrl }}
              style={styles.cover}
              cachePolicy="memory-disk"
              contentFit="cover"
            />
            <View style={styles.headerInfo}>
              <Text style={styles.title}>{series.title}</Text>
              {series.author ? (
                <Text style={styles.author}>por {series.author}</Text>
              ) : null}
              <Text style={styles.meta}>
                ★ {series.rating.toFixed(1)} • {typeLabel}
              </Text>
              <Text style={styles.meta}>
                {statusLabel} • {series.chapterCount} caps.
              </Text>
              <Text style={styles.meta}>Atualizada {timeAgo(series.updatedAt)}</Text>
              {series.access !== 'public' ? (
                <View style={styles.vipBadge}>
                  <Text style={styles.vipBadgeText}>VIP</Text>
                </View>
              ) : null}
            </View>
          </View>

          <View style={styles.genres}>
            {series.genres.map((genre) => (
              <View key={genre} style={styles.chip}>
                <Text style={styles.chipText}>{genre}</Text>
              </View>
            ))}
          </View>

          <Text style={styles.synopsis}>{series.synopsis}</Text>

          <View style={styles.actions}>
            <Pressable
              style={[styles.actionButton, isFavorite ? styles.actionButtonActive : null]}
              onPress={() => void handleToggleFavorite()}
              accessibilityRole="button"
              accessibilityState={{ selected: isFavorite }}
            >
              <Ionicons
                name={isFavorite ? 'heart' : 'heart-outline'}
                size={17}
                color="#ffffff"
              />
              <Text style={styles.actionButtonText}>
                {isFavorite ? 'Favoritado' : 'Favoritar'}
              </Text>
            </Pressable>
            <Pressable
              style={[styles.actionButton, isFollowing ? styles.actionButtonActive : null]}
              onPress={() => void handleToggleFollow()}
              accessibilityRole="button"
              accessibilityState={{ selected: isFollowing }}
            >
              <Ionicons
                name={isFollowing ? 'notifications' : 'notifications-outline'}
                size={17}
                color="#ffffff"
              />
              <Text style={styles.actionButtonText}>
                {isFollowing ? 'Seguindo' : 'Seguir'}
              </Text>
            </Pressable>
          </View>

          <Pressable
            style={styles.readButton}
            onPress={() => openChapter(seriesProgress ? seriesProgress.chapter : firstChapterNumber)}
            accessibilityRole="button"
          >
            <Ionicons name="play" size={16} color="#ffffff" />
            <Text style={styles.readButtonText}>
              {seriesProgress
                ? `Continuar: cap. ${seriesProgress.chapter}`
                : 'Ler primeiro capítulo'}
            </Text>
          </Pressable>

          <Text style={styles.sectionTitle}>Capítulos ({series.chapterCount})</Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xl,
  },
  notFound: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  notFoundText: {
    color: colors.textMuted,
    fontSize: 15,
  },
  header: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  cover: {
    width: 112,
    height: 150,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  headerInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  title: {
    color: colors.text,
    fontSize: 21,
    fontWeight: '700',
  },
  author: {
    color: colors.text,
    fontSize: 14,
    marginTop: spacing.xs,
  },
  meta: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: 3,
  },
  vipBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.vip,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    marginTop: spacing.sm,
  },
  vipBadgeText: {
    color: '#111111',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  genres: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  chip: {
    backgroundColor: colors.surfaceElevated,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  chipText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
  },
  synopsis: {
    color: colors.text,
    fontSize: 14,
    lineHeight: 21,
    marginTop: spacing.md,
  },
  actions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.lg,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
  },
  actionButtonActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  actionButtonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  readButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    marginTop: spacing.sm,
  },
  readButtonText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '700',
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
});
