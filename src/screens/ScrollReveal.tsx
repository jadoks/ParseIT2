import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Dimensions, NativeScrollEvent, NativeSyntheticEvent, StyleProp, Text, TextStyle } from 'react-native';

// "Animate when it scrolls into view", like modern websites. No package needed.
//
// How to use it on a screen with a vertical ScrollView:
//
//   const reveal = useScrollReveal();
//   <ScrollRevealProvider value={reveal.controller}>
//     <ScrollView onScroll={reveal.onScroll} scrollEventThrottle={32}> ... </ScrollView>
//   </ScrollRevealProvider>
//
// Anything inside that calls useInView() (the animated charts, CountUpText, the bars)
// then waits until it is on screen, plays once, and stays put afterwards. Elements that
// are already visible when the screen opens play right away. Outside a provider
// everything simply plays on mount, so nothing breaks if a screen isn't wired up.

type Listener = () => void;

export class RevealController {
  private listeners = new Set<Listener>();
  subscribe = (fn: Listener) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };
  get pending() {
    return this.listeners.size;
  }
  notify = () => {
    this.listeners.forEach((fn) => fn());
  };
}

const RevealContext = createContext<RevealController | null>(null);
export const ScrollRevealProvider = RevealContext.Provider;

// Scroll events can fire every few milliseconds. Checking positions is cheap but not
// free, so it is limited to about 10 checks a second (the last event is never lost).
const CHECK_INTERVAL_MS = 100;

export function useScrollReveal() {
  const controller = useRef(new RevealController()).current;
  const last = useRef(0);
  const trailing = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (trailing.current) clearTimeout(trailing.current);
    },
    []
  );

  const onScroll = useCallback(
    (_event?: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (controller.pending === 0) return; // everything has already played
      const now = Date.now();
      if (now - last.current >= CHECK_INTERVAL_MS) {
        last.current = now;
        controller.notify();
        return;
      }
      if (!trailing.current) {
        trailing.current = setTimeout(() => {
          trailing.current = null;
          last.current = Date.now();
          controller.notify();
        }, CHECK_INTERVAL_MS);
      }
    },
    [controller]
  );
  return { controller, onScroll };
}

/**
 * Tells you when the element (put `ref` and `onLayout` on it) first becomes visible.
 * `trigger` = how far up the window the element's top edge must be (0.9 = top 90%).
 */
export function useInView(trigger = 0.9) {
  const controller = useContext(RevealContext);
  const ref = useRef<any>(null);
  const seen = useRef(!controller);
  const [inView, setInView] = useState(!controller);

  const check = useCallback(() => {
    if (seen.current) return;
    const node = ref.current;
    if (!node || typeof node.measureInWindow !== 'function') return;
    node.measureInWindow((_x: number, y: number, w: number, h: number) => {
      if (seen.current) return;
      if (!w && !h) return; // not laid out yet, or its tab is hidden
      const windowHeight = Dimensions.get('window').height;
      if (y < windowHeight * trigger && y + h > 0) {
        seen.current = true;
        setInView(true);
      }
    });
  }, [trigger]);

  useEffect(() => {
    if (!controller || seen.current) return;
    const unsubscribe = controller.subscribe(check);
    const timer = setTimeout(check, 80); // elements already on screen when it opens
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [controller, check]);

  return { ref, inView, onLayout: check };
}

/**
 * A 0..1 clock that never gets ahead of what the phone can draw.
 *
 * It is time-based (so the animation always lasts `duration` ms) but it only asks React
 * for a new frame once the previous one has actually been drawn. On a slow phone the
 * animation therefore skips frames instead of queuing them up, which is what makes a
 * JS-driven animation look jerky. It starts only when `enabled` is true and restarts when
 * `signature` changes.
 */
export function useTimeline(signature: string, duration: number, delay: number, enabled: boolean) {
  const [t, setT] = useState(0);
  const committed = useRef(true);

  // Runs after every committed render: the last frame we asked for has been drawn.
  useEffect(() => {
    committed.current = true;
  });

  useEffect(() => {
    setT(0);
    if (!enabled) return;
    let frame = 0;
    let cancelled = false;
    let lastSet = 0;
    const startAt = Date.now() + delay;

    const tick = () => {
      if (cancelled) return;
      const now = Date.now();
      const elapsed = now - startAt;
      if (elapsed >= duration) {
        setT(1);
        return;
      }
      // The 48 ms fallback keeps the clock moving even if React skips a no-op render.
      if (elapsed >= 0 && (committed.current || now - lastSet > 48)) {
        committed.current = false;
        lastSet = now;
        setT(elapsed / duration);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [signature, duration, delay, enabled]);

  return t;
}

const easeOutQuart = (t: number) => 1 - Math.pow(1 - t, 4);

/**
 * A number that counts up from 0 when it scrolls into view. Values such as "78%" keep
 * their suffix; anything that isn't a plain number (for example "N/A" or "3/5") is
 * shown as it is.
 */
export const CountUpText = ({ value, style }: { value: string | number; style?: StyleProp<TextStyle> }) => {
  const match = String(value).match(/^(-?\d+(?:\.\d+)?)(\D*)$/);
  const target = match ? Number(match[1]) : null;
  const suffix = match ? match[2] : '';
  const decimals = match && match[1].includes('.') ? match[1].split('.')[1].length : 0;
  const { ref, inView, onLayout } = useInView();
  const t = useTimeline(`${target}|${decimals}`, 1100, 100, inView);

  if (target === null) return <Text style={style}>{value}</Text>;
  return (
    <Text ref={ref} onLayout={onLayout} style={style}>
      {(target * easeOutQuart(t)).toFixed(decimals)}
      {suffix}
    </Text>
  );
};