import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import {
  CONTINUE_READING,
  mockNotificationsFor,
  recentUpdates,
  seriesBySlug,
} from '@/lib/mock';
import { UpdateCard } from '@/components/UpdateCard';
import { SectionHeader } from '@/components/SectionHeader';
import { Ionicons } from '@expo/vector-icons';
import { useLibraryStore } from '@/lib/store';
import { useApiMode } from '@/lib/useApiMode';
import {
  fetchNotifications,
  fetchRecentUpdates,
  fetchReadingHistory,
  mapReadingHistoryItem,
  type ApiHistoryEntry,
  type SeriesUpdateData,
} from '@/lib/api/services';
import { colors, radius, spacing } from '@/lib/theme';

export default function HomeScreen() {
  const { width } = useWindowDimensions();
  const cardWidth = Math.floor((width - spacing.lg * 2 - spacing.md) / 2);
  const apiMode = useApiMode();
  const user = useLibraryStore((state) => state.user);

  const mockUpdates = useMemo(() => recentUpdates(12), []);
  const [apiUpdates, setApiUpdates] = useState<SeriesUpdateData[] | null>(null);
  const [apiHistory, setApiHistory] = useState<ApiHistoryEntry[] | null>(null);
  const [apiUnread, setApiUnread] = useState(0);
  const [updatesFailed, setUpdatesFailed] = useState(false);
  const [updatesError, setUpdatesError] = useState<string | null>(null);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const loadingUpdates = apiMode && apiUpdates === null && !updatesFailed;
  const loadingHistory = apiMode && apiHistory === null && !historyFailed;

  function retryLoad() {
    setApiUpdates(null);
    setApiHistory(null);
    setUpdatesFailed(false);
    setUpdatesError(null);
    setHistoryFailed(false);
    setReloadKey((value) => value + 1);
  }

  useEffect(() => {
    if (!apiMode) {
      return;
    }
    let cancelled = false;
    Promise.allSettled([
      fetchRecentUpdates(12),
      fetchReadingHistory(undefined, 10),
      user ? fetchNotifications() : Promise.resolve([]),
    ]).then(([updatesRes, historyRes, notifsRes]) => {
      if (cancelled) {
        return;
      }
      if (updatesRes.status === 'fulfilled') {
        console.log('[home] atualizações OK:', updatesRes.value.length, 'série(s)');
        setApiUpdates(updatesRes.value);
      } else {
        console.log('[home] atualizações FALHOU:', updatesRes.reason);
        setUpdatesFailed(true);
        setUpdatesError(
          updatesRes.reason instanceof Error ? updatesRes.reason.message : String(updatesRes.reason),
        );
      }
      if (historyRes.status === 'fulfilled') {
        setApiHistory(historyRes.value.map(mapReadingHistoryItem));
      } else {
        setHistoryFailed(true);
      }
      if (notifsRes.status === 'fulfilled') {
        setApiUnread(notifsRes.value.length);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [apiMode, user, reloadKey]);

  const updates = apiMode ? (apiUpdates ?? []) : mockUpdates;

  const following = useLibraryStore((state) => state.following);
  const progress = useLibraryStore((state) => state.progress);
  const readNotificationIds = useLibraryStore((state) => state.readNotificationIds);

  const unreadNotifications = useMemo(() => {
    if (apiMode) {
      return apiUnread;
    }
    const slugs = [...new Set([...following, ...Object.keys(progress)])];
    return mockNotificationsFor(slugs).filter(
      (item) => !readNotificationIds.includes(item.id),
    ).length;
  }, [apiMode, apiUnread, following, progress, readNotificationIds]);

  const continueCards = useMemo(() => {
    if (apiMode) {
      if (!apiHistory) {
        return [];
      }
      return apiHistory.map((item) => ({
        slug: item.slug,
        title: item.title,
        coverUrl: item.coverUrl,
        chapter: item.chapter,
        page: item.page,
        pageCount: item.pageCount,
        pct: Math.round((item.progress || (item.pageCount ? item.page / item.pageCount : 0)) * 100),
      }));
    }
    return CONTINUE_READING.flatMap((item) => {
      const series = seriesBySlug(item.slug);
      return series
        ? [
            {
              slug: item.slug,
              title: series.title,
              coverUrl: series.coverUrl,
              chapter: item.chapter,
              page: item.page,
              pageCount: item.pageCount,
              pct: Math.round((item.page / item.pageCount) * 100),
            },
          ]
        : [];
    });
  }, [apiMode, apiHistory]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <View style={styles.headerTexts}>
          <Text style={styles.heading}>MangaShelf</Text>
          <Text style={styles.subheading}>
            {apiMode ? 'Sua biblioteca' : 'Dados de demonstração — API ainda não conectada'}
          </Text>
        </View>
        <Pressable
          style={styles.bellButton}
          onPress={() => router.push('/notifications')}
          accessibilityRole="button"
          accessibilityLabel="Notificações"
        >
          <Ionicons name="notifications-outline" size={24} color={colors.text} />
          {unreadNotifications > 0 ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{unreadNotifications}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      <SectionHeader icon="play-circle-outline" title="Continuar lendo" />
      {continueCards.length === 0 ? (
        <Text style={styles.emptyContinue}>
          {loadingHistory
            ? 'Carregando…'
            : historyFailed
              ? 'Não foi possível carregar seu histórico do servidor.'
              : 'Nada por aqui ainda. Comece a ler uma série.'}
        </Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {continueCards.map((item) => (
            <Pressable
              key={item.slug}
              style={styles.continueCard}
              onPress={() =>
                router.push(`/read/${item.slug}/${item.chapter}?page=${item.page}`)
              }
              accessibilityRole="button"
              accessibilityLabel={`Continuar ${item.title}, capítulo ${item.chapter}`}
            >
              <Image
                source={{ uri: item.coverUrl }}
                style={styles.continueCover}
                cachePolicy="memory-disk"
                contentFit="cover"
              />
              <View style={styles.continueInfo}>
                <Text style={styles.continueTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.continueMeta}>
                  Cap. {item.chapter} • pág. {item.page}/{item.pageCount}
                </Text>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${item.pct}%` }]} />
                </View>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      )}

      <SectionHeader
        icon="time-outline"
        title="Atualizações recentes"
        subtitle="Últimos capítulos lançados"
      />
      {loadingUpdates ? (
        <View style={styles.statusWrap}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.emptyContinue}>Carregando atualizações…</Text>
        </View>
      ) : null}
      {apiMode && updatesFailed ? (
        <View style={styles.statusWrap}>
          <Text style={styles.emptyContinue}>
            Não foi possível carregar as atualizações. Confira sua conexão e tente novamente.
          </Text>
          {updatesError ? <Text style={styles.emptyContinue}>{updatesError}</Text> : null}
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
      {apiMode && !loadingUpdates && !updatesFailed && updates.length === 0 ? (
        <Text style={styles.emptyContinue}>Nenhuma atualização encontrada.</Text>
      ) : null}
      <View style={styles.grid}>
        {updates.map(({ series, chapters }) => (
          <UpdateCard
            key={series.id}
            series={series}
            chapters={chapters}
            width={cardWidth}
          />
        ))}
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
    fontSize: 28,
    fontWeight: '700',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  headerTexts: {
    flex: 1,
  },
  bellButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
  },
  subheading: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: spacing.xs,
  },
  continueCard: {
    flexDirection: 'row',
    alignItems: 'center',
    width: 280,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginRight: spacing.md,
    gap: spacing.md,
  },
  continueCover: {
    width: 56,
    height: 76,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceElevated,
  },
  continueInfo: {
    flex: 1,
    justifyContent: 'center',
  },
  continueTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  continueMeta: {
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
  emptyContinue: {
    color: colors.textMuted,
    fontSize: 13,
    marginBottom: spacing.md,
  },
  statusWrap: {
    gap: spacing.sm,
    marginBottom: spacing.md,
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
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
});
