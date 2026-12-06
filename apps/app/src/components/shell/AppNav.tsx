import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, type Href } from 'expo-router';
import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Avatar, CountBadge, colors, font, radius, shadow, space } from '@familydream/ui';
import { useAuth } from '@/lib/auth';
import { useApiQuery } from '@/lib/api';
import { useUnreadNotifications } from './AccountButton';
import { SIDEBAR_WIDTH } from './layout';
import type { NavItem } from './nav';

function usePendingApprovals(): number {
  const { isParent } = useAuth();
  const q = useApiQuery('approvals', {}, { enabled: isParent, refetchInterval: 30_000 });
  return isParent ? q.data?.length ?? 0 : 0;
}

function useTabPress(props: BottomTabBarProps) {
  const current = props.state.routes[props.state.index]?.name;
  return (item: NavItem) => {
    const route = props.state.routes.find((r) => r.name === item.name);
    if (item.name === current) {
      // re-pressing the active tab returns to its root screen
      router.navigate(`/${item.name}` as Href);
      return;
    }
    if (route) props.navigateToTab(route.key);
    else router.navigate(`/${item.name}` as Href);
  };
}

/** Phone / tablet bottom tab bar. */
export function BottomBar({ items, ...props }: BottomTabBarProps & { items: NavItem[] }) {
  const insets = useSafeAreaInsets();
  const current = props.state.routes[props.state.index]?.name;
  const pending = usePendingApprovals();
  const onPress = useTabPress(props);
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row', backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.line,
        paddingBottom: Math.max(insets.bottom, space.sm), paddingTop: space.sm,
      }}
    >
      {items.map((it) => {
        const active = it.name === current;
        const tint = active ? colors[it.mood].primary : colors.muted;
        const badge = it.name === 'family' ? pending : 0;
        return (
          <Pressable
            key={it.name}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={badge ? `${it.label}, ${badge} pending approvals` : it.label}
            onPress={() => onPress(it)}
            style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 2, paddingVertical: 4, opacity: pressed ? 0.7 : 1 })}
          >
            <View>
              <View style={{ paddingHorizontal: 14, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: active ? colors[it.mood].tint : 'transparent' }}>
                <Text style={{ fontSize: 22 }}>{it.icon}</Text>
              </View>
              {badge ? <View style={{ position: 'absolute', top: -4, right: -2 }}><CountBadge count={badge} /></View> : null}
            </View>
            <Text style={{ fontSize: 11, fontWeight: active ? font.weight.bold : font.weight.medium, color: tint }}>{it.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Desktop web left sidebar. */
export function SideNav({ items, ...props }: BottomTabBarProps & { items: NavItem[] }) {
  const { user, family, signOut, isParent } = useAuth();
  const current = props.state.routes[props.state.index]?.name;
  const pending = usePendingApprovals();
  const unread = useUnreadNotifications();
  const onPress = useTabPress(props);
  const onAccount = current === 'account';
  const onBell = current === 'notifications';
  return (
    <View
      accessibilityRole="navigation"
      style={{ width: SIDEBAR_WIDTH, height: '100%', backgroundColor: colors.surface, borderRightWidth: 1, borderRightColor: colors.line, padding: space.lg, gap: space.lg }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm, paddingTop: space.sm }}>
        <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: colors.real.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 18 }}>🌱</Text>
        </View>
        <Text style={{ fontSize: font.size.lg, fontWeight: font.weight.heavy, color: colors.real.primary, letterSpacing: -0.3 }}>FamilyDream</Text>
      </View>

      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Account settings for ${user?.displayName ?? ''}`}
        onPress={() => router.navigate('/account' as Href)}
        style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
          flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md,
          backgroundColor: onAccount ? colors.real.tint : hovered ? colors.line : colors.bg, opacity: pressed ? 0.8 : 1,
        })}
      >
        <Avatar emoji={user?.avatar ?? '🙂'} size={40} bg={colors.surface} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontWeight: font.weight.bold, color: colors.ink, fontSize: font.size.md }}>{user?.displayName ?? ''}</Text>
          <Text numberOfLines={1} style={{ color: colors.muted, fontSize: font.size.xs }}>{isParent ? 'Parent' : 'Kid'} · {family?.name ?? ''}</Text>
        </View>
        <Text style={{ color: colors.muted, fontSize: font.size.sm }}>⚙️</Text>
      </Pressable>

      <View style={{ gap: 4 }} accessibilityRole="tablist">
        {items.map((it) => {
          const active = it.name === current;
          const badge = it.name === 'family' ? pending : 0;
          return (
            <Pressable
              key={it.name}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={badge ? `${it.label}, ${badge} pending approvals` : it.label}
              onPress={() => onPress(it)}
              style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
                flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, paddingHorizontal: space.md,
                borderRadius: radius.md,
                backgroundColor: active ? colors[it.mood].tint : hovered ? colors.bg : 'transparent',
                opacity: pressed ? 0.8 : 1,
              })}
            >
              <Text style={{ fontSize: 18 }}>{it.icon}</Text>
              <Text style={{ flex: 1, fontSize: font.size.md, fontWeight: active ? font.weight.bold : font.weight.medium, color: active ? colors[it.mood].primary : colors.inkSoft }}>{it.label}</Text>
              <CountBadge count={badge} />
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: onBell }}
          accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'}
          onPress={() => router.navigate('/notifications' as Href)}
          style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
            flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10, paddingHorizontal: space.md,
            borderRadius: radius.md, backgroundColor: onBell ? colors.real.tint : hovered ? colors.bg : 'transparent', opacity: pressed ? 0.8 : 1,
          })}
        >
          <Text style={{ fontSize: 18 }}>🔔</Text>
          <Text style={{ flex: 1, fontSize: font.size.md, fontWeight: onBell ? font.weight.bold : font.weight.medium, color: onBell ? colors.real.primary : colors.inkSoft }}>Notifications</Text>
          <CountBadge count={unread} />
        </Pressable>
      </View>

      {isParent ? (
        <View style={{ padding: space.md, borderRadius: radius.md, backgroundColor: colors.real.tint, gap: 2 }}>
          <Text style={{ fontSize: font.size.xs, fontWeight: font.weight.bold, color: colors.real.primary }}>Two modes</Text>
          <Text style={{ fontSize: font.size.xs, color: colors.inkSoft }}>Home & Family are your real money. Play & Learn are the family game.</Text>
        </View>
      ) : null}

      <View style={{ flex: 1 }} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Sign out"
        onPress={() => { void signOut(); }}
        style={({ pressed }) => ({ paddingVertical: 10, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, opacity: pressed ? 0.7 : 1, ...shadow.card, shadowOpacity: 0 })}
      >
        <Text style={{ color: colors.inkSoft, fontWeight: font.weight.semibold }}>↩  Sign out</Text>
      </Pressable>
    </View>
  );
}
