import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { CONTINUE_READING, seriesBySlug } from '@/lib/mock';
import { timeAgo } from '@/lib/format';
import { useLibraryStore } from '@/lib/store';
import { colors, radius, spacing } from '@/lib/theme';

interface HistoryItem {
  slug: string;
  chapter: number;
  page: number;
  pageCount: number;
  updatedAt?: number;
  fromStore: boolean;
}

export default function HistoryScreen() {
  const progress = useLibraryStore((state) => state.progress);
  const removeProgress = useLibraryStore((state) => state.removeProgress);
  const clearHistory = useLibraryStore((state) => state.clearHistory);

  const items = useMemo<HistoryItem[]>(() => {
    const merged = new Map<string, HistoryItem>();
    for (const item of CONTINUE_READING) {
      merged.set(item.slug, { ...item, fromStore: false });
    }
    for (const [slug, value] of Object.entries(progress)) {
      merged.set(slug, {
        slug,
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
  }, [progress]);

  const hasStoreItems = Object.keys(progress).length > 0;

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
          {hasStoreItems ? (
            <View style={styles.headerRow}>
              <Text style={styles.headerText}>{items.length} item(ns)</Text>
              <Pressable onPress={clearHistory} accessibilityRole="button">
                <Text style={styles.clearText}>Limpar tudo</Text>
              </Pressable>
            </View>
          ) : null}

          {items.map((item) => {
            const series = seriesBySlug(item.slug);
            if (!series) {
              return null;
            }
            const pct = Math.round((item.page / item.pageCount) * 100);
            return (
              <Pressable
                key={item.slug}
                style={styles.row}
                onPress={() =>
                  router.push(`/read/${item.slug}/${item.chapter}?page=${item.page}`)
                }
                accessibilityRole="button"
                accessibilityLabel={`Continuar ${series.title}, capítulo ${item.chapter}`}
              >
                <Image
                  source={{ uri: series.coverUrl }}
                  style={styles.cover}
                  cachePolicy="memory-disk"
                  contentFit="cover"
                />
                <View style={styles.info}>
                  <Text style={styles.title} numberOfLines={1}>
                    {series.title}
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
                    onPress={() => removeProgress(item.slug)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={`Remover ${series.title} do histórico`}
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
