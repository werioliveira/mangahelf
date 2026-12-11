import { memo } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import type { MockSeries } from '@/lib/mock';
import { colors, radius, spacing } from '@/lib/theme';

interface SeriesCardProps {
  series: MockSeries;
  width?: number;
  style?: ViewStyle;
}

export const SeriesCard = memo(function SeriesCard({ series, width, style }: SeriesCardProps) {
  return (
    <Pressable
      style={[styles.card, width ? { width } : styles.cardFluid, style]}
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
          transition={150}
        />
        {series.access !== 'public' ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>VIP</Text>
          </View>
        ) : null}
      </View>
      <Text style={styles.title} numberOfLines={2}>
        {series.title}
      </Text>
      <Text style={styles.meta} numberOfLines={1}>
        {series.genres.join(' • ')}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    marginRight: spacing.md,
  },
  cardFluid: {
    flex: 1,
    marginRight: 0,
  },
  coverWrap: {
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surface,
  },
  cover: {
    width: '100%',
    aspectRatio: 3 / 4,
  },
  badge: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    backgroundColor: colors.vip,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  badgeText: {
    color: '#111111',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  title: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '600',
    marginTop: spacing.sm,
  },
  meta: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
});
