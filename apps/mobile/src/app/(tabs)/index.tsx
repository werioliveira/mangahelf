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
import { IS_MOCK } from '@/lib/config';
import { colors, radius, spacing } from '@/lib/theme';

export default function HomeScreen() {
  const { width } = useWindowDimensions();
  const cardWidth = Math.floor((width - spacing.lg * 2 - spacing.md) / 2);

  const updates = useMemo(() => recentUpdates(12), []);

  const following = useLibraryStore((state) => state.following);
  const progress = useLibraryStore((state) => state.progress);
  const readNotificationIds = useLibraryStore((state) => state.readNotificationIds);

  const unreadNotifications = useMemo(() => {
    const slugs = [...new Set([...following, ...Object.keys(progress)])];
    return mockNotificationsFor(slugs).filter(
      (item) => !readNotificationIds.includes(item.id),
    ).length;
  }, [following, progress, readNotificationIds]);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <View style={styles.headerTexts}>
          <Text style={styles.heading}>MangaShelf</Text>
          <Text style={styles.subheading}>
            {IS_MOCK ? 'Dados de demonstração — API ainda não conectada' : 'Sua biblioteca'}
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
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        {CONTINUE_READING.map((item) => {
          const series = seriesBySlug(item.slug);
          if (!series) {
            return null;
          }
          const pct = Math.round((item.page / item.pageCount) * 100);
          return (
            <Pressable
              key={item.slug}
              style={styles.continueCard}
              onPress={() =>
                router.push(`/read/${item.slug}/${item.chapter}?page=${item.page}`)
              }
              accessibilityRole="button"
              accessibilityLabel={`Continuar ${series.title}, capítulo ${item.chapter}`}
            >
              <Image
                source={{ uri: series.coverUrl }}
                style={styles.continueCover}
                cachePolicy="memory-disk"
                contentFit="cover"
              />
              <View style={styles.continueInfo}>
                <Text style={styles.continueTitle} numberOfLines={1}>
                  {series.title}
                </Text>
                <Text style={styles.continueMeta}>
                  Cap. {item.chapter} • pág. {item.page}/{item.pageCount}
                </Text>
                <View style={styles.progressTrack}>
                  <View style={[styles.progressFill, { width: `${pct}%` }]} />
                </View>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>

      <SectionHeader
        icon="time-outline"
        title="Atualizações recentes"
        subtitle="Últimos capítulos lançados"
      />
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
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
});
