import { Animated, StyleSheet, View } from 'react-native';
import { useEffect, useRef } from 'react';
import { colors } from '@/lib/theme';

interface SkeletonProps {
  width?: number | string;
  height?: number | string;
  borderRadius?: number;
  style?: any;
}

export function Skeleton({ width, height, borderRadius = 8, style }: SkeletonProps) {
  const animation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    animation.setValue(0);
    Animated.loop(
      Animated.timing(animation, {
        toValue: 1,
        duration: 1200,
        useNativeDriver: true,
      })
    ).start();
    return () => animation.stopAnimation();
  }, [animation]);

  const numericWidth = typeof width === 'number' ? width : 100;
  
  const shimmerStyle = {
    transform: [
      {
        translateX: animation.interpolate({
          inputRange: [0, 1],
          outputRange: [-numericWidth, numericWidth],
        }),
      },
    ],
  };

  return (
    <View style={[styles.container, { width, height, borderRadius }, style]} pointerEvents="none">
      <Animated.View style={[styles.shimmer, shimmerStyle]} />
    </View>
  );
}

export function SkeletonCard({ width = 140, height = 200 }: { width?: number; height?: number }) {
  return (
    <View style={styles.card} pointerEvents="none">
      <Skeleton width={width} height={width * 1.35} borderRadius={12} />
      <View style={styles.cardContent}>
        <Skeleton width={width * 0.8} height={16} borderRadius={4} style={styles.line} />
        <Skeleton width={width * 0.5} height={12} borderRadius={4} style={[styles.line, styles.lineShort]} />
        <Skeleton width={width * 0.6} height={12} borderRadius={4} style={styles.line} />
      </View>
    </View>
  );
}

export function SkeletonRow({ height = 80 }: { height?: number }) {
  return (
    <View style={styles.row} pointerEvents="none">
      <Skeleton width={56} height={height} borderRadius={8} />
      <View style={styles.rowContent}>
        <Skeleton width="70%" height={16} borderRadius={4} style={styles.line} />
        <Skeleton width="50%" height={12} borderRadius={4} style={[styles.line, styles.lineShort]} />
        <Skeleton width="40%" height={12} borderRadius={4} style={styles.line} />
      </View>
    </View>
  );
}

export function SkeletonContinueCard({ width = 280 }: { width?: number }) {
  return (
    <View style={[styles.continueCard, { width }]} pointerEvents="none">
      <Skeleton width={56} height={76} borderRadius={8} />
      <View style={styles.continueInfo}>
        <Skeleton width="80%" height={16} borderRadius={4} style={styles.line} />
        <Skeleton width="60%" height={12} borderRadius={4} style={[styles.line, styles.lineShort]} />
        <View style={styles.progressTrack}>
          <Skeleton width="40%" height={4} borderRadius={2} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surfaceElevated,
    overflow: 'hidden',
    position: 'relative',
  },
  shimmer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 8,
    gap: 8,
  },
  cardContent: {
    gap: 6,
  },
  line: {
    marginTop: 4,
  },
  lineShort: {
    opacity: 0.6,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
    gap: 12,
  },
  rowContent: {
    flex: 1,
    gap: 6,
  },
  continueCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 12,
    padding: 12,
    gap: 12,
  },
  continueInfo: {
    flex: 1,
    justifyContent: 'center',
    gap: 6,
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surfaceElevated,
    overflow: 'hidden',
    marginTop: 4,
  },
});