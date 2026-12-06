import { Children, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import { Button, Card, Skeleton, T, colors, font, space } from '@familydream/ui';
import { CONTENT_MAX_WIDTH, useLayout } from './layout';
import { errorMessage } from './errors';
import { AccountButton } from './AccountButton';

/**
 * Scrollable parent page: safe-area aware, centered max width on desktop,
 * optional back link, title, subtitle and header actions.
 */
export function Page({ title, subtitle, back, actions, children, onRefresh, refreshing = false, eyebrow, account }: {
  title: string; subtitle?: string; eyebrow?: string;
  /** show the avatar / sign-out pill top-right on phones (desktop has it in the sidebar) */
  account?: boolean;
  /** fallback href for the back link (used when there is no history) */
  back?: Href; actions?: ReactNode; children: ReactNode;
  onRefresh?: () => void; refreshing?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { isDesktop, isTablet } = useLayout();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{
        width: '100%', maxWidth: CONTENT_MAX_WIDTH, alignSelf: 'center',
        paddingHorizontal: isTablet ? space.xxl : space.lg,
        paddingTop: (isDesktop ? space.xxl : insets.top + space.lg),
        paddingBottom: space.xxl * 2,
        gap: space.lg,
      }}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.real.primary} /> : undefined}
    >
      <View style={{ gap: space.xs }}>
        {back || (account && !isDesktop) ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 28 }}>
            {back ? <BackLink fallback={back} /> : <View />}
            {account && !isDesktop ? <AccountButton /> : null}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.md, flexWrap: 'wrap' }}>
          <View style={{ flexShrink: 1, gap: 2 }}>
            {eyebrow ? <T variant="caption" style={{ letterSpacing: 1 }}>{eyebrow.toUpperCase()}</T> : null}
            <T variant="title" style={isTablet ? { fontSize: 30 } : null}>{title}</T>
            {subtitle ? <T>{subtitle}</T> : null}
          </View>
          {actions ? <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap', maxWidth: '100%' }}>{actions}</View> : null}
        </View>
      </View>
      {children}
    </ScrollView>
  );
}

export function BackLink({ fallback, label = 'Back' }: { fallback: Href; label?: string }) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback))}
      hitSlop={10}
      style={({ pressed }) => ({ alignSelf: 'flex-start', opacity: pressed ? 0.6 : 1, paddingVertical: 4 })}
    >
      <Text style={{ color: colors.real.accent, fontWeight: font.weight.semibold, fontSize: font.size.sm }}>‹ {label}</Text>
    </Pressable>
  );
}

/** Responsive grid: `columns` on wide screens, 1 on phones. `span` lets the first child take more space. */
export function Grid({ children, columns, gap = space.lg, style, dense }: { children: ReactNode; columns?: number; gap?: number; style?: StyleProp<ViewStyle>; dense?: boolean }) {
  const layout = useLayout();
  // `dense`: small cards (stats) may use all requested columns whenever the screen isn't phone-sized
  const cols = dense && layout.columns >= 2 ? (columns ?? layout.columns) : Math.min(columns ?? layout.columns, layout.columns);
  const items = Children.toArray(children).filter(Boolean);
  if (cols <= 1) return <View style={[{ gap }, style]}>{items}</View>;
  const rows: ReactNode[][] = [];
  for (let i = 0; i < items.length; i += cols) rows.push(items.slice(i, i + cols));
  return (
    <View style={[{ gap }, style]}>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: 'row', gap, alignItems: 'stretch' }}>
          {r.map((c, j) => <View key={j} style={{ flex: 1, minWidth: 0 }}>{c}</View>)}
          {Array.from({ length: cols - r.length }).map((_, k) => <View key={`pad${k}`} style={{ flex: 1 }} />)}
        </View>
      ))}
    </View>
  );
}

/** Two columns with custom weights on desktop; stacked on phones. */
export function Split({ left, right, weights = [3, 2], gap = space.lg }: { left: ReactNode; right: ReactNode; weights?: [number, number]; gap?: number }) {
  const { columns } = useLayout();
  if (columns < 2) return <View style={{ gap }}>{left}{right}</View>;
  return (
    <View style={{ flexDirection: 'row', gap, alignItems: 'flex-start' }}>
      <View style={{ flex: weights[0], minWidth: 0, gap }}>{left}</View>
      <View style={{ flex: weights[1], minWidth: 0, gap }}>{right}</View>
    </View>
  );
}

export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm }}>
      <T variant="heading">{title}</T>
      {action}
    </View>
  );
}

/** Small text link-button for card headers. */
export function TextLink({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={title} onPress={onPress} hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
      <Text style={{ color: colors.real.accent, fontWeight: font.weight.semibold, fontSize: font.size.sm }}>{title} ›</Text>
    </Pressable>
  );
}

export function LoadingCards({ count = 3 }: { count?: number }) {
  return (
    <Grid>
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i} style={{ gap: space.md }}>
          <Skeleton width="40%" height={12} />
          <Skeleton width="70%" height={28} />
          <Skeleton height={12} />
          <Skeleton width="85%" height={12} />
        </Card>
      ))}
    </Grid>
  );
}

export function Spinner() {
  return (
    <View style={{ padding: space.xxl, alignItems: 'center' }}>
      <ActivityIndicator color={colors.real.primary} accessibilityLabel="Loading" />
    </View>
  );
}

export function ErrorCard({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <Card tint="#FDECEB" style={{ gap: space.sm }}>
      <T variant="label" color={colors.negative}>Couldn't load this</T>
      <T>{errorMessage(error)}</T>
      {onRetry ? <Button title="Try again" kind="secondary" onPress={onRetry} style={{ alignSelf: 'flex-start' }} /> : null}
    </Card>
  );
}

/** Renders loading skeleton / error / content for a query. */
export function QueryView<D>({ query, children, skeleton }: {
  query: { data: D | undefined; isPending: boolean; error: unknown; refetch: () => unknown };
  children: (data: D) => ReactNode; skeleton?: ReactNode;
}) {
  if (query.error && !query.data) return <ErrorCard error={query.error} onRetry={() => query.refetch()} />;
  if (query.isPending || query.data === undefined) return <>{skeleton ?? <LoadingCards />}</>;
  return <>{children(query.data)}</>;
}

/** Inline form error banner. */
export function FormError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: '#FDECEB', borderRadius: 10, padding: space.md }}>
      <T color={colors.negative} variant="label">{typeof error === 'string' ? error : errorMessage(error)}</T>
    </View>
  );
}
