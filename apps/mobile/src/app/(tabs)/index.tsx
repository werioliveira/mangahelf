import { memo, useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  ActivityIndicator,
  RefreshControl,
  FlatList,
} from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { UpdateCard } from '@/components/UpdateCard';
import { SectionHeader } from '@/components/SectionHeader';
import { Ionicons } from '@expo/vector-icons';
import { useLibraryStore } from '@/lib/store';
import {
  fetchNotifications,
  fetchRecommendationsForUser,
  fetchRecentUpdates,
  fetchReadingHistory,
  mapReadingHistoryItem,
  type ApiHistoryEntry,
  type RecommendedSeriesData,
  type SeriesUpdateData,
  type RecentUpdatesResult,
} from '@/lib/api/services';
import { colors, radius, spacing } from '@/lib/theme';
import { UpdateCardSkeleton } from '@/components/UpdateCardSkeleton';
import { SkeletonContinueCard } from '@/components/Skeleton';
import { FadeInView, StaggeredList } from '@/hooks/useAnimations';
import { useRef, useCallback } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const DEBUG_SCROLL = __DEV__;
function logScroll(...args: unknown[]) {
  if (DEBUG_SCROLL) console.log('[home-scroll]', ...args);
}

interface ContinueCardData {
  slug: string;
  title: string;
  coverUrl: string;
  chapter: number;
  page: number;
  pageCount: number;
  pct: number;
}

interface HomeHeaderProps {
  unreadNotifications: number;
  continueCards: ContinueCardData[];
  recommendations: RecommendedSeriesData[] | null;
  showRecommendations: boolean;
  loadingHistory: boolean;
  historyFailed: boolean;
  loadingUpdates: boolean;
  cardWidth: number;
  updatesFailed: boolean;
  updatesError: string | null;
  isUpdatesEmpty: boolean;
  onRetry: () => void;
}

const HomeHeader = memo(function HomeHeader({
  unreadNotifications,
  continueCards,
  recommendations,
  showRecommendations,
  loadingHistory,
  historyFailed,
  loadingUpdates,
  cardWidth,
  updatesFailed,
  updatesError,
  isUpdatesEmpty,
  onRetry,
}: HomeHeaderProps) {
  return (
    <>
      <FadeInView delay={0}>
        <View style={styles.headerRow}>
          <Text style={styles.heading}>MangaShelf</Text>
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
      </FadeInView>

      {showRecommendations ? (
        <>
          <FadeInView delay={50}>
            <SectionHeader icon="sparkles-outline" title="Recomendado para você" />
          </FadeInView>
          {recommendations === null ? (
            <FadeInView delay={80}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {[0, 1, 2].map((i) => (
                  <SkeletonContinueCard key={i} />
                ))}
              </ScrollView>
            </FadeInView>
          ) : recommendations.length === 0 ? (
            <FadeInView delay={80}>
              <Text style={styles.emptyContinue}>
                Leia algumas séries para receber recomendações personalizadas.
              </Text>
            </FadeInView>
          ) : (
            <FadeInView delay={80}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {recommendations.map((item) => (
                  <Pressable
                    key={item.id}
                    style={styles.recCard}
                    onPress={() => router.push(`/series/${item.slug}`)}
                    accessibilityRole="button"
                    accessibilityLabel={item.title}
                  >
                    <Image
                      source={{ uri: item.coverUrl }}
                      style={styles.recCover}
                      cachePolicy="memory-disk"
                      contentFit="cover"
                      recyclingKey={item.id}
                      transition={150}
                    />
                    <View style={styles.recInfo}>
                      <Text style={styles.recTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <Text style={styles.recMeta} numberOfLines={1}>
                        ★ {item.rating.toFixed(1)} • {item.type.toUpperCase()}
                      </Text>
                      {item.reason ? (
                        <Text style={styles.recReason} numberOfLines={2}>
                          {item.reason}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            </FadeInView>
          )}
        </>
      ) : null}

      <FadeInView delay={100}>
        <SectionHeader icon="play-circle-outline" title="Continuar lendo" />
      </FadeInView>
      {continueCards.length === 0 ? (
        <FadeInView delay={150}>
          <Text style={styles.emptyContinue}>
            {loadingHistory
              ? 'Carregando…'
              : historyFailed
              ? 'Não foi possível carregar seu histórico do servidor.'
              : 'Nada por aqui ainda. Comece a ler uma série.'}
          </Text>
        </FadeInView>
      ) : (
        <FadeInView delay={150}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <StaggeredList
              children={continueCards.map((item) => (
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
            />
          </ScrollView>
        </FadeInView>
      )}

      <FadeInView delay={200}>
        <SectionHeader
          icon="time-outline"
          title="Atualizações recentes"
          subtitle="Últimos capítulos lançados"
        />
      </FadeInView>
      {loadingUpdates ? (
        <FadeInView delay={250}>
          <View style={styles.grid}>
            {[...Array(4)].map((_, i) => (
              <UpdateCardSkeleton key={i} width={cardWidth} />
            ))}
          </View>
        </FadeInView>
      ) : null}
      {updatesFailed ? (
        <FadeInView delay={250}>
          <View style={styles.statusWrap}>
            <Text style={styles.emptyContinue}>
              Não foi possível carregar as atualizações. Confira sua conexão e tente novamente.
            </Text>
            {updatesError ? <Text style={styles.emptyContinue}>{updatesError}</Text> : null}
            <Pressable
              style={styles.retryButton}
              onPress={onRetry}
              accessibilityRole="button"
              accessibilityLabel="Tentar carregar novamente"
            >
              <Text style={styles.retryText}>Tentar novamente</Text>
            </Pressable>
          </View>
        </FadeInView>
      ) : null}
      {isUpdatesEmpty ? (
        <FadeInView delay={250} key="updates-empty">
          <Text style={styles.emptyContinue}>Nenhuma atualização encontrada.</Text>
        </FadeInView>
      ) : null}
    </>
  );
});

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cardWidth = Math.floor((width - spacing.lg * 2 - spacing.md) / 2);
  const user = useLibraryStore((state) => state.user);

  const [apiUpdates, setApiUpdates] = useState<SeriesUpdateData[]>([]);
  const [apiHistory, setApiHistory] = useState<ApiHistoryEntry[] | null>(null);
  const [apiUnread, setApiUnread] = useState(0);
  const [recommendationsState, setRecommendationsState] = useState<{
    email: string;
    items: RecommendedSeriesData[];
  } | null>(null);
  const recommendations =
    user && recommendationsState?.email === user.email ? recommendationsState.items : null;
  const [updatesFailed, setUpdatesFailed] = useState(false);
  const [updatesError, setUpdatesError] = useState<string | null>(null);
  const [historyFailed, setHistoryFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [updatesHasMore, setUpdatesHasMore] = useState(true);
  const [loadingMoreUpdates, setLoadingMoreUpdates] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const loadingUpdates = apiUpdates.length === 0 && !updatesFailed && !loadingMoreUpdates;
  const loadingHistory = Boolean(user) && apiHistory === null && !historyFailed;

  // Refs espelham o estado de paginação para uso nos handlers de scroll (sem stale closures)
  const updatesCursorRef = useRef<string | null>(null);
  const updatesHasMoreRef = useRef(true);
  const loadingMoreRef = useRef(false);
  const apiUpdatesRef = useRef<SeriesUpdateData[]>([]);

  const retryLoad = useCallback(() => {
    setApiUpdates([]);
    apiUpdatesRef.current = [];
    setApiHistory(null);
    setUpdatesFailed(false);
    setUpdatesError(null);
    setHistoryFailed(false);
    updatesCursorRef.current = null;
    setUpdatesHasMore(true);
    updatesHasMoreRef.current = true;
    setReloadKey((value) => value + 1);
  }, []);

  async function loadMoreUpdates(source: string = 'unknown') {
    if (loadingMoreRef.current) {
      logScroll('skip loadMore: already loading', source);
      return;
    }
    if (!updatesHasMoreRef.current) {
      logScroll('skip loadMore: no more pages', source);
      return;
    }
    loadingMoreRef.current = true;
    setLoadingMoreUpdates(true);
    const cursor = updatesCursorRef.current ?? undefined;
    logScroll(
      `loadMore start source=${source} cursor=${cursor ?? '(none)'} currentCount=${apiUpdatesRef.current.length}`,
    );
    try {
      const result: RecentUpdatesResult = await fetchRecentUpdates({
        cursor,
        limit: 12,
      });
      const existingIds = new Set(apiUpdatesRef.current.map((u) => u.series.id));
      const fresh = result.updates.filter((u) => !existingIds.has(u.series.id));
      const merged = [...apiUpdatesRef.current, ...fresh];
      apiUpdatesRef.current = merged;
      setApiUpdates(merged);
      updatesCursorRef.current = result.nextCursor ?? null;
      updatesHasMoreRef.current = !!result.nextCursor;
      setUpdatesHasMore(!!result.nextCursor);
      logScroll(
        `loadMore ok fetched=${result.updates.length} fresh=${fresh.length} total=${merged.length} nextCursor=${result.nextCursor ?? '(null)'} hasMore=${!!result.nextCursor}`,
      );
    } catch (err) {
      logScroll('loadMore FAILED', err);
      console.log('[home] load more updates FALHOU:', err);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMoreUpdates(false);
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    updatesCursorRef.current = null;
    setUpdatesHasMore(true);
    updatesHasMoreRef.current = true;
    try {
      const [updatesRes, historyRes, notifsRes, recsRes] = await Promise.allSettled([
        fetchRecentUpdates({ limit: 12 }),
        fetchReadingHistory(undefined, 10),
        user ? fetchNotifications() : Promise.resolve([]),
        user ? fetchRecommendationsForUser(12) : Promise.resolve(null),
      ]);
      if (updatesRes.status === 'fulfilled') {
        setApiUpdates(updatesRes.value.updates);
        apiUpdatesRef.current = updatesRes.value.updates;
        updatesCursorRef.current = updatesRes.value.nextCursor ?? null;
        setUpdatesHasMore(!!updatesRes.value.nextCursor);
        updatesHasMoreRef.current = !!updatesRes.value.nextCursor;
        setUpdatesFailed(false);
      } else {
        setUpdatesFailed(true);
        setUpdatesError(updatesRes.reason instanceof Error ? updatesRes.reason.message : String(updatesRes.reason));
      }
      if (historyRes.status === 'fulfilled') {
        setApiHistory(historyRes.value.map(mapReadingHistoryItem));
        setHistoryFailed(false);
      } else {
        setHistoryFailed(true);
      }
      if (notifsRes.status === 'fulfilled') {
        setApiUnread(notifsRes.value.length);
      }
      if (recsRes.status === 'fulfilled' && user) {
        setRecommendationsState({
          email: user.email,
          items: recsRes.value ? recsRes.value.items : [],
        });
      }
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([
      fetchRecentUpdates({ limit: 12 }),
      fetchReadingHistory(undefined, 10),
      user ? fetchNotifications() : Promise.resolve([]),
    ]).then(([updatesRes, historyRes, notifsRes]) => {
      if (cancelled) {
        return;
      }
      if (updatesRes.status === 'fulfilled') {
        console.log('[home] atualizações OK:', updatesRes.value.updates.length, 'série(s)');
        setApiUpdates(updatesRes.value.updates);
        apiUpdatesRef.current = updatesRes.value.updates;
        updatesCursorRef.current = updatesRes.value.nextCursor ?? null;
        setUpdatesHasMore(!!updatesRes.value.nextCursor);
        updatesHasMoreRef.current = !!updatesRes.value.nextCursor;
        logScroll(
          `initial load ok count=${updatesRes.value.updates.length} nextCursor=${updatesRes.value.nextCursor ?? '(null)'}`,
        );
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
  }, [user, reloadKey]);

  // Recomendações personalizadas (somente logado), separadas do load inicial
  useEffect(() => {
    if (!user) {
      return;
    }
    let cancelled = false;
    fetchRecommendationsForUser(12)
      .then((res) => {
        if (!cancelled) {
          setRecommendationsState({ email: user.email, items: res.items });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRecommendationsState({ email: user.email, items: [] });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const updates = apiUpdates;

  useEffect(() => {
    logScroll(
      `render updates.length=${updates.length} hasMore=${updatesHasMoreRef.current} loadingMore=${loadingMoreRef.current}`,
    );
  }, [updates.length]);

  const handleEndReached = useCallback(() => {
    if (apiUpdatesRef.current.length === 0) return;
    logScroll(`onEndReached count=${apiUpdatesRef.current.length}`);
    void loadMoreUpdates('onEndReached');
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: SeriesUpdateData }) => (
      <UpdateCard series={item.series} chapters={item.chapters} width={cardWidth} />
    ),
    [cardWidth],
  );

  const keyExtractor = useCallback((item: SeriesUpdateData) => item.series.id, []);

  const footer = useMemo(() => {
    if (!updatesHasMore || updates.length === 0) return undefined;
    return (
      <View style={styles.loadMoreContainer}>
        {loadingMoreUpdates ? (
          <View style={styles.loadMoreContent}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loadMoreText}>Carregando mais…</Text>
          </View>
        ) : (
          <Pressable
            style={styles.loadMoreButton}
            onPress={() => loadMoreUpdates('button')}
            accessibilityRole="button"
            accessibilityLabel="Carregar mais atualizações"
          >
            <Text style={styles.loadMoreText}>Carregar mais</Text>
          </Pressable>
        )}
      </View>
    );
  }, [updatesHasMore, updates.length, loadingMoreUpdates]);

  const unreadNotifications = apiUnread;

  const continueCards = useMemo(() => {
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
  }, [apiHistory]);

  return (
    <FlatList
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.lg }]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={onRefresh}
          colors={[colors.primary]}
          progressViewOffset={100}
        />
      }
      data={updates}
      numColumns={2}
      columnWrapperStyle={{ gap: spacing.md, paddingBottom: spacing.md }}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      onEndReached={handleEndReached}
      onEndReachedThreshold={1}
      initialNumToRender={8}
      maxToRenderPerBatch={6}
      windowSize={5}
      ListHeaderComponent={
        <HomeHeader
          unreadNotifications={unreadNotifications}
          continueCards={continueCards}
          recommendations={recommendations}
          showRecommendations={Boolean(user)}
          loadingHistory={loadingHistory}
          historyFailed={historyFailed}
          loadingUpdates={loadingUpdates}
          cardWidth={cardWidth}
          updatesFailed={updatesFailed}
          updatesError={updatesError}
          isUpdatesEmpty={!loadingUpdates && !updatesFailed && updates.length === 0}
          onRetry={retryLoad}
        />
      }
      ListFooterComponent={footer}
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
  heading: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '700',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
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
  recCard: {
    flexDirection: 'row',
    alignItems: 'center',
    width: 280,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    marginRight: spacing.md,
    gap: spacing.md,
  },
  recCover: {
    width: 56,
    height: 76,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceElevated,
  },
  recInfo: {
    flex: 1,
  },
  recTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  recMeta: {
    color: colors.accent,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 2,
  },
  recReason: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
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
  loadMoreContainer: {
    marginTop: spacing.lg,
    alignItems: 'center',
  },
  loadMoreContent: {
    width: '100%',
    alignItems: 'center',
  },
  loadMoreButton: {
    backgroundColor: colors.surfaceElevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  loadMoreText: {
    color: colors.accent,
    fontSize: 14,
    fontWeight: '600',
  },
});
