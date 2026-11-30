import React, { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

// Banner backgrounds use the PNG files in assets/announcement.
// The ids match the bannerKey already saved with each announcement (1-4).
export const BANNER_THEMES = [
  { id: 1, name: 'Coding', tint: '#F6E3E3', accent: '#A8323A' },
  { id: 2, name: 'Networking', tint: '#EDE4F0', accent: '#7C3F6B' },
  { id: 3, name: 'Hardware', tint: '#F8E6DF', accent: '#A8472F' },
  { id: 4, name: 'Data & Innovation', tint: '#F7EBDD', accent: '#9A5B2A' },
];

const BANNER_IMAGES = [
  require('../../assets/announcement/Banner1.png'),
  require('../../assets/announcement/Banner2.png'),
  require('../../assets/announcement/Banner3.png'),
  require('../../assets/announcement/Banner4.png'),
];

const DEFAULT_KEY = 4;
// Width / height of the Banner PNGs (1424 x 748).
const IMAGE_RATIO = 1424 / 748;

// Card colour the left edge of the image fades into.
// If you still see a faint edge, tweak this to match the card colour.
const CARD_COLOR = '#FAF6F3';
// How much of the image (from its left edge) is faded, and how many strips draw the fade.
const FADE_WIDTH = 0.5;
const FADE_STEPS = 40;

// Opacity of each strip: 1 at the left edge, easing smoothly down to 0.
const FADE_OPACITIES = Array.from({ length: FADE_STEPS }, (_, i) => {
  const t = (i + 0.5) / FADE_STEPS;
  const smooth = t * t * (3 - 2 * t); // smoothstep
  return 1 - smooth;
});

// Uses bannerKey when present, otherwise recognises the old bannerImage asset.
export const resolveBannerKey = (item: any): number => {
  const key = Number(item?.bannerKey);
  if (BANNER_THEMES.some((theme) => theme.id === key)) return key;
  const found = BANNER_IMAGES.indexOf(item?.bannerImage);
  return found === -1 ? DEFAULT_KEY : found + 1;
};

type ArtworkProps = {
  themeId: number;
  compact?: boolean;
  // Kept so existing callers (banner and picker previews) don't break.
  bottomSpace?: number;
};

export const BannerArtwork = ({ themeId, compact = false }: ArtworkProps) => {
  const theme = BANNER_THEMES.find((t) => t.id === themeId) ?? BANNER_THEMES[DEFAULT_KEY - 1];
  const image = BANNER_IMAGES[theme.id - 1];
  const [box, setBox] = useState({ width: 0, height: 0 });

  // Full height, keeps the PNG's shape, never wider than the card.
  const imgWidth = Math.min(box.height * IMAGE_RATIO, box.width);

  return (
    <View
      style={[StyleSheet.absoluteFill, { backgroundColor: CARD_COLOR, overflow: 'hidden' }]}
      pointerEvents="none"
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        setBox({ width, height });
      }}
    >
      {imgWidth > 0 && (
        <View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: imgWidth }}>
          <Image
            source={image}
            resizeMode="cover"
            onError={(e) => console.warn('Banner image failed to load', themeId, e?.nativeEvent)}
            style={{ width: imgWidth, height: box.height, opacity: compact ? 0.55 : 1 }}
          />
          {/* Fade: the image's left edge melts into the card colour, so no line is visible */}
          <View
            style={{
              position: 'absolute',
              left: -1,
              top: 0,
              bottom: 0,
              width: imgWidth * FADE_WIDTH + 1,
              flexDirection: 'row',
            }}
          >
            {FADE_OPACITIES.map((opacity, i) => (
              <View key={i} style={{ flex: 1, backgroundColor: CARD_COLOR, opacity }} />
            ))}
          </View>
        </View>
      )}
    </View>
  );
};