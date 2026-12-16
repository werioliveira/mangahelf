import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import type { Chapter, Series } from '@/lib/types';
import { timeAgo } from '@/lib/format';
import { colors, radius, spacing } from '@/lib/theme';

interface UpdateCardProps {
  series: Series;
  chapters: Chapter[];
  width?: number;
}

export const UpdateCard = memo(function UpdateCard({ series, chapters, width }: UpdateCardProps) {
  const list = chapters.slice(0, 3);
  const latest = list[0];
  const showVip = series.access !== 'public';

  return (
    <View style={[styles.card, width ? { width } : null]}>
      <Pressable
        onPress={() => router.push(`/series/${series.slug}`)}
        accessibilityRole="button"
        accessibilityLabel={series.title}
      >
        <View style={styles.coverWrap}>
          <Image
            source={{ uri: series.coverUrl }}
            style={styles.cover}
            cachePolicy="memory-disk"
            contentFit="cover"
            recyclingKey={series.id}
            transition={150}
          />
          <View style={styles.typeBadge}>
            <Text style={styles.typeBadgeText}>{series.type}</Text>
          </View>
          {showVip ? (
            <View style={styles.vipBadge}>
              <Text style={styles.vipBadgeText}>VIP</Text>
            </View>
          ) : latest?.isNew ? (
            <View style={styles.newBadge}>
              <Text style={styles.newBadgeText}>Novo</Text>
            </View>
          ) : null}
          <View style={styles.ratingPill}>
            <Text style={styles.ratingText}>★ {series.rating.toFixed(1)}</Text>
          </View>
        </View>
        <Text style={styles.title} numberOfLines={2}>
          {series.title}
        </Text>
      </Pressable>

      {list.length > 0 ? (
        <View style={styles.chapters}>
          {list.map((chapter, index) => (
            <Pressable
              key={chapter.id}
              style={[styles.chapterRow, index === 0 ? styles.chapterRowLatest : null]}
              onPress={() => router.push(`/read/${series.slug}/${chapter.number}`)}
              accessibilityRole="button"
              accessibilityLabel={`${series.title}, capítulo ${chapter.number}`}
            >
              <Text
                style={[styles.chapterLabel, index === 0 ? styles.chapterLabelLatest : null]}
              >
                Cap. {chapter.number}
              </Text>
              <Text
                style={[styles.chapterWhen, index === 0 ? styles.chapterWhenLatest : null]}
                numberOfLines={1}
              >
                {timeAgo(chapter.publishedAt)}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  coverWrap: {
    backgroundColor: colors.surfaceElevated,
  },
  cover: {
    width: '100%',
    aspectRatio: 3 / 4,
  },
  typeBadge: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  typeBadgeText: {
    color: '#ffffff',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  vipBadge: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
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
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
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
  ratingPill: {
    position: 'absolute',
    bottom: spacing.sm,
    left: spacing.sm,
    backgroundColor: 'rgba(8, 13, 22, 0.85)',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  ratingText: {
    color: colors.accent,
    fontSize: 11,
    fontWeight: '700',
  },
  title: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
    minHeight: 40,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
  },
  chapters: {
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  chapterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
  },
  chapterRowLatest: {
    borderColor: 'rgba(6, 182, 212, 0.35)',
    backgroundColor: colors.surfaceElevated,
  },
  chapterLabel: {
    color: colors.textMuted,
    fontSize: 13,
  },
  chapterLabelLatest: {
    color: colors.text,
    fontWeight: '700',
  },
  chapterWhen: {
    color: colors.textMuted,
    fontSize: 12,
  },
  chapterWhenLatest: {
    color: colors.accent,
    fontWeight: '600',
  },
});
