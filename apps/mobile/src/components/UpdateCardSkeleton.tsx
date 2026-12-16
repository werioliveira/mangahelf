import { View, Text, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { colors, radius, spacing } from '@/lib/theme';

export function UpdateCardSkeleton({ width }: { width: number }) {
  const coverHeight = width * 1.35;

  return (
    <View style={[styles.card, { width }]}>
      <View style={styles.coverWrap}>
        <View style={[styles.cover, { height: coverHeight }]} />
        <View style={styles.typeBadge}>
          <View style={styles.badgeText} />
        </View>
        <View style={styles.newBadge}>
          <View style={styles.badgeText} />
        </View>
        <View style={styles.ratingPill}>
          <View style={styles.ratingText} />
        </View>
      </View>
      <View style={styles.title} />
      <View style={styles.titleShort} />
      <View style={styles.chapters}>
        <View style={styles.chapterRowLatest}>
          <View style={styles.chapterLabel} />
          <View style={styles.chapterWhen} />
        </View>
        <View style={styles.chapterRow}>
          <View style={styles.chapterLabel} />
          <View style={styles.chapterWhen} />
        </View>
        <View style={styles.chapterRow}>
          <View style={styles.chapterLabel} />
          <View style={styles.chapterWhen} />
        </View>
      </View>
    </View>
  );
}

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
    position: 'relative',
  },
  cover: {
    width: '100%',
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
  newBadge: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    backgroundColor: colors.accent,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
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
  badgeText: {
    width: 30,
    height: 10,
    borderRadius: 2,
    backgroundColor: colors.surface,
  },
  ratingText: {
    width: 40,
    height: 11,
    borderRadius: 2,
    backgroundColor: colors.surface,
  },
  title: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
    minHeight: 40,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    backgroundColor: colors.surfaceElevated,
    borderRadius: 4,
    width: '85%',
  },
  titleShort: {
    marginTop: 4,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    backgroundColor: colors.surfaceElevated,
    borderRadius: 4,
    width: '55%',
    height: 16,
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
    backgroundColor: colors.surfaceElevated,
  },
  chapterRowLatest: {
    borderColor: 'rgba(6, 182, 212, 0.35)',
    backgroundColor: colors.surfaceElevated,
  },
  chapterLabel: {
    width: 50,
    height: 13,
    borderRadius: 2,
    backgroundColor: colors.border,
  },
  chapterWhen: {
    width: 60,
    height: 12,
    borderRadius: 2,
    backgroundColor: colors.border,
  },
});