import React, { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

// Soft BSIT backgrounds drawn in code, so they stay sharp and never crop badly.
// The ids match the bannerKey already saved with each announcement (1-4).
export const BANNER_THEMES = [
  { id: 1, name: 'Coding', tint: '#F6E3E3', accent: '#A8323A' },
  { id: 2, name: 'Networking', tint: '#EDE4F0', accent: '#7C3F6B' },
  { id: 3, name: 'Hardware', tint: '#F8E6DF', accent: '#A8472F' },
  { id: 4, name: 'Data & Innovation', tint: '#F7EBDD', accent: '#9A5B2A' },
];

const DEFAULT_KEY = 4;

// Uses bannerKey when present, otherwise recognises the old bannerImage asset.
export const resolveBannerKey = (item: any): number => {
  const key = Number(item?.bannerKey);
  if (BANNER_THEMES.some((theme) => theme.id === key)) return key;
  const legacy = [
    require('../../assets/announcement/Banner1.png'),
    require('../../assets/announcement/Banner2.png'),
    require('../../assets/announcement/Banner3.png'),
    require('../../assets/announcement/Banner4.png'),
  ];
  const found = legacy.indexOf(item?.bannerImage);
  return found === -1 ? DEFAULT_KEY : found + 1;
};

// Every motif is drawn on a 200 x 160 canvas.
const Motif = ({ id, c }: { id: number; c: string }) => {
  if (id === 1) {
    // Code editor window with a </> badge
    return (
      <G>
        <Rect x={46} y={30} width={134} height={96} rx={14} fill="#FFFFFF" opacity={0.9} />
        {[60, 71, 82].map((x) => (
          <Circle key={x} cx={x} cy={44} r={3.2} fill={c} opacity={0.35} />
        ))}
        {[
          [60, 60, 38], [104, 60, 24], [70, 73, 58], [70, 86, 30], [106, 86, 40], [70, 99, 46], [60, 112, 28],
        ].map(([x, y, w], i) => (
          <Rect key={i} x={x} y={y} width={w} height={6} rx={3} fill={c} opacity={i % 2 ? 0.18 : 0.32} />
        ))}
        <Circle cx={166} cy={118} r={24} fill={c} opacity={0.9} />
        <Path
          d="M159 110 L151 118 L159 126 M173 110 L181 118 L173 126 M169 108 L163 128"
          stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" fill="none"
        />
      </G>
    );
  }
  if (id === 2) {
    // Connected network around a hub
    const nodes = [[52, 46], [104, 22], [172, 40], [184, 106], [128, 140], [62, 116]];
    return (
      <G>
        {nodes.map(([x, y], i) => {
          const [nx, ny] = nodes[(i + 1) % nodes.length];
          return (
            <G key={i}>
              <Line x1={118} y1={82} x2={x} y2={y} stroke={c} strokeWidth={1.6} opacity={0.35} />
              <Line x1={x} y1={y} x2={nx} y2={ny} stroke={c} strokeWidth={1.2} opacity={0.2} />
            </G>
          );
        })}
        {nodes.map(([x, y], i) => (
          <G key={i}>
            <Circle cx={x} cy={y} r={11} fill="#FFFFFF" />
            <Circle cx={x} cy={y} r={5} fill={c} opacity={0.55} />
          </G>
        ))}
        <Circle cx={118} cy={82} r={26} fill="#FFFFFF" />
        <Circle cx={118} cy={82} r={19} fill={c} opacity={0.9} />
        <Path
          d="M108 79 Q118 70 128 79 M112 85 Q118 80 124 85"
          stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" fill="none"
        />
        <Circle cx={118} cy={91} r={2.6} fill="#FFFFFF" />
      </G>
    );
  }
  if (id === 3) {
    // Processor with circuit traces
    return (
      <G>
        <Path
          d="M92 62 H66 L52 48 H24 M92 80 H34 M92 98 H68 L52 114 H30 M148 62 H166 L180 48 H200 M148 80 H200 M148 98 H164 L178 112 H200 M102 52 V34 L90 22 V6 M120 52 V6 M138 52 V34 L150 22 V6 M102 108 V126 L90 138 V156 M120 108 V156 M138 108 V126 L150 138 V156"
          stroke={c} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={0.32}
        />
        {[[24, 48], [34, 80], [30, 114], [90, 6], [90, 156], [150, 6], [150, 156]].map(([x, y], i) => (
          <Circle key={i} cx={x} cy={y} r={4} fill="#FFFFFF" stroke={c} strokeWidth={2} opacity={0.7} />
        ))}
        <Rect x={88} y={48} width={64} height={64} rx={14} fill="#FFFFFF" />
        <Rect x={100} y={60} width={40} height={40} rx={9} fill={c} opacity={0.9} />
        <Path
          d="M110 70 H118 M114 70 V90 M110 90 H118 M122 70 H132 M127 70 V90"
          stroke="#FFFFFF" strokeWidth={3} strokeLinecap="round" fill="none"
        />
      </G>
    );
  }
  // Data chart with an idea bulb
  return (
    <G>
      <Rect x={44} y={48} width={126} height={86} rx={14} fill="#FFFFFF" opacity={0.9} />
      {[[60, 24], [80, 38], [100, 30], [120, 50], [140, 62]].map(([x, h]) => (
        <Rect key={x} x={x} y={120 - h} width={12} height={h} rx={4} fill={c} opacity={0.24} />
      ))}
      <Path d="M66 90 L86 76 L106 84 L126 64 L146 54" stroke={c} strokeWidth={2.8} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      {[[66, 90], [86, 76], [106, 84], [126, 64], [146, 54]].map(([x, y]) => (
        <Circle key={x} cx={x} cy={y} r={3.6} fill="#FFFFFF" stroke={c} strokeWidth={2} />
      ))}
      <Circle cx={166} cy={44} r={24} fill={c} opacity={0.9} />
      <Path
        d="M161 50 C153 44 156 32 166 32 C176 32 179 44 171 50 V53 H161 Z M162 57 H170"
        stroke="#FFFFFF" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" fill="none"
      />
    </G>
  );
};

let gradientCount = 0;

type ArtworkProps = {
  themeId: number;
  compact?: boolean;
  // Space kept free under the artwork (the banner's dots and arrows). 0 for previews.
  bottomSpace?: number;
};

export const BannerArtwork = ({ themeId, compact = false, bottomSpace }: ArtworkProps) => {
  const theme = BANNER_THEMES.find((t) => t.id === themeId) ?? BANNER_THEMES[DEFAULT_KEY - 1];
  // Unique per instance: on the web, SVG ids are shared by the whole page.
  const gradientId = useRef(`bannerBg${++gradientCount}`).current;
  // The artwork is sized from the real box, so it scales correctly at any width or height.
  const [box, setBox] = useState({ width: 0, height: 0 });

  const top = Math.min(12, box.height * 0.05);
  const bottom = bottomSpace ?? (compact ? 22 : 46);
  const right = compact ? 4 : 18;
  // The artwork keeps its 200 x 160 shape: as tall as fits, but never too wide for the box.
  const artWidth = Math.max(0, Math.min((box.height - top - bottom) * 1.25, box.width * (compact ? 0.37 : 0.4)));
  const artHeight = artWidth / 1.25;

  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setBox({ width, height });
      }}
    >
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FEFBFB" />
            <Stop offset="0.55" stopColor="#FAF5F5" />
            <Stop offset="1" stopColor={theme.tint} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width={100} height={100} fill={`url(#${gradientId})`} />
      </Svg>
      {artWidth > 0 && (
        <View
          style={{
            position: 'absolute',
            right,
            top: top + (box.height - top - bottom - artHeight) / 2,
            width: artWidth,
            height: artHeight,
            opacity: compact ? 0.65 : 1,
          }}
        >
          <Svg width={artWidth} height={artHeight} viewBox="0 -3 200 166">
            <Circle cx={124} cy={80} r={74} fill={theme.accent} opacity={0.07} />
            <Circle cx={124} cy={80} r={52} fill={theme.accent} opacity={0.06} />
            <Motif id={theme.id} c={theme.accent} />
          </Svg>
        </View>
      )}
    </View>
  );
};