import { useState, type ReactNode } from 'react';
import { Text, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import { moneySymbol, toUnits } from './money';
import { colors, font, space } from './tokens';

const AXIS = colors.muted;
const fmtDefault = (v: number) => {
  const d = toUnits(v);
  const a = Math.abs(d);
  const s = moneySymbol();
  if (a >= 1_000_000) return `${s}${(d / 1_000_000).toFixed(1)}M`;
  if (a >= 10_000) return `${s}${Math.round(d / 1000)}K`;
  if (a >= 1000) return `${s}${(d / 1000).toFixed(1)}K`;
  return `${s}${Math.round(d)}`;
};

/** Measures its own width so charts are responsive on web and native. */
function Measured({ height, children }: { height: number; children: (w: number) => ReactNode }) {
  const [w, setW] = useState(0);
  return (
    <View style={{ width: '100%', height }} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}>
      {w > 0 ? children(w) : null}
    </View>
  );
}

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return m * p;
}

export interface LineSeries {
  label: string;
  color: string;
  /** y values (cents by default) at evenly spaced x positions */
  data: number[];
  dashed?: boolean;
  /** fill area under the line */
  fill?: boolean;
}
export interface LineChartProps {
  series: LineSeries[];
  height?: number;
  /** optional shaded band (e.g. p10–p90 for investing) */
  band?: { lower: number[]; upper: number[]; color: string };
  formatY?: (v: number) => string;
  /** labels under the x axis; shown at ~5 evenly spaced positions */
  xLabels?: string[];
  /** index to highlight with a vertical marker */
  markerIndex?: number;
  legend?: boolean;
  accessibilityLabel?: string;
}

export function LineChart({ series, height = 200, band, formatY = fmtDefault, xLabels, markerIndex, legend = true, accessibilityLabel }: LineChartProps) {
  const pad = { l: 48, r: 12, t: 10, b: xLabels ? 24 : 8 };
  const all = [...series.flatMap((s) => s.data), ...(band ? [...band.upper, ...band.lower] : [])];
  const minV = Math.min(0, ...all);
  const maxV = niceMax(Math.max(...all, 1));
  const n = Math.max(...series.map((s) => s.data.length), band?.upper.length ?? 0, 2);
  return (
    <View accessible accessibilityLabel={accessibilityLabel}>
      <Measured height={height}>
        {(w) => {
          const iw = w - pad.l - pad.r;
          const ih = height - pad.t - pad.b;
          const x = (i: number) => pad.l + (i / (n - 1)) * iw;
          const y = (v: number) => pad.t + ih - ((v - minV) / (maxV - minV || 1)) * ih;
          const path = (d: number[]) => d.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
          const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => minV + t * (maxV - minV));
          const labelIdx = xLabels ? Array.from(new Set([0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(t * (xLabels.length - 1))))) : [];
          return (
            <Svg width={w} height={height}>
              {ticks.map((t, i) => (
                <G key={i}>
                  <Line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke={colors.line} strokeWidth={1} />
                  <SvgText x={pad.l - 6} y={y(t) + 4} fontSize={10} fill={AXIS} textAnchor="end">{formatY(t)}</SvgText>
                </G>
              ))}
              {band ? (
                <Path
                  d={`${path(band.upper)}${band.lower.map((v, i) => ({ v, i })).reverse().map(({ v, i }) => `L${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('')}Z`}
                  fill={band.color}
                  opacity={0.18}
                />
              ) : null}
              {series.map((s) => (
                <G key={s.label}>
                  {s.fill ? <Path d={`${path(s.data)}L${x(s.data.length - 1)},${y(minV)}L${x(0)},${y(minV)}Z`} fill={s.color} opacity={0.12} /> : null}
                  <Path d={path(s.data)} stroke={s.color} strokeWidth={2.5} fill="none" strokeDasharray={s.dashed ? '6 5' : undefined} strokeLinejoin="round" strokeLinecap="round" />
                  {s.data.length > 0 ? <Circle cx={x(s.data.length - 1)} cy={y(s.data[s.data.length - 1]!)} r={4} fill={s.color} /> : null}
                </G>
              ))}
              {markerIndex != null ? <Line x1={x(markerIndex)} x2={x(markerIndex)} y1={pad.t} y2={pad.t + ih} stroke={colors.ink} strokeDasharray="3 3" strokeWidth={1} /> : null}
              {xLabels
                ? labelIdx.map((i) => (
                    <SvgText key={i} x={x(i)} y={height - 6} fontSize={10} fill={AXIS} textAnchor={i === 0 ? 'start' : i === xLabels.length - 1 ? 'end' : 'middle'}>
                      {xLabels[i]}
                    </SvgText>
                  ))
                : null}
            </Svg>
          );
        }}
      </Measured>
      {legend && series.length > 1 ? <Legend items={series.map((s) => ({ label: s.label, color: s.color }))} /> : null}
    </View>
  );
}

export interface BarDatum {
  label: string;
  value: number;
  color?: string;
  /** optional second value drawn as a thinner bar/marker (e.g. planned vs actual) */
  compare?: number;
}
export interface BarChartProps {
  data: BarDatum[];
  height?: number;
  formatY?: (v: number) => string;
  /** 'vertical' columns or 'horizontal' rows (better for many categories on phones) */
  orientation?: 'vertical' | 'horizontal';
  compareLabel?: string;
  valueLabel?: string;
  accessibilityLabel?: string;
}

export function BarChart({ data, height = 200, formatY = fmtDefault, orientation = 'vertical', compareLabel, valueLabel, accessibilityLabel }: BarChartProps) {
  const maxV = niceMax(Math.max(...data.flatMap((d) => [d.value, d.compare ?? 0]), 1));
  if (orientation === 'horizontal') {
    return (
      <View accessible accessibilityLabel={accessibilityLabel} style={{ gap: space.sm }}>
        {data.map((d, i) => {
          const c = d.color ?? colors.series[i % colors.series.length]!;
          return (
            <View key={d.label} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ color: colors.inkSoft, fontSize: font.size.sm }}>{d.label}</Text>
                <Text style={{ color: colors.ink, fontSize: font.size.sm, fontWeight: '600' }}>
                  {formatY(d.value)}{d.compare != null ? ` / ${formatY(d.compare)}` : ''}
                </Text>
              </View>
              <View style={{ height: 10, backgroundColor: colors.line, borderRadius: 5, overflow: 'hidden' }}>
                <View style={{ width: `${Math.min(100, (d.value / maxV) * 100)}%`, height: 10, backgroundColor: c, borderRadius: 5 }} />
                {d.compare != null ? (
                  <View style={{ position: 'absolute', left: `${Math.min(99.5, (d.compare / maxV) * 100)}%`, top: 0, width: 2, height: 10, backgroundColor: colors.ink }} />
                ) : null}
              </View>
            </View>
          );
        })}
        {compareLabel ? <Legend items={[{ label: valueLabel ?? 'Actual', color: colors.blue }, { label: compareLabel, color: colors.ink }]} /> : null}
      </View>
    );
  }
  const pad = { l: 44, r: 8, t: 8, b: 24 };
  return (
    <View accessible accessibilityLabel={accessibilityLabel}>
      <Measured height={height}>
        {(w) => {
          const iw = w - pad.l - pad.r;
          const ih = height - pad.t - pad.b;
          const slot = iw / Math.max(data.length, 1);
          const bw = Math.min(36, slot * 0.6);
          const y = (v: number) => pad.t + ih - (v / maxV) * ih;
          return (
            <Svg width={w} height={height}>
              {[0, 0.5, 1].map((t) => (
                <G key={t}>
                  <Line x1={pad.l} x2={w - pad.r} y1={y(t * maxV)} y2={y(t * maxV)} stroke={colors.line} />
                  <SvgText x={pad.l - 6} y={y(t * maxV) + 4} fontSize={10} fill={AXIS} textAnchor="end">{formatY(t * maxV)}</SvgText>
                </G>
              ))}
              {data.map((d, i) => {
                const cx = pad.l + slot * i + slot / 2;
                const c = d.color ?? colors.series[i % colors.series.length]!;
                return (
                  <G key={d.label}>
                    <Rect x={cx - bw / 2} y={y(d.value)} width={bw} height={Math.max(0, pad.t + ih - y(d.value))} rx={4} fill={c} />
                    {d.compare != null ? <Line x1={cx - bw / 2 - 3} x2={cx + bw / 2 + 3} y1={y(d.compare)} y2={y(d.compare)} stroke={colors.ink} strokeWidth={2} /> : null}
                    <SvgText x={cx} y={height - 6} fontSize={10} fill={AXIS} textAnchor="middle">{d.label}</SvgText>
                  </G>
                );
              })}
            </Svg>
          );
        }}
      </Measured>
      {compareLabel ? <Legend items={[{ label: valueLabel ?? 'Actual', color: colors.blue }, { label: compareLabel, color: colors.ink }]} /> : null}
    </View>
  );
}

/** Semicircle gauge, e.g. credit score 300–850. */
export function Gauge({ value, min, max, size = 220, bands, label, sublabel }: {
  value: number; min: number; max: number; size?: number;
  bands?: { to: number; color: string }[]; label?: string; sublabel?: string;
}) {
  const r = size / 2 - 14;
  const cx = size / 2;
  const cy = size / 2;
  const toAngle = (v: number) => Math.PI * (1 - (Math.max(min, Math.min(max, v)) - min) / (max - min));
  const pt = (a: number, rr = r) => ({ x: cx + rr * Math.cos(a), y: cy - rr * Math.sin(a) });
  const arc = (from: number, to: number) => {
    const a = pt(toAngle(from));
    const b = pt(toAngle(to));
    return `M${a.x},${a.y} A${r},${r} 0 0 1 ${b.x},${b.y}`;
  };
  const bs = bands ?? [{ to: max, color: colors.green }];
  let start = min;
  const needle = pt(toAngle(value), r - 18);
  return (
    <View style={{ alignItems: 'center' }} accessible accessibilityLabel={`${label ?? ''} ${value}`}>
      <Svg width={size} height={size / 2 + 16}>
        {bs.map((b, i) => {
          const d = arc(start, b.to);
          start = b.to;
          return <Path key={i} d={d} stroke={b.color} strokeWidth={14} fill="none" strokeLinecap="butt" />;
        })}
        <Line x1={cx} y1={cy} x2={needle.x} y2={needle.y} stroke={colors.ink} strokeWidth={4} strokeLinecap="round" />
        <Circle cx={cx} cy={cy} r={7} fill={colors.ink} />
      </Svg>
      {label ? <Text style={{ fontSize: font.size.xxl, fontWeight: '800', color: colors.ink, marginTop: -8 }}>{label}</Text> : null}
      {sublabel ? <Text style={{ fontSize: font.size.sm, color: colors.inkSoft }}>{sublabel}</Text> : null}
    </View>
  );
}

/** Stacked horizontal bar for proportions (e.g. wallet buckets, 50/30/20). */
export function StackBar({ parts, height = 14 }: { parts: { label: string; value: number; color: string }[]; height?: number }) {
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0) || 1;
  return (
    <View style={{ gap: space.sm }}>
      <View style={{ flexDirection: 'row', height, borderRadius: height, overflow: 'hidden', backgroundColor: colors.line }}>
        {parts.map((p) => (
          <View key={p.label} style={{ width: `${(Math.max(0, p.value) / total) * 100}%`, backgroundColor: p.color }} />
        ))}
      </View>
      <Legend items={parts.map((p) => ({ label: p.label, color: p.color }))} />
    </View>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md, marginTop: space.sm }}>
      {items.map((it) => (
        <View key={it.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: it.color }} />
          <Text style={{ fontSize: font.size.xs, color: colors.inkSoft }}>{it.label}</Text>
        </View>
      ))}
    </View>
  );
}

export { fmtDefault as formatAxisMoney };
