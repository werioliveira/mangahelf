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
import type { Series } from '@/lib/types';
import { useLibraryStore } from '@/lib/store';
import {
  fetchFavorites,
  fetchFollows,
  fetchReadingHistory,
  fetchSeriesBySlug,
  mapReadingHistoryItem,
  type ApiHistoryEntry,
} from '@/lib/api/services';
import { formatBytes } from '@/lib/downloads';
import { SeriesCard } from '@/components/SeriesCard';
import { SectionHeader } from '@/components/SectionHeader';
import { colors, radius, spacing } from '@/lib/theme';
import { FadeInView, StaggeredList } from '@/hooks/useAnimations';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cardWidth = Math.floor((width - spacing.lg * 2 - spacing.md * 2) / 3);
  const user = useLibraryStore((state) => state.user);

  const downloads = useLibraryStore((state) => state.downloads);
  const setFavorites = useLibraryStore((state) => state.setFavorites);
  const setFollowing = useLibraryStore((state) => state.setFollowing);

  const [apiFavorites, setApiFavorites] = useState<Series[] | null>(null);
  const [apiFollowing, setApiFollowing] = useState<Series[] | null>(null);
  const [apiHistory, setApiHistory] = useState<ApiHistoryEntry[] | null>(null);
  const [downloadedSeries, setDownloadedSeries] = useState<Map<string, Series>>(new Map());

  useEffect(() => {
    if (!user) {
      return;
    }
    let cancelled = false;
    // Fetch downloaded series covers
    const downloadSlugs = [...new Set(Object.values(downloads).map((d) => d.slug))];
    const fetchDownloaded = async () => {
      const seriesMap = new Map<string, Series>();
      for (const slug of downloadSlugs) {
        try {
          const series = await fetchSeriesBySlug(slug);
          seriesMap.set(slug, series);
        } catch {
          // Ignore errors for individual series
        }
      }
      if (!cancelled) {
        setDownloadedSeries(seriesMap);
      }
    };
    fetchDownloaded();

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
  }, [user, downloads, setFavorites, setFollowing]);

  const continueItems = useMemo(() => {
    if (!user || !apiHistory) {
      return [];
    }
    return apiHistory.map((entry) => ({
      slug: entry.slug,
      title: entry.title,
      coverUrl: entry.coverUrl,
      chapter: entry.chapter,
      page: entry.page,
      pageCount: entry.pageCount,
    }));
  }, [apiHistory, user]);

  const favoriteSeries = useMemo(() => {
    if (!user || !apiFavorites) {
      return [];
    }
    return apiFavorites;
  }, [apiFavorites, user]);

  const followingSeries = useMemo(() => {
    if (!user || !apiFollowing) {
      return [];
    }
    return apiFollowing;
  }, [apiFollowing, user]);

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
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.lg }]}
    >
      <FadeInView delay={0} key="reading-header">
        <SectionHeader icon="play-circle-outline" title="Lendo agora" />
      </FadeInView>
      {continueItems.length === 0 ? (
        <FadeInView delay={50} key="reading-empty">
          <Text style={styles.empty}>
            Nenhum progresso de leitura ainda. Comece a ler uma série.
          </Text>
        </FadeInView>
      ) : (
        <FadeInView delay={50} key={continueItems.length > 0 ? 'reading-loaded' : 'reading-empty'}>
          <StaggeredList
            children={continueItems.map((item) => {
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
          />
        </FadeInView>
      )}

      <FadeInView delay={100} key="downloads-header">
        <SectionHeader icon="download-outline" title="Baixados" />
      </FadeInView>
      {groupedDownloads.length === 0 ? (
        <FadeInView delay={150} key="downloads-empty">
          <Text style={styles.empty}>
            Nenhum capítulo baixado ainda. Use o ícone de download na lista de capítulos da série.
          </Text>
        </FadeInView>
      ) : (
        <FadeInView delay={150} key={groupedDownloads.length > 0 ? 'downloads-loaded' : 'downloads-empty'}>
          <StaggeredList
            children={groupedDownloads.map((group) => {
              const series = downloadedSeries.get(group.slug);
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
            })}
          />
        </FadeInView>
      )}

      <FadeInView delay={200} key="favorites-header">
        <SectionHeader icon="heart-outline" title="Favoritos" />
      </FadeInView>
      {favoriteSeries.length === 0 ? (
        <FadeInView delay={250} key="favorites-empty">
          <Text style={styles.empty}>
            Nenhum favorito ainda. Toque em "Favoritar" na página de uma série.
          </Text>
        </FadeInView>
      ) : (
        <FadeInView delay={250} key={favoriteSeries.length > 0 ? 'favorites-loaded' : 'favorites-empty'}>
          <View style={styles.grid}>
            <StaggeredList
              children={favoriteSeries.map((series) => (
                <SeriesCard
                  key={series.id}
                  series={series}
                  width={cardWidth}
                  style={styles.gridCard}
                />
              ))}
            />
          </View>
        </FadeInView>
      )}

      <FadeInView delay={300} key="following-header">
        <SectionHeader icon="bookmark-outline" title="Seguindo" />
      </FadeInView>
      {followingSeries.length === 0 ? (
        <FadeInView delay={350} key="following-empty">
          <Text style={styles.empty}>
            Você não está seguindo nenhuma série. Toque em "Seguir" para receber novidades aqui.
          </Text>
        </FadeInView>
      ) : (
        <FadeInView delay={350} key={followingSeries.length > 0 ? 'following-loaded' : 'following-empty'}>
          <StaggeredList
            children={followingSeries.map((series) => (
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
            ))}
          />
        </FadeInView>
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
