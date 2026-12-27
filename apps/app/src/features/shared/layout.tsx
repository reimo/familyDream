import { Children, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, Field, Row, T, breakpoints, colors, font, inUnit, radius, space, amountToInput, example, formatAmount, scaled } from '@familydream/ui';
import { fmt, parseDollars } from './util';

export function useWide() {
  const { width } = useWindowDimensions();
  return { wide: width >= breakpoints.tablet, desktop: width >= breakpoints.desktop, width };
}

/** Scrollable page with play background, centered max width on desktop. */
export function Page({ children, topInset = false, onRefresh, refreshing = false }: {
  children: ReactNode; topInset?: boolean; onRefresh?: () => void; refreshing?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { wide } = useWide();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{
        paddingHorizontal: wide ? space.xl : space.lg,
        paddingTop: (topInset ? insets.top : 0) + space.lg,
        paddingBottom: insets.bottom + space.xxl * 2,
        gap: space.lg,
        width: '100%',
        maxWidth: 1120,
        alignSelf: 'center',
      }}
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.purple} /> : undefined}
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

/** Two columns on wide screens, stacked on phones. Children are distributed left/right alternately unless `split` given. */
export function Columns({ children, split, gap = space.lg }: { children: ReactNode; split?: number; gap?: number }) {
  const { wide } = useWide();
  const items = Children.toArray(children);
  if (!wide) return <View style={{ gap }}>{items}</View>;
  const cut = split ?? Math.ceil(items.length / 2);
  return (
    <View style={{ flexDirection: 'row', gap, alignItems: 'flex-start' }}>
      <View style={{ flex: 1, gap, minWidth: 0 }}>{items.slice(0, cut)}</View>
      <View style={{ flex: 1, gap, minWidth: 0 }}>{items.slice(cut)}</View>
    </View>
  );
}

/** Grid of equal tiles: `cols` on wide, `phoneCols` on phones. */
export function Grid({ children, cols = 4, phoneCols = 2, gap = space.md }: { children: ReactNode; cols?: number; phoneCols?: number; gap?: number }) {
  const { wide } = useWide();
  const n = wide ? cols : phoneCols;
  const items = Children.toArray(children);
  const rows: ReactNode[][] = [];
  for (let i = 0; i < items.length; i += n) rows.push(items.slice(i, i + n));
  return (
    <View style={{ gap }}>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: 'row', gap }}>
          {r.map((c, j) => <View key={j} style={{ flex: 1, minWidth: 0 }}>{c}</View>)}
          {Array.from({ length: n - r.length }).map((_, j) => <View key={`pad${j}`} style={{ flex: 1 }} />)}
        </View>
      ))}
    </View>
  );
}

export function SectionTitle({ children, emoji, right }: { children: ReactNode; emoji?: string; right?: ReactNode }) {
  return (
    <Row style={{ justifyContent: 'space-between' }}>
      <T variant="heading">{emoji ? `${emoji}  ` : ''}{children}</T>
      {right}
    </Row>
  );
}

/** One-sentence plain-language takeaway under a chart. */
export function Takeaway({ children }: { children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.sm, backgroundColor: colors.play.tint, borderRadius: radius.md, padding: space.md }}>
      <Text style={{ fontSize: 16 }}>💡</Text>
      <Text style={{ flex: 1, fontSize: font.size.sm, color: colors.ink, lineHeight: 20 }}>{children}</Text>
    </View>
  );
}

export function ChartFallback({ height = 160, text = 'This chart is warming up — check back soon!' }: { height?: number; text?: string }) {
  return (
    <View style={{ height, borderRadius: radius.md, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', padding: space.lg }}>
      <Text style={{ fontSize: 28 }}>📈</Text>
      <T variant="caption" style={{ textAlign: 'center' }}>{text}</T>
    </View>
  );
}

/** Loading / error wrapper for queries. */
export function QueryGate({ loading, error, onRetry, children }: { loading: boolean; error: unknown; onRetry?: () => void; children: () => ReactNode }) {
  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xxl, backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.purple} size="large" />
      </View>
    );
  }
  if (error) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, padding: space.lg, justifyContent: 'center' }}>
        <Card style={{ alignItems: 'center', gap: space.md, maxWidth: 480, alignSelf: 'center', width: '100%' }}>
          <Text style={{ fontSize: 40 }}>🙈</Text>
          <T variant="heading">Oops, we couldn't load this</T>
          <T style={{ textAlign: 'center' }}>{error instanceof Error ? error.message : 'Something went wrong.'}</T>
          {onRetry ? <Button title="Try again" mood="play" onPress={onRetry} /> : null}
        </Card>
      </View>
    );
  }
  return <>{children()}</>;
}

/** Money amount text input + quick chips. Value is the raw text; use parseDollars for cents. */
export function AmountInput({ value, onChange, label = 'How much?', quick = [100, 500, 1000].map(scaled), max }: {
  value: string; onChange: (t: string) => void; label?: string; quick?: number[]; max?: number;
}) {
  const cents = parseDollars(value);
  const over = max != null && cents != null && cents > max;
  return (
    <View style={{ gap: space.sm }}>
      <Field
        label={label}
        value={value}
        onChangeText={onChange}
        placeholder={formatAmount(0)}
        keyboardType="decimal-pad"
        inputMode="decimal"
        accessibilityLabel={inUnit(label)}
        error={over ? `You only have ${fmt(max!)}` : value && cents == null ? `Type an amount like ${example(500)}` : null}
        style={{ fontSize: font.size.xl, fontWeight: font.weight.bold, fontVariant: ['tabular-nums'] }}
      />
      <Row wrap gap={space.sm}>
        {quick.map((q) => (
          <Chip key={q} label={fmt(q, { compact: true })} onPress={() => onChange(amountToInput(q).replace(/\.0+$/, ''))} />
        ))}
        {max != null && max > 0 ? <Chip label="All of it" onPress={() => onChange(amountToInput(max))} /> : null}
      </Row>
    </View>
  );
}

export function Chip({ label, onPress, color = colors.purple, style }: { label: string; onPress: () => void; color?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [{ minHeight: 40, paddingHorizontal: 14, justifyContent: 'center', borderRadius: radius.pill, backgroundColor: `${color}18`, opacity: pressed ? 0.7 : 1 }, style]}
    >
      <Text style={{ color, fontWeight: font.weight.bold, fontSize: font.size.sm }}>{label}</Text>
    </Pressable>
  );
}

/** Big tappable card that navigates somewhere. */
export function NavCard({ emoji, title, body, color = colors.purple, onPress, right }: {
  emoji: string; title: string; body?: string; color?: string; onPress: () => void; right?: ReactNode;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" accessibilityLabel={title} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.99 : 1 }] })}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, borderLeftWidth: 5, borderLeftColor: color }}>
        <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: `${color}1F`, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 24 }}>{emoji}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T variant="heading" style={{ fontSize: font.size.md }}>{title}</T>
          {body ? <T variant="caption" style={{ fontSize: font.size.sm }}>{body}</T> : null}
        </View>
        {right ?? <Text style={{ fontSize: 22, color: colors.muted }}>›</Text>}
      </Card>
    </Pressable>
  );
}
