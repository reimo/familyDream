import type { ReactNode } from 'react';
import { Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, font, radius, space } from '@familydream/ui';

/**
 * Big-target − / + stepper (slider stand-in, no extra dependency).
 * `step` may be a function of the current value for adaptive steps.
 */
export function PlayStepper({ label, value, onChange, min = 0, max = Number.MAX_SAFE_INTEGER, step = 1, format = String }: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number | ((v: number, dir: 1 | -1) => number);
  format?: (v: number) => string;
}) {
  const set = (dir: 1 | -1) => {
    const s = typeof step === 'function' ? step(value, dir) : step;
    const next = Math.max(min, Math.min(max, Math.round((value + dir * s) * 1e6) / 1e6));
    if (next !== value) onChange(next);
  };
  return (
    <View style={{ gap: space.xs, flex: 1, minWidth: 150 }}>
      <Text style={{ fontSize: font.size.sm, fontWeight: font.weight.semibold, color: colors.inkSoft }}>{label}</Text>
      <View
        style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: colors.play.tint, borderRadius: radius.md, padding: 4 }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: format(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => set(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      >
        <StepButton text="−" onPress={() => set(-1)} disabled={value <= min} label={`Less ${label}`} />
        <Text style={{ flex: 1, textAlign: 'center', fontSize: font.size.lg, fontWeight: font.weight.bold, color: colors.ink, fontVariant: ['tabular-nums'] }}>
          {format(value)}
        </Text>
        <StepButton text="+" onPress={() => set(1)} disabled={value >= max} label={`More ${label}`} />
      </View>
    </View>
  );
}

function StepButton({ text, onPress, disabled, label }: { text: string; onPress: () => void; disabled?: boolean; label: string }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => ({
        width: 46, height: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center',
        backgroundColor: colors.surface, opacity: disabled ? 0.35 : pressed ? 0.7 : 1,
      })}
    >
      <Text style={{ fontSize: 24, fontWeight: font.weight.bold, color: colors.purple, lineHeight: 28 }}>{text}</Text>
    </Pressable>
  );
}

/** Tap-to-select chip row (single choice) with optional per-option colour. */
export function ChipSelect<V extends string | number>({ label, value, options, onChange, style }: {
  label?: string;
  value: V | null;
  options: { value: V; label: string; color?: string }[];
  onChange: (v: V) => void;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[{ gap: space.xs }, style]}>
      {label ? <Text style={{ fontSize: font.size.sm, fontWeight: font.weight.semibold, color: colors.inkSoft }}>{label}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map((o) => {
          const active = o.value === value;
          const c = o.color ?? colors.purple;
          return (
            <Pressable
              key={String(o.value)}
              onPress={() => onChange(o.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active, checked: active }}
              accessibilityLabel={o.label}
              style={({ pressed }) => ({
                minHeight: 42, paddingHorizontal: 14, borderRadius: radius.pill, justifyContent: 'center',
                borderWidth: 2, borderColor: active ? c : colors.line,
                backgroundColor: active ? `${c}1A` : colors.surface, opacity: pressed ? 0.8 : 1,
              })}
            >
              <Text style={{ fontSize: font.size.sm, fontWeight: font.weight.bold, color: active ? c : colors.inkSoft }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Coloured notice strip (celebration, info, warning). */
export function Banner({ emoji, title, body, color = colors.purple, children, style }: {
  emoji?: string; title: string; body?: string; color?: string; children?: ReactNode; style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      accessibilityRole="summary"
      style={[{ flexDirection: 'row', gap: space.md, alignItems: 'center', padding: space.lg, borderRadius: radius.lg, backgroundColor: `${color}18`, borderWidth: 1, borderColor: `${color}40` }, style]}
    >
      {emoji ? <Text style={{ fontSize: 30 }}>{emoji}</Text> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: font.size.md, fontWeight: font.weight.bold, color: colors.ink }}>{title}</Text>
        {body ? <Text style={{ fontSize: font.size.sm, color: colors.inkSoft, lineHeight: 20 }}>{body}</Text> : null}
        {children}
      </View>
    </View>
  );
}
