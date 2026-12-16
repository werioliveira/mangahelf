import { Animated } from 'react-native';
import { useRef, useEffect } from 'react';

export function useFadeIn(delay = 0, duration = 300) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(12)).current;

  useEffect(() => {
    opacity.setValue(0);
    translateY.setValue(12);
    const timer = setTimeout(() => {
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration,
          useNativeDriver: true,
        }),
      ]).start();
    }, delay);
    return () => clearTimeout(timer);
  }, [delay, duration]);

  return { opacity, translateY };
}

export function useStaggeredFadeIn(count: number, baseDelay = 0, staggerDelay = 50, duration = 300) {
  const animationsRef = useRef<{ opacity: Animated.Value; translateY: Animated.Value }[]>([]);
  const initializedRef = useRef(false);
  const prevCountRef = useRef(0);

  // Ensure array has correct length - run synchronously during render
  if (animationsRef.current.length !== count) {
    if (animationsRef.current.length < count) {
      const toAdd = count - animationsRef.current.length;
      for (let i = 0; i < toAdd; i++) {
        animationsRef.current.push({
          opacity: new Animated.Value(0),
          translateY: new Animated.Value(12),
        });
      }
    } else {
      animationsRef.current.length = count;
    }
  }

  const countIncreased = count > prevCountRef.current;
  const previousCount = prevCountRef.current;
  prevCountRef.current = count;

  useEffect(() => {
    const currentAnimations = animationsRef.current;

    if (!initializedRef.current) {
      // First mount: animate all items
      initializedRef.current = true;
      currentAnimations.forEach((a, i) => {
        a.opacity.setValue(0);
        a.translateY.setValue(12);
        const timer = setTimeout(() => {
          Animated.parallel([
            Animated.timing(a.opacity, { toValue: 1, duration, useNativeDriver: true }),
            Animated.timing(a.translateY, { toValue: 0, duration, useNativeDriver: true }),
          ]).start();
        }, baseDelay + i * staggerDelay);
        return () => clearTimeout(timer);
      });
    } else if (countIncreased && previousCount > 0) {
      // New items added: animate only the new ones
      for (let i = previousCount; i < count; i++) {
        const a = currentAnimations[i];
        if (a) {
          a.opacity.setValue(0);
          a.translateY.setValue(12);
          const timer = setTimeout(() => {
            Animated.parallel([
              Animated.timing(a.opacity, { toValue: 1, duration, useNativeDriver: true }),
              Animated.timing(a.translateY, { toValue: 0, duration, useNativeDriver: true }),
            ]).start();
          }, baseDelay + i * staggerDelay);
          return () => clearTimeout(timer);
        }
      }
    }
  }, [count, baseDelay, staggerDelay, duration, countIncreased, previousCount]);

  return animationsRef.current;
}

interface FadeInViewProps {
  children: React.ReactNode;
  delay?: number;
  duration?: number;
  style?: any;
}

export function FadeInView(props: FadeInViewProps) {
  const { children, delay = 0, duration = 300, style } = props;
  const { opacity, translateY } = useFadeIn(delay, duration);
  return (
    <Animated.View
      style={[
        { opacity, transform: [{ translateY }] },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

interface StaggeredListProps {
  children: React.ReactNode[];
  baseDelay?: number;
  staggerDelay?: number;
  duration?: number;
}

export function StaggeredList(props: StaggeredListProps) {
  const { children, baseDelay = 0, staggerDelay = 50, duration = 300 } = props;
  const animations = useStaggeredFadeIn(children.length, baseDelay, staggerDelay, duration);
  return (
    <>
      {children.map((child, index) => {
        const anim = animations[index];
        if (!anim) return <>{child}</>;
        return (
          <Animated.View
            key={index}
            style={{
              opacity: anim.opacity,
              transform: [{ translateY: anim.translateY }],
            }}
          >
            {child}
          </Animated.View>
        );
      })}
    </>
  );
}