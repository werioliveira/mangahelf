import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { rankingSeries, type MockSeries } from '@/lib/mock';
import { SectionHeader } from '@/components/SectionHeader';
import { useApiMode } from '@/lib/useApiMode';
import { fetchRanking } from '@/lib/api/services';
import { colors, radius, spacing } from '@/lib/theme';

export default function RankingScreen() {
  const apiMode = useApiMode();
  const mockRanking = useMemo(() => rankingSeries(10), []);
  const [apiRanking, setApiRanking] = useState<MockSeries[] | null>(null);
  const [apiFailed, setApiFailed] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  function retryLoad() {
    setApiRanking(null);
    setApiFailed(false);
    setApiError(null);
    setReloadKey((value) => value + 1);
  }

  useEffect(() => {
    if (!apiMode) {
      return;
    }
    let cancelled = false;
    fetchRanking('weekly', 10)
      .then((list) => {
        console.log('[ranking] OK:', list.length, 'item(ns)');
        if (!cancelled) {
          setApiRanking(list);
        }
      })
      .catch((err) => {
        console.log('[ranking] FALHOU:', err);
        if (!cancelled) {
          setApiFailed(true);
          setApiError(err instanceof Error ? err.message : String(err));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [apiMode, reloadKey]);

  const ranking = apiMode ? (apiRanking ?? []) : mockRanking;
  const loadingRanking = apiMode && apiRanking === null && !apiFailed;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <SectionHeader icon="flame" title="Top 10" subtitle="Os mais populares da semana" />

      {loadingRanking ? (
        <View style={styles.statusWrap}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.statusText}>Carregando ranking…</Text>
        </View>
      ) : null}
      {apiMode && apiFailed ? (
        <View style={styles.statusWrap}>
          <Text style={styles.statusText}>
            Não foi possível carregar o ranking. Confira sua conexão e tente novamente.
          </Text>
          {apiError ? <Text style={styles.statusText}>{apiError}</Text> : null}
          <Pressable
            style={styles.retryButton}
            onPress={retryLoad}
            accessibilityRole="button"
            accessibilityLabel="Tentar carregar novamente"
          >
            <Text style={styles.retryText}>Tentar novamente</Text>
          </Pressable>
        </View>
      ) : null}
      {apiMode && !loadingRanking && !apiFailed && ranking.length === 0 ? (
        <Text style={styles.statusText}>Nenhum título no ranking semanal.</Text>
      ) : null}

      <View style={styles.list}>
        {ranking.map((series, index) => {
          const rank = index + 1;
          return (
            <Pressable
              key={series.id}
              style={styles.row}
              onPress={() => router.push(`/series/${series.slug}`)}
              accessibilityRole="button"
              accessibilityLabel={`${rank}. ${series.title}`}
            >
              <Text style={[styles.rankNumber, rank === 1 ? styles.rankFirst : null]}>
                {rank}
              </Text>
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
                <Text style={styles.meta} numberOfLines={1}>
                  {series.type.toUpperCase()} • {series.genres.join(' • ')}
                </Text>
                <Text style={styles.meta}>{series.chapterCount} capítulos</Text>
              </View>
              <Text style={styles.rating}>★ {series.rating.toFixed(1)}</Text>
            </Pressable>
          );
        })}
      </View>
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
  heading: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '700',
  },
  subheading: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: spacing.xs,
  },
  statusWrap: {
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  statusText: {
    color: colors.textMuted,
    fontSize: 13,
    lineHeight: 18,
  },
  retryButton: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  retryText: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '700',
  },
  list: {
    gap: spacing.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.md,
  },
  rankNumber: {
    color: colors.textMuted,
    fontSize: 26,
    fontWeight: '800',
    width: 34,
    textAlign: 'center',
  },
  rankFirst: {
    color: colors.accent,
  },
  cover: {
    width: 52,
    height: 70,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceElevated,
  },
  info: {
    flex: 1,
  },
  title: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  meta: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  rating: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '700',
  },
});
