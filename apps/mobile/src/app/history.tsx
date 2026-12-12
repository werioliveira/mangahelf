import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { CONTINUE_READING, seriesBySlug } from '@/lib/mock';
import { timeAgo } from '@/lib/format';
import { useLibraryStore } from '@/lib/store';
import { useApiMode } from '@/lib/useApiMode';
import {
  clearReadingHistory as apiClearHistory,
  deleteReadingHistorySeries,
  fetchReadingHistory,
  mapReadingHistoryItem,
  type ApiHistoryEntry,
} from '@/lib/api/services';
import { colors, radius, spacing } from '@/lib/theme';

interface HistoryItem {
  slug: string;
  title: string;
  coverUrl: string;
  chapter: number;
  page: number;
  pageCount: number;
  updatedAt?: number;
  fromStore: boolean;
  seriesId?: string;
}

export default function HistoryScreen() {
  const apiMode = useApiMode();
  const user = useLibraryStore((state) => state.user);
  const progress = useLibraryStore((state) => state.progress);
  const removeProgress = useLibraryStore((state) => state.removeProgress);
  const clearHistory = useLibraryStore((state) => state.clearHistory);
  const [apiHistory, setApiHistory] = useState<ApiHistoryEntry[] | null>(null);

  useEffect(() => {
    if (!apiMode || !user) {
      return;
    }
    let cancelled = false;
    fetchReadingHistory(undefined, 50)
      .then((list) => {
        if (!cancelled) {
          setApiHistory(list.map(mapReadingHistoryItem));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setApiHistory([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [apiMode, user]);

  const items = useMemo<HistoryItem[]>(() => {
    if (apiMode && user && apiHistory) {
      return apiHistory.map((entry) => ({
        slug: entry.slug,
        title: entry.title,
        coverUrl: entry.coverUrl,
        chapter: entry.chapter,
        page: entry.page,
        pageCount: entry.pageCount,
        updatedAt: entry.updatedAt ? Date.parse(entry.updatedAt) : undefined,
        fromStore: true,
        seriesId: entry.seriesId,
      }));
    }
    const merged = new Map<string, HistoryItem>();
    for (const item of CONTINUE_READING) {
      const series = seriesBySlug(item.slug);
      merged.set(item.slug, {
        ...item,
        title: series?.title ?? item.slug,
        coverUrl: series?.coverUrl ?? '',
        fromStore: false,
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
        updatedAt: value.updatedAt,
        fromStore: true,
      });
    }
    return [...merged.values()].sort(
      (a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0),
    );
  }, [apiMode, apiHistory, progress, user]);

  const hasDeletable = items.some((item) => item.fromStore);

  function handleRemove(item: HistoryItem) {
    removeProgress(item.slug);
    if (apiMode && user) {
      setApiHistory((current) =>
        current ? current.filter((entry) => entry.slug !== item.slug) : current,
      );
      if (item.seriesId) {
        void deleteReadingHistorySeries(item.seriesId).catch(() => {});
      }
    }
  }

  function handleClearAll() {
    clearHistory();
    if (apiMode && user) {
      setApiHistory([]);
      void apiClearHistory().catch(() => {});
    }
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {items.length === 0 ? (
        <View style={styles.emptyWrap}>
          <Ionicons name="time-outline" size={44} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>Histórico vazio</Text>
          <Text style={styles.emptyText}>
            Os capítulos que você ler aparecerão aqui para continuar de onde parou.
          </Text>
        </View>
      ) : (
        <>
          {hasDeletable ? (
            <View style={styles.headerRow}>
              <Text style={styles.headerText}>{items.length} item(ns)</Text>
              <Pressable onPress={handleClearAll} accessibilityRole="button">
                <Text style={styles.clearText}>Limpar tudo</Text>
              </Pressable>
            </View>
          ) : null}

          {items.map((item) => {
            const pct = item.pageCount > 0 ? Math.round((item.page / item.pageCount) * 100) : 0;
            return (
              <Pressable
                key={item.slug}
                style={styles.row}
                onPress={() =>
                  router.push(`/read/${item.slug}/${item.chapter}?page=${item.page}`)
                }
                accessibilityRole="button"
                accessibilityLabel={`Continuar ${item.title}, capítulo ${item.chapter}`}
              >
                <Image
                  source={{ uri: item.coverUrl }}
                  style={styles.cover}
                  cachePolicy="memory-disk"
                  contentFit="cover"
                />
                <View style={styles.info}>
                  <Text style={styles.title} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={styles.meta}>
                    Cap. {item.chapter} • pág. {item.page}/{item.pageCount}
                    {item.updatedAt
                      ? ` • ${timeAgo(new Date(item.updatedAt).toISOString())}`
                      : ''}
                  </Text>
                  <View style={styles.progressTrack}>
                    <View style={[styles.progressFill, { width: `${pct}%` }]} />
                  </View>
                </View>
                {item.fromStore ? (
                  <Pressable
                    onPress={() => handleRemove(item)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Remover ${item.title} do histórico`}
                  >
                    <Ionicons name="trash-outline" size={20} color={colors.danger} />
                  </Pressable>
                ) : null}
              </Pressable>
            );
          })}
        </>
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  headerText: {
    color: colors.textMuted,
    fontSize: 13,
  },
  clearText: {
    color: colors.danger,
    fontSize: 13,
    fontWeight: '700',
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
  cover: {
    width: 48,
    height: 64,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceElevated,
  },
  info: {
    flex: 1,
  },
  title: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  meta: {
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
  emptyWrap: {
    alignItems: 'center',
    paddingTop: spacing.xl * 2,
    gap: spacing.md,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
  },
  emptyText: {
    color: colors.textMuted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    paddingHorizontal: spacing.xl,
  },
});
