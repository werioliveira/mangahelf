import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { mockNotificationsFor } from '@/lib/mock';
import { timeAgo } from '@/lib/format';
import { useLibraryStore } from '@/lib/store';
import { colors, radius, spacing } from '@/lib/theme';

export default function NotificationsScreen() {
  const following = useLibraryStore((state) => state.following);
  const progress = useLibraryStore((state) => state.progress);
  const readIds = useLibraryStore((state) => state.readNotificationIds);
  const markNotificationRead = useLibraryStore((state) => state.markNotificationRead);
  const markAllNotificationsRead = useLibraryStore((state) => state.markAllNotificationsRead);

  const items = useMemo(() => {
    const slugs = [...new Set([...following, ...Object.keys(progress)])];
    return mockNotificationsFor(slugs);
  }, [following, progress]);

  const unread = items.filter((item) => !readIds.includes(item.id));

  function openNotification(id: string, slug: string, chapterNumber: number) {
    markNotificationRead(id);
    router.push(`/read/${slug}/${chapterNumber}`);
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {items.length === 0 ? (
        <View style={styles.emptyWrap}>
          <Ionicons name="notifications-outline" size={44} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>Nenhuma notificação</Text>
          <Text style={styles.emptyText}>
            Siga séries na página de detalhes para receber avisos de novos capítulos aqui.
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.headerRow}>
            <Text style={styles.headerText}>
              {unread.length} não lida(s) • {items.length} no total
            </Text>
            {unread.length > 0 ? (
              <Pressable
                onPress={() => markAllNotificationsRead(items.map((item) => item.id))}
                accessibilityRole="button"
              >
                <Text style={styles.markAllText}>Marcar todas como lidas</Text>
              </Pressable>
            ) : null}
          </View>

          {items.map((item) => {
            const isUnread = !readIds.includes(item.id);
            return (
              <Pressable
                key={item.id}
                style={styles.row}
                onPress={() => openNotification(item.id, item.slug, item.chapterNumber)}
                accessibilityRole="button"
                accessibilityLabel={`${item.seriesTitle}, capítulo ${item.chapterNumber}`}
              >
                <Image
                  source={{ uri: item.coverUrl }}
                  style={styles.cover}
                  cachePolicy="memory-disk"
                  contentFit="cover"
                />
                <View style={styles.info}>
                  <Text style={styles.title} numberOfLines={1}>
                    {item.seriesTitle}
                  </Text>
                  <Text style={styles.message} numberOfLines={2}>
                    Novo capítulo {item.chapterNumber}: {item.chapterTitle}
                  </Text>
                  <Text style={styles.when}>{timeAgo(item.publishedAt)}</Text>
                </View>
                {isUnread ? <View style={styles.unreadDot} /> : null}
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
  markAllText: {
    color: colors.accent,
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
  message: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  when: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: spacing.xs,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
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
