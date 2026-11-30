import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { useInView } from './ScrollReveal';

// Line chart that animates by redrawing the path itself. It deliberately uses no
// ClipPath: on native Android an animated clip often never redraws, which hides the line.

type Props = {
  data: number[];
  labels: string[];
  width: number;
  height: number;
  color?: string;
  ink?: string;
  muted?: string;
  grid?: string;
};

const DURATION_MS = 1700;
const DELAY_MS = 150;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export const AnimatedLineChart = ({
  data,
  labels,
  width,
  height,
  color = '#8B0000',
  ink = '#2B1111',
  muted = '#6B7280',
  grid = '#EFE4E4',
}: Props) => {
  const { ref, inView, onLayout } = useInView();
  const [progress, setProgress] = useState(0);
  const dataKey = JSON.stringify(data);

  useEffect(() => {
    if (!inView) return;
    setProgress(0);
    let frame = 0;
    let start: number | null = null;
    const tick = () => {
      const now = Date.now();
      if (start === null) start = now + DELAY_MS;
      const t = Math.max(0, Math.min(1, (now - start) / DURATION_MS));
      setProgress(t);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [inView, dataKey]);

  const padX = 32;
  const padTop = 28;
  const padBottom = 34;
  const graphWidth = Math.max(width - padX * 2, 0);
  const graphHeight = Math.max(height - padTop - padBottom, 0);

  const values = data.map((v) => (Number.isFinite(v) ? v : 0));
  const maxValue = Math.max(100, ...values);
  const points = values.map((value, i) => ({
    value,
    x: values.length > 1 ? padX + (i / (values.length - 1)) * graphWidth : width / 2,
    y: padTop + (1 - Math.max(value, 0) / maxValue) * graphHeight,
  }));

  const revealX = padX + (graphWidth + 8) * ease(progress);

  // Build the line only up to revealX, ending partway along the current segment.
  let linePath = '';
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (p.x <= revealX) {
      linePath += `${i === 0 ? 'M' : ' L'} ${p.x} ${p.y}`;
      continue;
    }
    const prev = points[i - 1];
    if (prev) {
      const f = (revealX - prev.x) / (p.x - prev.x);
      linePath += ` L ${revealX} ${prev.y + (p.y - prev.y) * f}`;
    }
    break;
  }

  return (
    <View ref={ref} onLayout={onLayout} collapsable={false} style={{ width, height }}>
      <Svg width={width} height={height}>
        {[0, 0.25, 0.5, 0.75, 1].map((step) => {
          const y = padTop + step * graphHeight;
          return <Line key={step} x1={0} y1={y} x2={width} y2={y} stroke={grid} strokeWidth={1} />;
        })}

        {points.length > 1 && linePath.includes('L') ? (
          <Path
            d={linePath}
            fill="none"
            stroke={color}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}

        {points.map((p, i) => {
          const label = labels[i] ?? '';
          const visible = p.x <= revealX;
          return (
            <React.Fragment key={i}>
              {visible ? (
                <>
                  <Circle cx={p.x} cy={p.y} r={5} fill={color} stroke="#FFFFFF" strokeWidth={2} />
                  <SvgText x={p.x} y={p.y - 12} fontSize="11" fontWeight="700" fill={ink} textAnchor="middle">
                    {`${Math.round(p.value)}%`}
                  </SvgText>
                </>
              ) : null}
              <SvgText x={p.x} y={height - 10} fontSize="10" fill={muted} textAnchor="middle">
                {label.length > 10 ? `${label.slice(0, 9)}…` : label}
              </SvgText>
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
};