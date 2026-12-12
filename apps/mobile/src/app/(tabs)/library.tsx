import { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { CONTINUE_READING, seriesBySlug, type MockSeries } from '@/lib/mock';
import { useLibraryStore } from '@/lib/store';
import { useApiMode } from '@/lib/useApiMode';
import {
  fetchFavorites,
  fetchFollows,
  fetchReadingHistory,
  mapReadingHistoryItem,
  type ApiHistoryEntry,
} from '@/lib/api/services';
import { formatBytes } from '@/lib/downloads';
import { SeriesCard } from '@/components/SeriesCard';
import { SectionHeader } from '@/components/SectionHeader';
import { colors, radius, spacing } from '@/lib/theme';

export default function LibraryScreen() {
  const { width } = useWindowDimensions();
  const cardWidth = Math.floor((width - spacing.lg * 2 - spacing.md * 2) / 3);
  const apiMode = useApiMode();
  const user = useLibraryStore((state) => state.user);

  const favorites = useLibraryStore((state) => state.favorites);
  const following = useLibraryStore((state) => state.following);
  const progress = useLibraryStore((state) => state.progress);
  const downloads = useLibraryStore((state) => state.downloads);
  const setFavorites = useLibraryStore((state) => state.setFavorites);
  const setFollowing = useLibraryStore((state) => state.setFollowing);

  const [apiFavorites, setApiFavorites] = useState<MockSeries[] | null>(null);
  const [apiFollowing, setApiFollowing] = useState<MockSeries[] | null>(null);
  const [apiHistory, setApiHistory] = useState<ApiHistoryEntry[] | null>(null);

  useEffect(() => {
    if (!apiMode || !user) {
      return;
    }
    let cancelled = false;
    Promise.allSettled([
      fetchFavorites(),
      fetchFollows(undefined, 50),
      fetchReadingHistory(undefined, 20),
    ]).then(([favsRes, followsRes, historyRes]) => {
      if (cancelled) {
        return;
      }
      if (favsRes.status === 'fulfilled') {
        setApiFavorites(favsRes.value);
        setFavorites(favsRes.value.map((s) => s.slug));
      }
      if (followsRes.status === 'fulfilled') {
        setApiFollowing(followsRes.value);
        setFollowing(followsRes.value.map((s) => s.slug));
      }
      if (historyRes.status === 'fulfilled') {
        setApiHistory(historyRes.value.map(mapReadingHistoryItem));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [apiMode, user, setFavorites, setFollowing]);

  const continueItems = useMemo(() => {
    if (apiMode && user && apiHistory) {
      return apiHistory.map((entry) => ({
        slug: entry.slug,
        title: entry.title,
        coverUrl: entry.coverUrl,
        chapter: entry.chapter,
        page: entry.page,
        pageCount: entry.pageCount,
      }));
    }
    const merged = new Map<
      string,
      { slug: string; title: string; coverUrl: string; chapter: number; page: number; pageCount: number }
    >();
    for (const item of CONTINUE_READING) {
      const series = seriesBySlug(item.slug);
      merged.set(item.slug, {
        ...item,
        title: series?.title ?? item.slug,
        coverUrl: series?.coverUrl ?? '',
      });
    }
    for (const [slug, value] of Object.entries(progress)) {
      const series = seriesBySlug(slug);
      merged.set(slug, {
        slug,
        title: series?.title ?? slug,
        coverUrl: series?.coverUrl ?? '',
        chapter: value.chapter,
        page: value.page,
        pageCount: value.pageCount,
      });
    }
    return [...merged.values()];
  }, [apiMode, apiHistory, progress, user]);

  const favoriteSeries = useMemo(() => {
    if (apiMode && user && apiFavorites) {
      return apiFavorites;
    }
    return favorites.flatMap((slug) => {
      const series = seriesBySlug(slug);
      return series ? [series] : [];
    });
  }, [apiFavorites, apiMode, favorites, user]);

  const followingSeries = useMemo(() => {
    if (apiMode && user && apiFollowing) {
      return apiFollowing;
    }
    return following.flatMap((slug) => {
      const series = seriesBySlug(slug);
      return series ? [series] : [];
    });
  }, [apiFollowing, apiMode, following, user]);

  const downloadItems = useMemo(
    () => Object.values(downloads).sort((a, b) => b.downloadedAt - a.downloadedAt),
    [downloads],
  );

  const groupedDownloads = useMemo(() => {
    const groups = new Map<
      string,
      { slug: string; count: number; totalBytes: number; latestAt: number }
    >();
    for (const meta of downloadItems) {
      const group = groups.get(meta.slug) ?? {
        slug: meta.slug,
        count: 0,
        totalBytes: 0,
        latestAt: 0,
      };
      group.count += 1;
      group.totalBytes += meta.totalBytes;
      group.latestAt = Math.max(group.latestAt, meta.downloadedAt);
      groups.set(meta.slug, group);
    }
    return [...groups.values()].sort((a, b) => b.latestAt - a.latestAt);
  }, [downloadItems]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <SectionHeader icon="play-circle-outline" title="Lendo agora" />
      {continueItems.map((item) => {
        const pct = item.pageCount > 0 ? Math.round((item.page / item.pageCount) * 100) : 0;
        return (
          <Pressable
            key={item.slug}
            style={styles.row}
            onPress={() => router.push(`/read/${item.slug}/${item.chapter}`)}
            accessibilityRole="button"
            accessibilityLabel={`Continuar ${item.title}`}
          >
            <Image
              source={{ uri: item.coverUrl }}
              style={styles.rowCover}
              cachePolicy="memory-disk"
              contentFit="cover"
            />
            <View style={styles.rowInfo}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {item.title}
              </Text>
              <Text style={styles.rowMeta}>
                Cap. {item.chapter} • pág. {item.page}/{item.pageCount}
              </Text>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${pct}%` }]} />
              </View>
            </View>
          </Pressable>
        );
      })}

      <SectionHeader icon="download-outline" title="Baixados" />
      {groupedDownloads.length === 0 ? (
        <Text style={styles.empty}>
          Nenhum capítulo baixado ainda. Use o ícone de download na lista de capítulos da série.
        </Text>
      ) : (
        groupedDownloads.map((group) => {
          const series = seriesBySlug(group.slug);
          const title = series?.title ?? group.slug;
          return (
            <Pressable
              key={group.slug}
              style={styles.row}
              onPress={() => router.push(`/downloads/${group.slug}`)}
              accessibilityRole="button"
              accessibilityLabel={`${title}, ${group.count} capítulos baixados`}
            >
              <Image
                source={{ uri: series?.coverUrl ?? '' }}
                style={styles.rowCover}
                cachePolicy="memory-disk"
                contentFit="cover"
              />
              <View style={styles.rowInfo}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {title}
                </Text>
                <Text style={styles.rowMeta}>
                  {group.count} {group.count === 1 ? 'capítulo' : 'capítulos'} •{' '}
                  {formatBytes(group.totalBytes)}
                </Text>
              </View>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          );
        })
      )}

      <SectionHeader icon="heart-outline" title="Favoritos" />
      {favoriteSeries.length === 0 ? (
        <Text style={styles.empty}>
          Nenhum favorito ainda. Toque em “Favoritar” na página de uma série.
        </Text>
      ) : (
        <View style={styles.grid}>
          {favoriteSeries.map((series) => (
            <SeriesCard
              key={series.id}
              series={series}
              width={cardWidth}
              style={styles.gridCard}
            />
          ))}
        </View>
      )}

      <SectionHeader icon="notifications-outline" title="Seguindo" />
      {followingSeries.length === 0 ? (
        <Text style={styles.empty}>
          Você não está seguindo nenhuma série. Toque em “Seguir” para receber novidades aqui.
        </Text>
      ) : (
        followingSeries.map((series) => (
          <Pressable
            key={series.id}
            style={styles.row}
            onPress={() => router.push(`/series/${series.slug}`)}
            accessibilityRole="button"
            accessibilityLabel={series.title}
          >
            <Image
              source={{ uri: series.coverUrl }}
              style={styles.rowCover}
              cachePolicy="memory-disk"
              contentFit="cover"
            />
            <View style={styles.rowInfo}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {series.title}
              </Text>
              <Text style={styles.rowMeta} numberOfLines={1}>
                {series.genres.join(' • ')}
              </Text>
            </View>
            <Text style={styles.chevron}>›</Text>
          </Pressable>
        ))
      )}
    </ScrollView>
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
  sectionTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },
  empty: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.md,
  },
  rowCover: {
    width: 56,
    height: 76,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceElevated,
  },
  rowInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  rowTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  rowMeta: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surfaceElevated,
    overflow: 'hidden',
    marginTop: spacing.sm,
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.primary,
  },
  chevron: {
    color: colors.textMuted,
    fontSize: 20,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  gridCard: {
    marginRight: 0,
  },
});
