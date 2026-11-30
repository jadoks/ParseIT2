import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import { FONT_BODY } from '../theme/typography';
import { useInView, useTimeline } from './ScrollReveal';

// Animated charts, shared by the student, teacher and admin Analytics screens.
//
// Drawn with react-native-svg (already installed: react-native-chart-kit depends on it)
// and the built-in Animated API, so no new package is needed. Each chart waits until it
// scrolls into view, plays once, and plays again only if its data changes.
//
// Smoothness notes:
//  - useReveal() gives a plain linear 0..1 clock and each chart applies ONE easing to it
//    (so the motion no longer rushes at the start and crawls at the end).
//  - Static parts (grid lines, axis labels) are memoised, so only the moving shapes are
//    re-drawn on every frame.
//  - Each chart fades and slides in with the native driver, and GrowBar fills with the
//    native driver, so those parts stay smooth even when the JS thread is busy.

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clampScore = (n: unknown) => Math.max(0, Math.min(100, Number(n) || 0));
const shorten = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

// 0 -> 1 (linear) over `duration` ms once `enabled`. Restarts whenever `signature`
// changes (new data). Apply an easing function to the returned value.
// (useTimeline only asks for the next frame after the previous one was drawn.)
export function useReveal(signature: string, duration = 1100, delay = 120, enabled = true) {
  return useTimeline(signature, duration, delay, enabled);
}

// Fade + slide up, run by the native driver as soon as the chart is on screen.
function useEntrance(enabled: boolean) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!enabled) return;
    const run = Animated.timing(v, {
      toValue: 1,
      duration: 600,
      easing: Easing.bezier(0.16, 1, 0.3, 1),
      useNativeDriver: true,
    });
    run.start();
    return () => run.stop();
  }, [enabled, v]);
  return {
    opacity: v,
    transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
  };
}

const GRID = [0, 25, 50, 75, 100];
const INK = '#2B1111';
const MUTED = '#6B7280';

// ───────────────────────────── Bar chart ─────────────────────────────

type BarProps = { data: number[]; labels: string[]; width: number; height: number };

export const AnimatedBarChart = ({ data, labels, width, height }: BarProps) => {
  const { ref, inView, onLayout } = useInView();
  const p = useReveal(JSON.stringify(data), 1300, 150, inView);
  const entrance = useEntrance(inView);
  const padX = 22;
  const padTop = 26;
  const padBottom = 34;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;
  const count = Math.max(data.length, 1);
  const slot = plotW / count;
  const barW = Math.min(slot * 0.52, 56);
  const stagger = 0.35; // bars start one after another

  const labelKey = labels.join('|');
  const grid = useMemo(
    () =>
      GRID.map((g) => {
        const y = padTop + (1 - g / 100) * plotH;
        return <Line key={g} x1={padX} x2={width - padX} y1={y} y2={y} stroke="#EEE5E5" strokeWidth={1} />;
      }),
    [width, plotH]
  );
  const axis = useMemo(
    () =>
      data.map((_, i) => (
        <SvgText
          key={i}
          x={padX + slot * i + slot / 2}
          y={height - 12}
          fontSize={10}
          fontFamily={FONT_BODY}
          fill={MUTED}
          textAnchor="middle"
        >
          {labels[i] || ''}
        </SvgText>
      )),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [labelKey, slot, height, data.length]
  );

  return (
    <Animated.View ref={ref} onLayout={onLayout} collapsable={false} style={entrance}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id="aBarGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#B42323" />
            <Stop offset="1" stopColor="#7A0000" />
          </LinearGradient>
        </Defs>
        {grid}
        {axis}
        {data.map((raw, i) => {
          const value = clampScore(raw);
          const start = count > 1 ? (stagger * i) / (count - 1) : 0;
          const bp = easeOutCubic(clamp01((p - start) / (1 - stagger)));
          const h = (value / 100) * plotH * bp;
          const x = padX + slot * i + (slot - barW) / 2;
          const y = padTop + plotH - h;
          return (
            <G key={i}>
              <Rect x={x} y={y} width={barW} height={Math.max(h, 0)} rx={Math.min(8, barW / 2)} fill="url(#aBarGrad)" />
              <SvgText
                x={x + barW / 2}
                y={Math.max(14, y - 8)}
                fontSize={11}
                fontWeight="700"
                fontFamily={FONT_BODY}
                fill={INK}
                opacity={clamp01(bp * 2.5)}
                textAnchor="middle"
              >
                {Math.round(value * bp)}%
              </SvgText>
            </G>
          );
        })}
      </Svg>
    </Animated.View>
  );
};

// ───────────────────────────── Line chart ─────────────────────────────

// Smooth curve through the points, cut off at endX. The segment that crosses endX is
// split there, so the partly drawn line follows exactly the same curve as the full one.
function buildCurve(points: { x: number; y: number }[], endX: number, baseY: number) {
  if (points.length < 2 || endX <= points[0].x) return { line: '', area: '' };
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  let line = `M ${points[0].x} ${points[0].y}`;
  let lastX = points[0].x;

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const mid = (a.x + b.x) / 2;
    if (b.x <= endX) {
      line += ` C ${mid} ${a.y} ${mid} ${b.y} ${b.x} ${b.y}`;
      lastX = b.x;
      continue;
    }
    // Find the curve position t whose x equals endX (x only increases, so bisect).
    let low = 0;
    let high = 1;
    for (let k = 0; k < 20; k++) {
      const t = (low + high) / 2;
      const u = 1 - t;
      const x = u * u * u * a.x + 3 * u * t * mid + t * t * t * b.x;
      if (x < endX) low = t;
      else high = t;
    }
    // De Casteljau split: keep the part of the segment from 0 to t.
    const t = low;
    const x1 = mix(a.x, mid, t);
    const x12 = mix(mid, mid, t);
    const x23 = mix(mid, b.x, t);
    const x012 = mix(x1, x12, t);
    const x = mix(x012, mix(x12, x23, t), t);
    const y1 = mix(a.y, a.y, t);
    const y12 = mix(a.y, b.y, t);
    const y23 = mix(b.y, b.y, t);
    const y012 = mix(y1, y12, t);
    const y = mix(y012, mix(y12, y23, t), t);
    line += ` C ${x1} ${y1} ${x012} ${y012} ${x} ${y}`;
    lastX = x;
    break;
  }

  return { line, area: `${line} L ${lastX} ${baseY} L ${points[0].x} ${baseY} Z` };
}

type LineProps = {
  data: number[];
  labels: string[];
  width: number;
  height: number;
  // Optional colours so the same chart fits the maroon student/admin screens
  // and the blue teacher screen.
  color?: string;
  ink?: string;
  muted?: string;
  grid?: string;
};

export const AnimatedLineChart = ({
  data,
  labels,
  width,
  height,
  color = '#8B0000',
  ink = INK,
  muted = MUTED,
  grid = '#EEE5E5',
}: LineProps) => {
  const { ref, inView, onLayout } = useInView();
  const p = useReveal(JSON.stringify(data), 1700, 150, inView);
  const entrance = useEntrance(inView);
  const areaId = `aLineArea${color.replace('#', '')}`;
  const padX = 22;
  const padTop = 28;
  const padBottom = 34;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBottom;
  const count = Math.max(data.length, 1);
  const slot = plotW / count;
  const baseY = padTop + plotH;

  const points = useMemo(
    () =>
      data.map((raw, i) => {
        const value = clampScore(raw);
        return { x: padX + slot * i + slot / 2, y: padTop + (1 - value / 100) * plotH, value };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(data), slot, plotH]
  );

  const gridLines = useMemo(
    () =>
      GRID.map((g) => {
        const y = padTop + (1 - g / 100) * plotH;
        return <Line key={g} x1={padX} x2={width - padX} y1={y} y2={y} stroke={grid} strokeWidth={1} />;
      }),
    [width, plotH, grid]
  );
  const labelKey = labels.join('|');
  const axis = useMemo(
    () =>
      points.map((pt, i) => (
        <SvgText key={i} x={pt.x} y={height - 12} fontSize={10} fontFamily={FONT_BODY} fill={muted} textAnchor="middle">
          {shorten(labels[i] || '', 9)}
        </SvgText>
      )),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [points, labelKey, height, muted]
  );

  // The curve is revealed from left to right by redrawing the path up to revealX.
  // No ClipPath: on native Android an animated clip often never redraws, which hid the line.
  const revealX = padX + (plotW + 8) * easeInOutCubic(p);
  const { line, area } = buildCurve(points, revealX, baseY);

  return (
    <Animated.View ref={ref} onLayout={onLayout} collapsable={false} style={entrance}>
      <Svg width={width} height={height}>
        <Defs>
          <LinearGradient id={areaId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0.22} />
            <Stop offset="1" stopColor={color} stopOpacity={0.02} />
          </LinearGradient>
        </Defs>

        {gridLines}
        {axis}

        {!!area && <Path d={area} fill={`url(#${areaId})`} />}
        {!!line && (
          <Path d={line} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        )}

        {points.map((pt, i) => {
          const appear = clamp01((revealX - pt.x) / 22);
          if (appear <= 0) return null;
          return (
            <G key={i}>
              <Circle cx={pt.x} cy={pt.y} r={7 * easeOutCubic(appear)} fill="#FFFFFF" />
              <Circle cx={pt.x} cy={pt.y} r={4.5 * easeOutCubic(appear)} fill={color} />
              <SvgText
                x={pt.x}
                y={Math.max(14, pt.y - 14)}
                fontSize={11}
                fontWeight="700"
                fontFamily={FONT_BODY}
                fill={ink}
                opacity={clamp01((appear - 0.4) * 1.8)}
                textAnchor="middle"
              >
                {pt.value}%
              </SvgText>
            </G>
          );
        })}
      </Svg>
    </Animated.View>
  );
};

// ───────────────────────────── Donut chart ─────────────────────────────

type Slice = { name: string; population: number; color: string };
type DonutProps = {
  data: Slice[];
  size: number;
  centerValue: number;
  centerLabel: string;
  // The student screen uses a grey "No Data" placeholder slice that should stay out of the legend.
  // A real "No Data" category (teacher risk levels) sets this to true to list it.
  showNoDataLegend?: boolean;
};

export const AnimatedDonutChart = ({ data, size, centerValue, centerLabel, showNoDataLegend = false }: DonutProps) => {
  const { ref, inView, onLayout } = useInView();
  const p = useReveal(JSON.stringify(data), 1500, 150, inView);
  const entrance = useEntrance(inView);
  const e = easeOutCubic(p);
  const stroke = Math.round(size * 0.17);
  const radius = (size - stroke) / 2;
  const c = size / 2;
  const circumference = 2 * Math.PI * radius;
  const total = data.reduce((sum, d) => sum + d.population, 0) || 1;
  const gap = data.length > 1 ? 3 : 0;

  let used = 0;
  const slices = data.map((d) => {
    const length = (d.population / total) * circumference;
    const start = used;
    used += length;
    return { ...d, length, start };
  });

  const legend = data.filter((d) => showNoDataLegend || d.name !== 'No Data');

  return (
    <Animated.View ref={ref} onLayout={onLayout} collapsable={false} style={[styles.donutWrap, entrance]}>
      <Svg width={size} height={size}>
        <Circle cx={c} cy={c} r={radius} stroke="#F3E9E9" strokeWidth={stroke} fill="none" />
        {slices.map((s) => {
          const drawn = Math.max(s.length * e - gap, 0);
          return (
            <Circle
              key={s.name}
              cx={c}
              cy={c}
              r={radius}
              stroke={s.color}
              strokeWidth={stroke}
              fill="none"
              strokeDasharray={`${drawn} ${circumference}`}
              strokeDashoffset={-(s.start * e)}
              rotation="-90"
              origin={`${c}, ${c}`}
            />
          );
        })}
        <SvgText
          x={c}
          y={c + size * 0.03}
          fontSize={size * 0.2}
          fontWeight="800"
          fontFamily={FONT_BODY}
          fill={INK}
          textAnchor="middle"
        >
          {Math.round(centerValue * e)}
        </SvgText>
        <SvgText
          x={c}
          y={c + size * 0.14}
          fontSize={Math.max(10, size * 0.065)}
          fontFamily={FONT_BODY}
          fill={MUTED}
          textAnchor="middle"
        >
          {centerLabel}
        </SvgText>
      </Svg>

      {legend.length > 0 && (
        <View style={styles.legend}>
          {legend.map((d) => (
            <View key={d.name} style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: d.color }]} />
              <Text style={styles.legendText}>
                {d.population} {d.name}
              </Text>
            </View>
          ))}
        </View>
      )}
    </Animated.View>
  );
};

// ───────────────────────────── Ring gauge ─────────────────────────────
// One score (0-100) as a ring. Good for a short list of items, for example the
// lowest performing topics or the year levels: the ring sweeps and the number counts up.

type GaugeProps = {
  value: number;
  color: string;
  label: string;
  sublabel?: string;
  size?: number;
  width?: number;
  track?: string;
  ink?: string;
  muted?: string;
};

export const AnimatedRingGauge = ({
  value,
  color,
  label,
  sublabel,
  size = 92,
  width = 112,
  track = '#F3E9E9',
  ink = INK,
  muted = MUTED,
}: GaugeProps) => {
  const { ref, inView, onLayout } = useInView();
  const p = useReveal(String(value), 1400, 150, inView);
  const entrance = useEntrance(inView);
  const e = easeOutCubic(p);
  const stroke = Math.round(size * 0.13);
  const radius = (size - stroke) / 2;
  const c = size / 2;
  const circumference = 2 * Math.PI * radius;
  const score = clampScore(value);
  const drawn = circumference * (score / 100) * e;

  return (
    <Animated.View ref={ref} onLayout={onLayout} collapsable={false} style={[styles.gaugeWrap, { width }, entrance]}>
      <Svg width={size} height={size}>
        <Circle cx={c} cy={c} r={radius} stroke={track} strokeWidth={stroke} fill="none" />
        {drawn > 0.5 && (
          <Circle
            cx={c}
            cy={c}
            r={radius}
            stroke={color}
            strokeWidth={stroke}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${drawn} ${circumference}`}
            rotation="-90"
            origin={`${c}, ${c}`}
          />
        )}
        <SvgText
          x={c}
          y={c + size * 0.09}
          fontSize={size * 0.26}
          fontWeight="800"
          fontFamily={FONT_BODY}
          fill={ink}
          textAnchor="middle"
        >
          {Math.round(score * e)}%
        </SvgText>
      </Svg>
      <Text style={[styles.gaugeLabel, { color: ink }]} numberOfLines={2}>
        {label}
      </Text>
      {!!sublabel && <Text style={[styles.gaugeSub, { color: muted }]}>{sublabel}</Text>}
    </Animated.View>
  );
};

// ───────────────────────────── Growing bar ─────────────────────────────
// A horizontal progress bar that fills from the left when it scrolls into view.
// Uses the native driver (scale + shift), so it stays smooth while scrolling.

export const GrowBar = ({
  percent,
  trackStyle,
  fillStyle,
}: {
  percent: number | string;
  trackStyle?: StyleProp<ViewStyle>;
  fillStyle?: StyleProp<ViewStyle>;
}) => {
  const pct = clampScore(parseFloat(String(percent)));
  const { ref, inView, onLayout } = useInView();
  const [trackWidth, setTrackWidth] = useState(0);
  const grow = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    grow.setValue(0);
    if (!inView) return;
    const run = Animated.timing(grow, {
      toValue: 1,
      duration: 1100,
      delay: 120,
      easing: Easing.bezier(0.16, 1, 0.3, 1),
      useNativeDriver: true,
    });
    run.start();
    return () => run.stop();
  }, [pct, inView, grow]);

  const barWidth = (trackWidth * pct) / 100;

  return (
    <View
      ref={ref}
      collapsable={false}
      style={trackStyle}
      onLayout={(event) => {
        setTrackWidth(event.nativeEvent.layout.width);
        onLayout();
      }}
    >
      <Animated.View
        style={[
          fillStyle,
          {
            width: `${pct}%`,
            transform: [
              { translateX: grow.interpolate({ inputRange: [0, 1], outputRange: [-barWidth / 2, 0] }) },
              { scaleX: grow },
            ],
          },
        ]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  gaugeWrap: { alignItems: 'center' },
  gaugeLabel: { fontFamily: FONT_BODY, fontSize: 12.5, fontWeight: '700', textAlign: 'center', marginTop: 8 },
  gaugeSub: { fontFamily: FONT_BODY, fontSize: 11, textAlign: 'center', marginTop: 2 },
  donutWrap: { alignItems: 'center', justifyContent: 'center', width: '100%' },
  legend: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 12 },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#FAF7F7',
    borderWidth: 1,
    borderColor: '#EFE6E6',
  },
  legendDot: { width: 9, height: 9, borderRadius: 5 },
  legendText: { fontFamily: FONT_BODY, fontSize: 12, fontWeight: '600', color: '#374151' },
});