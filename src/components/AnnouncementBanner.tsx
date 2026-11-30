import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  LayoutChangeEvent,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { FONT_BODY, FONT_TITLE } from '../theme/typography';
import { Announcement } from './AnnouncementModal';
import { BannerArtwork, resolveBannerKey } from './BannerArtwork';

type AnnouncementWithMeta = Announcement & {
  bannerKey?: number;
  postedByName?: string | null;
  courseNames?: string[];
};

interface AnnouncementBannerProps {
  announcements: any[];
  isLoading?: boolean;
  // Jumps to this announcement (e.g. after tapping a notification).
  focusAnnouncementId?: string | null;
  onConsumedFocus?: () => void;
  // Teacher view: show "Shared to N classes".
  showAudience?: boolean;
  emptyMessage?: string;
}

const AUTO_SLIDE_MS = 6000;
const FADE_MS = 560;
// The web has no native animation driver.
const NATIVE = Platform.OS !== 'web';

const isActive = (value?: any) => {
  if (!value) return true;
  const expiry = typeof value?.toDate === 'function' ? value.toDate() : new Date(value);
  return Number.isNaN(expiry.getTime()) || expiry.getTime() > Date.now();
};

const AnnouncementBanner = ({
  announcements = [],
  isLoading = false,
  focusAnnouncementId = null,
  onConsumedFocus,
  showAudience = false,
  emptyMessage = 'New announcements will appear here once available.',
}: AnnouncementBannerProps) => {
  const { width, height } = useWindowDimensions();
  const isMobile = width < 768;
  const isTablet = width >= 768 && width < 1024;

  const items: AnnouncementWithMeta[] = useMemo(
    () => announcements.filter((item) => isActive(item?.expiresAt)),
    [announcements]
  );
  const count = items.length;

  const [slide, setSlide] = useState<{ index: number; previous: number | null; direction: number }>({
    index: 0,
    previous: null,
    direction: 1,
  });
  const [isDragging, setIsDragging] = useState(false);
  const [cardWidth, setCardWidth] = useState(0);

  const transition = useRef(new Animated.Value(1)).current;
  const drag = useRef(new Animated.Value(0)).current;
  const progress = useRef(new Animated.Value(0)).current;

  const index = Math.min(slide.index, Math.max(count - 1, 0));

  const goTo = useCallback(
    (next: number, direction: number) => {
      if (count === 0) return;
      const target = ((next % count) + count) % count;
      setSlide((current) => {
        if (target === current.index) return current;
        transition.setValue(0);
        return { index: target, previous: current.index, direction };
      });
    },
    [count, transition]
  );

  // Cross-fade: the old slide fades out while the new one glides in.
  useEffect(() => {
    if (slide.previous === null) return;
    const animation = Animated.timing(transition, {
      toValue: 1,
      duration: FADE_MS,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
      useNativeDriver: NATIVE,
    });
    animation.start();
    return () => animation.stop();
  }, [slide, transition]);

  // The active dot fills up, then the banner moves on. Pauses while dragging.
  useEffect(() => {
    progress.setValue(0);
    if (count <= 1 || isDragging) return;
    const timer = Animated.timing(progress, {
      toValue: 1,
      duration: AUTO_SLIDE_MS,
      easing: Easing.linear,
      useNativeDriver: NATIVE,
    });
    timer.start(({ finished }) => {
      if (finished) goTo(index + 1, 1);
    });
    return () => timer.stop();
  }, [index, count, isDragging, goTo, progress]);

  useEffect(() => {
    if (!focusAnnouncementId || isLoading || count === 0) return;
    const target = items.findIndex((item) => item?.id === focusAnnouncementId);
    if (target !== -1) goTo(target, 1);
    onConsumedFocus?.();
  }, [focusAnnouncementId, isLoading, count, items, goTo, onConsumedFocus]);

  // The PanResponder is created once, so it reads current values through a ref.
  const latest = useRef({ index, count, goTo });
  latest.current = { index, count, goTo };

  const pan = useMemo(() => {
    const settle = () => {
      setIsDragging(false);
      Animated.spring(drag, { toValue: 0, speed: 14, bounciness: 4, useNativeDriver: NATIVE }).start();
    };
    return PanResponder.create({
      // Claim only clearly sideways swipes, so the page still scrolls up and down.
      onMoveShouldSetPanResponder: (_e, g) =>
        latest.current.count > 1 && Math.abs(g.dx) > 10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.3,
      onPanResponderGrant: () => setIsDragging(true),
      onPanResponderMove: (_e, g) => drag.setValue(g.dx * 0.35),
      onPanResponderTerminationRequest: () => false,
      onPanResponderRelease: (_e, g) => {
        const { index: at, goTo: move } = latest.current;
        if (g.dx < -45 || g.vx < -0.4) move(at + 1, 1);
        else if (g.dx > 45 || g.vx > 0.4) move(at - 1, -1);
        settle();
      },
      onPanResponderTerminate: settle,
    });
  }, [drag]);

  const bannerHeight = isMobile
    ? Math.max(196, Math.min(height * 0.25, 240))
    : isTablet
    ? Math.max(220, Math.min(height * 0.28, 280))
    : Math.max(240, Math.min(height * 0.3, 320));

  const onLayout = (event: LayoutChangeEvent) => setCardWidth(event.nativeEvent.layout.width);

  if (isLoading || count === 0) {
    return (
      <View style={[styles.card, styles.centered, { height: bannerHeight }]}>
        <View style={styles.emptyDisc}>
          {isLoading ? (
            <ActivityIndicator size="small" color="#8B0000" />
          ) : (
            <Ionicons name="megaphone-outline" size={28} color="#8B0000" />
          )}
        </View>
        <Text style={styles.emptyTitle}>{isLoading ? 'Loading announcements...' : 'No announcements yet'}</Text>
        {!isLoading && <Text style={styles.emptyMessage}>{emptyMessage}</Text>}
      </View>
    );
  }

  const compact = cardWidth > 0 ? cardWidth < 560 : isMobile;

  const renderSlide = (item: AnnouncementWithMeta) => {
    const meta = [item.courseNames?.join(', '), item.postedByName].filter(Boolean).join(' • ');
    const classCount = (item as any).classIds?.length || 1;

    return (
      <View style={styles.slide}>
        <BannerArtwork themeId={resolveBannerKey(item)} compact={compact} />
        <View style={[styles.content, { paddingHorizontal: compact ? 18 : 30, width: compact ? '76%' : '62%' }]}>
          <View style={styles.metaChip}>
            <Ionicons name="megaphone-outline" size={12} color="#8B0000" />
            <Text style={styles.metaText} numberOfLines={1}>
              {meta || 'Announcement'}
            </Text>
          </View>
          <Text style={[styles.title, { fontSize: compact ? 18 : 25, lineHeight: compact ? 23 : 31 }]} numberOfLines={2}>
            {item.title}
          </Text>
          <Text style={[styles.message, { fontSize: compact ? 12.5 : 14.5 }]} numberOfLines={compact ? 2 : 3}>
            {item.message}
          </Text>
          {showAudience && (
            <Text style={styles.audience} numberOfLines={1}>
              Shared to {classCount} class{classCount > 1 ? 'es' : ''}
            </Text>
          )}
        </View>
      </View>
    );
  };

  const previousItem = slide.previous !== null ? items[slide.previous] : null;
  const shift = 28 * slide.direction;

  return (
    <View style={[styles.card, { height: bannerHeight }]} onLayout={onLayout} {...pan.panHandlers}>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: drag }] }]}>
        {previousItem && (
          <Animated.View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              {
                opacity: transition.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0, 0] }),
                transform: [{ translateX: transition.interpolate({ inputRange: [0, 1], outputRange: [0, -shift] }) }],
              },
            ]}
          >
            {renderSlide(previousItem)}
          </Animated.View>
        )}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: transition.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 0, 1] }),
              transform: [{ translateX: transition.interpolate({ inputRange: [0, 1], outputRange: [shift, 0] }) }],
            },
          ]}
        >
          {renderSlide(items[index])}
        </Animated.View>
      </Animated.View>

      {count > 1 && (
        <View style={[styles.footer, { paddingHorizontal: compact ? 18 : 30 }]}>
          <View style={styles.dots}>
            {items.map((item, i) => (
              <TouchableOpacity
                key={item.id ?? i}
                onPress={() => goTo(i, i > index ? 1 : -1)}
                hitSlop={{ top: 12, bottom: 12, left: 4, right: 4 }}
                accessibilityLabel={`Announcement ${i + 1} of ${count}`}
              >
                <View style={[styles.dot, i === index && styles.dotActive]}>
                  {i === index && (
                    <Animated.View
                      style={[
                        styles.dotFill,
                        {
                          transform: [
                            { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) },
                          ],
                        },
                      ]}
                    />
                  )}
                </View>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.controls}>
            {!compact && (
              <TouchableOpacity style={styles.arrow} onPress={() => goTo(index - 1, -1)} accessibilityLabel="Previous announcement">
                <Ionicons name="chevron-back" size={18} color="#8B0000" />
              </TouchableOpacity>
            )}
            <View style={styles.counter}>
              <Text style={styles.counterText}>
                {index + 1} / {count}
              </Text>
            </View>
            {!compact && (
              <TouchableOpacity style={styles.arrow} onPress={() => goTo(index + 1, 1)} accessibilityLabel="Next announcement">
                <Ionicons name="chevron-forward" size={18} color="#8B0000" />
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    width: '100%',
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#FAF5F5',
    borderWidth: 1,
    borderColor: '#EBD4D4',
  },
  centered: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  emptyDisc: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#F1E0E0',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: { fontFamily: FONT_TITLE, fontSize: 18, fontWeight: '700', color: '#333', marginBottom: 8, textAlign: 'center' },
  emptyMessage: { fontFamily: FONT_BODY, fontSize: 13, color: '#777', textAlign: 'center', lineHeight: 19 },
  slide: { flex: 1 },
  content: { flex: 1, justifyContent: 'center', alignItems: 'flex-start', paddingTop: 12, paddingBottom: 42 },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '100%',
    backgroundColor: '#F1E0E0',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginBottom: 9,
  },
  metaText: { fontFamily: FONT_BODY, flexShrink: 1, fontSize: 11, fontWeight: '700', color: '#8B0000' },
  title: { fontFamily: FONT_TITLE, fontWeight: '800', color: '#3A1414', marginBottom: 5 },
  message: { fontFamily: FONT_BODY, color: '#6F5757', lineHeight: 20 },
  audience: { fontFamily: FONT_BODY, marginTop: 5, fontSize: 11, fontWeight: '600', color: '#A07C7C' },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  dots: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, flexShrink: 1 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#E3C6C6', overflow: 'hidden' },
  dotActive: { width: 24 },
  dotFill: { width: 24, height: 7, borderRadius: 4, backgroundColor: '#8B0000' },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  arrow: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#EBD4D4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  counter: { backgroundColor: 'rgba(255,255,255,0.85)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  counterText: { fontFamily: FONT_BODY, fontSize: 11, fontWeight: '700', color: '#8B0000' },
});

export default AnnouncementBanner;