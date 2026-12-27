import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type TextStyle, type ViewStyle } from 'react-native';
import { formatAmount } from './money';
import { colors, font, radius, shadow, space } from './tokens';

export type Mood = 'real' | 'play';

export function Screen({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flex: 1, backgroundColor: colors.bg }, style]}>{children}</View>;
}

export function Card({ children, style, padded = true, tint }: { children: ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean; tint?: string }) {
  return (
    <View style={[styles.card, padded && { padding: space.lg }, tint ? { backgroundColor: tint } : null, style]}>
      {children}
    </View>
  );
}

type TextVariant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'caption';
const textStyles: Record<TextVariant, TextStyle> = {
  display: { fontSize: font.size.xxl, fontWeight: font.weight.heavy, color: colors.ink, letterSpacing: -0.5 },
  title: { fontSize: font.size.xl, fontWeight: font.weight.bold, color: colors.ink, letterSpacing: -0.3 },
  heading: { fontSize: font.size.lg, fontWeight: font.weight.semibold, color: colors.ink },
  body: { fontSize: font.size.md, color: colors.inkSoft, lineHeight: 22 },
  label: { fontSize: font.size.sm, fontWeight: font.weight.semibold, color: colors.inkSoft },
  caption: { fontSize: font.size.xs, color: colors.muted },
};
export function T({ variant = 'body', children, style, color, numberOfLines, accessibilityRole }: { variant?: TextVariant; children: ReactNode; style?: StyleProp<TextStyle>; color?: string; numberOfLines?: number; accessibilityRole?: TextProps['accessibilityRole'] }) {
  return <Text accessibilityRole={accessibilityRole ?? (variant === 'display' || variant === 'title' || variant === 'heading' ? 'header' : undefined)} numberOfLines={numberOfLines} style={[textStyles[variant], color ? { color } : null, style]}>{children}</Text>;
}

/** Formats integer cents. Pass `signed` to colour +/-. */
export function Money({ cents, variant = 'heading', signed = false, style }: { cents: number; variant?: TextVariant; signed?: boolean; style?: StyleProp<TextStyle> }) {
  const sign = cents < 0 ? '−' : signed && cents > 0 ? '+' : '';
  const color = signed ? (cents < 0 ? colors.negative : cents > 0 ? colors.positive : undefined) : undefined;
  return <T variant={variant} color={color} style={[{ fontVariant: ['tabular-nums'] }, style]}>{sign}{formatAmount(cents)}</T>;
}

export function Button({ title, onPress, kind = 'primary', mood = 'real', disabled, loading, icon, style, accessibilityLabel = title }: {
  title: string; onPress?: () => void; kind?: 'primary' | 'secondary' | 'ghost' | 'danger'; mood?: Mood;
  disabled?: boolean; loading?: boolean; icon?: string; style?: StyleProp<ViewStyle>;
  /** when the title alone is unclear out of context ("Remove" in a list) */
  accessibilityLabel?: string;
}) {
  const main = kind === 'danger' ? colors.negative : colors[mood].primary;
  const bg = kind === 'primary' || kind === 'danger' ? main : kind === 'secondary' ? colors[mood].tint : 'transparent';
  const fg = kind === 'primary' || kind === 'danger' ? '#fff' : main;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [styles.button, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 }, style]}
    >
      {loading ? <ActivityIndicator color={fg} /> : (
        <Text style={{ color: fg, fontWeight: font.weight.bold, fontSize: font.size.md }}>{icon ? `${icon}  ` : ''}{title}</Text>
      )}
    </Pressable>
  );
}

export function Field({ label, error, ...props }: TextInputProps & { label: string; error?: string | null }) {
  return (
    <View style={{ gap: space.xs }}>
      <T variant="label">{label}</T>
      <TextInput placeholderTextColor={colors.muted} {...props} style={[styles.input, error ? { borderColor: colors.negative } : null, props.style]} />
      {error ? <T variant="caption" color={colors.negative}>{error}</T> : null}
    </View>
  );
}

export function ProgressBar({ value, color = colors.green, height = 10, track = colors.line }: { value: number; color?: string; height?: number; track?: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <View style={{ height, borderRadius: height, backgroundColor: track, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(pct) }}>
      <View style={{ width: `${pct}%`, height, borderRadius: height, backgroundColor: color }} />
    </View>
  );
}

export function Pill({ text, color = colors.blue, bg }: { text: string; color?: string; bg?: string }) {
  return (
    <View style={{ alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: bg ?? `${color}1F` }}>
      <Text style={{ color, fontSize: font.size.xs, fontWeight: font.weight.bold }}>{text}</Text>
    </View>
  );
}

export function Row({ children, gap = space.md, style, wrap }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle>; wrap?: boolean }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, wrap && { flexWrap: 'wrap' }, style]}>{children}</View>;
}

export function Stat({ label, cents, sub, signed }: { label: string; cents: number; sub?: string; signed?: boolean }) {
  return (
    <View style={{ gap: 2 }}>
      <T variant="caption">{label.toUpperCase()}</T>
      <Money cents={cents} variant="title" signed={signed} />
      {sub ? <T variant="caption">{sub}</T> : null}
    </View>
  );
}

export function SegmentedControl<V extends string>({ value, options, onChange, mood = 'real' }: { value: V; options: { value: V; label: string }[]; onChange: (v: V) => void; mood?: Mood }) {
  return (
    <View style={styles.segment}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="button" accessibilityState={{ selected: active }}
            style={[styles.segmentItem, active && { backgroundColor: colors.surface, ...shadow.card }]}>
            <Text style={{ fontWeight: font.weight.semibold, color: active ? colors[mood].primary : colors.inkSoft }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function EmptyState({ emoji, title, body }: { emoji: string; title: string; body?: string }) {
  return (
    <View style={{ alignItems: 'center', padding: space.xl, gap: space.sm }}>
      <Text style={{ fontSize: 40 }}>{emoji}</Text>
      <T variant="heading">{title}</T>
      {body ? <T style={{ textAlign: 'center' }}>{body}</T> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, ...shadow.card },
  button: { minHeight: 48, paddingHorizontal: space.xl, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  input: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 12, fontSize: font.size.md, color: colors.ink, backgroundColor: colors.surface },
  segment: { flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: 4, gap: 4 },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radius.sm },
});
