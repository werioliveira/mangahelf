import { memo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { MockChapter } from '@/lib/mock';
import { formatDate } from '@/lib/format';
import { colors, radius, spacing } from '@/lib/theme';

interface ChapterRowProps {
  chapter: MockChapter;
  read: boolean;
  downloaded?: boolean;
  downloading?: boolean;
  onDownload?: () => void;
  onPress: () => void;
}

export const ChapterRow = memo(function ChapterRow({
  chapter,
  read,
  downloaded = false,
  downloading = false,
  onDownload,
  onPress,
}: ChapterRowProps) {
  return (
    <Pressable
      style={[styles.row, read ? styles.rowRead : null]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Capítulo ${chapter.number}: ${chapter.title}`}
    >
      <View style={styles.numberBox}>
        <Text style={styles.numberText}>{chapter.number}</Text>
      </View>
      <View style={styles.middle}>
        <Text style={styles.title} numberOfLines={1}>
          {chapter.title}
        </Text>
        <Text style={styles.meta}>
          {formatDate(chapter.publishedAt)} • {chapter.pageCount} págs.
        </Text>
      </View>
      {chapter.access !== 'public' ? (
        <View style={styles.vipBadge}>
          <Text style={styles.vipBadgeText}>VIP</Text>
        </View>
      ) : chapter.isNew && !read ? (
        <View style={styles.newBadge}>
          <Text style={styles.newBadgeText}>NOVO</Text>
        </View>
      ) : null}
      {onDownload ? (
        <Pressable
          onPress={onDownload}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={
            downloaded ? `Capítulo ${chapter.number} já baixado` : `Baixar capítulo ${chapter.number}`
          }
        >
          {downloading ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <Ionicons
              name={downloaded ? 'checkmark-circle' : 'arrow-down-circle-outline'}
              size={22}
              color={downloaded ? colors.accent : colors.textMuted}
            />
          )}
        </Pressable>
      ) : null}
      <Text style={styles.chevron}>›</Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    marginBottom: spacing.sm,
    gap: spacing.md,
  },
  rowRead: {
    opacity: 0.55,
  },
  numberBox: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numberText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
  },
  middle: {
    flex: 1,
  },
  title: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '600',
  },
  meta: {
    color: colors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  vipBadge: {
    backgroundColor: colors.vip,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  vipBadgeText: {
    color: '#111111',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  newBadge: {
    backgroundColor: colors.accent,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  newBadgeText: {
    color: '#ffffff',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  chevron: {
    color: colors.textMuted,
    fontSize: 20,
  },
});
