import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { seriesBySlug, type MockSeries } from '@/lib/mock';
import { chapterKey, useLibraryStore } from '@/lib/store';
import { deleteDownloadedChapter, formatBytes } from '@/lib/downloads';
import { timeAgo } from '@/lib/format';
import { useApiMode } from '@/lib/useApiMode';
import { fetchSeriesBySlug } from '@/lib/api/services';
import { colors, radius, spacing } from '@/lib/theme';

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return value[0] ?? '';
  }
  return value ?? '';
}

export default function DownloadedChaptersScreen() {
  const params = useLocalSearchParams<{ slug: string }>();
  const slug = firstParam(params.slug);

  const downloads = useLibraryStore((state) => state.downloads);
  const removeDownload = useLibraryStore((state) => state.removeDownload);
  const apiMode = useApiMode();

  const mockSeries = seriesBySlug(slug);
  const [apiSeries, setApiSeries] = useState<MockSeries | null>(null);
  const [apiSettled, setApiSettled] = useState(false);
  const apiDone = !apiMode || Boolean(mockSeries) || apiSeries !== null || apiSettled;

  useEffect(() => {
    if (!apiMode || mockSeries) {
      return;
    }
    let cancelled = false;
    fetchSeriesBySlug(slug)
      .then((loaded) => {
        if (!cancelled) {
          setApiSeries(loaded);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) {
          setApiSettled(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [apiMode, mockSeries, slug]);

  const series = mockSeries ?? apiSeries;

  const items = useMemo(
    () =>
      Object.values(downloads)
        .filter((meta) => meta.slug === slug)
        .sort((a, b) => b.downloadedAt - a.downloadedAt),
    [downloads, slug],
  );

  const totalBytes = useMemo(
    () => items.reduce((sum, meta) => sum + meta.totalBytes, 0),
    [items],
  );

  if (!series) {
    return (
      <View style={styles.notFound}>
        <Text style={styles.notFoundText}>
          {apiMode && !apiDone ? 'Carregando…' : 'Série não encontrada.'}
        </Text>
      </View>
    );
  }

  function handleDelete(chapter: number) {
    deleteDownloadedChapter(slug, chapter);
    removeDownload(slug, chapter);
  }

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={styles.content}
      data={items}
      keyExtractor={(meta) => chapterKey(meta.slug, meta.chapter)}
      ListHeaderComponent={
        <View style={styles.header}>
          <Image
            source={{ uri: series.coverUrl }}
            style={styles.cover}
            cachePolicy="memory-disk"
            contentFit="cover"
          />
          <View style={styles.headerInfo}>
            <Text style={styles.title} numberOfLines={2}>
              {series.title}
            </Text>
            <Text style={styles.headerMeta}>
              {items.length} {items.length === 1 ? 'capítulo baixado' : 'capítulos baixados'} •{' '}
              {formatBytes(totalBytes)}
            </Text>
          </View>
        </View>
      }
      ListEmptyComponent={
        <Text style={styles.empty}>Nenhum capítulo baixado desta série.</Text>
      }
      renderItem={({ item }) => (
        <Pressable
          style={styles.row}
          onPress={() => router.push(`/read/${item.slug}/${item.chapter}`)}
          accessibilityRole="button"
          accessibilityLabel={`Capítulo ${item.chapter} baixado`}
        >
          <Ionicons name="checkmark-circle" size={22} color={colors.accent} />
          <View style={styles.rowInfo}>
            <Text style={styles.rowTitle}>Cap. {item.chapter}</Text>
            <Text style={styles.rowMeta}>
              {item.pageCount} págs. • {formatBytes(item.totalBytes)} •{' '}
              {timeAgo(new Date(item.downloadedAt).toISOString())}
            </Text>
          </View>
          <Pressable
            onPress={() => handleDelete(item.chapter)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Apagar download"
          >
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
          </Pressable>
        </Pressable>
      )}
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
  },
  notFoundText: {
    color: colors.textMuted,
    fontSize: 15,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  cover: {
    width: 64,
    height: 86,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceElevated,
  },
  headerInfo: {
    flex: 1,
  },
  title: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '700',
  },
  headerMeta: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: spacing.xs,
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
  rowInfo: {
    flex: 1,
  },
  rowTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  rowMeta: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
});
