import { useMemo } from 'react';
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
import { CONTINUE_READING, seriesBySlug } from '@/lib/mock';
import { useLibraryStore } from '@/lib/store';
import { formatBytes } from '@/lib/downloads';
import { SeriesCard } from '@/components/SeriesCard';
import { SectionHeader } from '@/components/SectionHeader';
import { colors, radius, spacing } from '@/lib/theme';

export default function LibraryScreen() {
  const { width } = useWindowDimensions();
  const cardWidth = Math.floor((width - spacing.lg * 2 - spacing.md * 2) / 3);

  const favorites = useLibraryStore((state) => state.favorites);
  const following = useLibraryStore((state) => state.following);
  const progress = useLibraryStore((state) => state.progress);
  const downloads = useLibraryStore((state) => state.downloads);

  const continueItems = useMemo(() => {
    const merged = new Map<string, { slug: string; chapter: number; page: number; pageCount: number }>();
    for (const item of CONTINUE_READING) {
      merged.set(item.slug, item);
    }
    for (const [slug, value] of Object.entries(progress)) {
      merged.set(slug, { slug, ...value });
    }
    return [...merged.values()];
  }, [progress]);

  const favoriteSeries = useMemo(
    () => favorites.flatMap((slug) => {
      const series = seriesBySlug(slug);
      return series ? [series] : [];
    }),
    [favorites],
  );

  const followingSeries = useMemo(
    () => following.flatMap((slug) => {
      const series = seriesBySlug(slug);
      return series ? [series] : [];
    }),
    [following],
  );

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
        const series = seriesBySlug(item.slug);
        if (!series) {
          return null;
        }
        const pct = Math.round((item.page / item.pageCount) * 100);
        return (
          <Pressable
            key={item.slug}
            style={styles.row}
            onPress={() => router.push(`/read/${item.slug}/${item.chapter}`)}
            accessibilityRole="button"
            accessibilityLabel={`Continuar ${series.title}`}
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
          if (!series) {
            return null;
          }
          return (
            <Pressable
              key={group.slug}
              style={styles.row}
              onPress={() => router.push(`/downloads/${group.slug}`)}
              accessibilityRole="button"
              accessibilityLabel={`${series.title}, ${group.count} capítulos baixados`}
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
