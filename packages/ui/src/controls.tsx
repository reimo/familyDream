import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Platform, Pressable, Switch, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, font, radius, space } from './tokens';
import type { Mood } from './primitives';

/** Round emoji avatar. */
export function Avatar({ emoji, size = 40, bg = colors.surfaceAlt, label }: { emoji: string; size?: number; bg?: string; label?: string }) {
  return (
    <View
      accessibilityLabel={label}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={{ fontSize: size * 0.55 }}>{emoji}</Text>
    </View>
  );
}

/** Small count badge (e.g. pending approvals). Renders nothing for 0. */
export function CountBadge({ count, color = colors.red }: { count: number; color?: string }) {
  if (!count) return null;
  return (
    <View style={{ minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontSize: 11, fontWeight: font.weight.bold, fontVariant: ['tabular-nums'] }}>{count > 99 ? '99+' : count}</Text>
    </View>
  );
}

/** Pulsing placeholder block for loading states. */
export function Skeleton({ width = '100%', height = 16, style, rounded = radius.sm }: { width?: number | `${number}%`; height?: number; style?: StyleProp<ViewStyle>; rounded?: number }) {
  const v = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: 700, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(v, { toValue: 0.5, duration: 700, useNativeDriver: Platform.OS !== 'web' }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return <Animated.View accessibilityElementsHidden importantForAccessibility="no" style={[{ width, height, borderRadius: rounded, backgroundColor: colors.line, opacity: v }, style]} />;
}

/** Labelled on/off switch row. */
export function ToggleRow({ label, description, value, onChange, mood = 'real', disabled }: {
  label: string; description?: string; value: boolean; onChange: (v: boolean) => void; mood?: Mood; disabled?: boolean;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: font.size.md, color: colors.ink, fontWeight: font.weight.medium }}>{label}</Text>
        {description ? <Text style={{ fontSize: font.size.xs, color: colors.muted }}>{description}</Text> : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: colors[mood].accent, false: colors.line }}
        thumbColor="#fff"
      />
    </View>
  );
}

/** − value + stepper. `format` renders the value. */
export function Stepper({ value, onChange, step = 1, min = -Infinity, max = Infinity, format = String, label, mood = 'real' }: {
  value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number;
  format?: (v: number) => string; label: string; mood?: Mood;
}) {
  const btn = (txt: string, delta: number) => {
    const next = Math.min(max, Math.max(min, value + delta));
    const disabled = next === value;
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${delta > 0 ? 'Increase' : 'Decrease'} ${label}`}
        disabled={disabled}
        onPress={() => onChange(next)}
        style={({ pressed }) => ({
          width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
          backgroundColor: colors[mood].tint, opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
        })}
      >
        <Text style={{ fontSize: 22, fontWeight: font.weight.bold, color: colors[mood].primary }}>{txt}</Text>
      </Pressable>
    );
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }} accessibilityLabel={label}>
      {btn('−', -step)}
      <Text style={{ minWidth: 90, textAlign: 'center', fontSize: font.size.lg, fontWeight: font.weight.bold, color: colors.ink, fontVariant: ['tabular-nums'] }}>{format(value)}</Text>
      {btn('+', step)}
    </View>
  );
}

/** Single-select chip group (wraps). */
export function ChipGroup<V extends string>({ value, options, onChange, mood = 'real', label }: {
  value: V | null; options: { value: V; label: string }[]; onChange: (v: V) => void; mood?: Mood; label?: string;
}) {
  return (
    <View style={{ gap: space.xs }}>
      {label ? <Text style={{ fontSize: font.size.sm, fontWeight: font.weight.semibold, color: colors.inkSoft }}>{label}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => {
          const active = o.value === value;
          return (
            <Pressable
              key={o.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              accessibilityLabel={o.label}
              onPress={() => onChange(o.value)}
              style={({ pressed }) => ({
                paddingHorizontal: space.md, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1,
                borderColor: active ? colors[mood].primary : colors.line,
                backgroundColor: active ? colors[mood].primary : colors.surface,
                opacity: pressed ? 0.8 : 1,
              })}
            >
              <Text style={{ color: active ? '#fff' : colors.inkSoft, fontWeight: font.weight.semibold, fontSize: font.size.sm }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Pressable list row with optional leading/trailing content and chevron. */
export function ListRow({ children, onPress, leading, trailing, chevron = !!onPress, accessibilityLabel, style }: {
  children: ReactNode; onPress?: () => void; leading?: ReactNode; trailing?: ReactNode; chevron?: boolean;
  accessibilityLabel?: string; style?: StyleProp<ViewStyle>;
}) {
  const inner = (
    <>
      {leading}
      <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
      {trailing}
      {chevron ? <Text style={{ color: colors.muted, fontSize: 20, marginLeft: 2 }}>›</Text> : null}
    </>
  );
  const base: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md };
  if (!onPress) return <View style={[base, style]}>{inner}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [base, { opacity: pressed ? 0.7 : 1 }, style]}>
      {inner}
    </Pressable>
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  return <View style={{ height: 1, backgroundColor: colors.line, marginLeft: inset }} />;
}
