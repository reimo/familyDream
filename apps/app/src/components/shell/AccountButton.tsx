import { Alert, Platform, Pressable, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import { Avatar, CountBadge, colors, font, radius, space } from '@familydream/ui';
import { useApiQuery } from '@/lib/api';
import { useAuth } from '@/lib/auth';

export function confirmAction(title: string, message: string, ok: string, onOk: () => void) {
  if (Platform.OS === 'web') {
    if (globalThis.confirm?.(`${title}\n\n${message}`)) onOk();
    return;
  }
  Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: ok, style: 'destructive', onPress: onOk }]);
}

/** unread in-app notifications for the signed-in member (polled; invalidated by any 'notifications' mutation) */
export function useUnreadNotifications(): number {
  const { status } = useAuth();
  const q = useApiQuery('notifications', { query: { unreadOnly: 'true' } }, { enabled: status === 'signedIn', refetchInterval: 30_000 });
  return q.data?.unread ?? 0;
}

/** Bell with an unread badge; opens /notifications. */
export function NotificationBell({ size = 36 }: { size?: number }) {
  const unread = useUnreadNotifications();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread ? `Notifications, ${unread} unread` : 'Notifications'}
      onPress={() => router.navigate('/notifications' as Href)}
      style={({ pressed }) => ({ width: size, height: size, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, opacity: pressed ? 0.7 : 1 })}
    >
      <Text style={{ fontSize: size * 0.48 }}>🔔</Text>
      {unread ? <View style={{ position: 'absolute', top: -4, right: -6 }}><CountBadge count={unread} /></View> : null}
    </Pressable>
  );
}

/** Phone header: notifications bell + avatar pill that opens the Account screen (sign out lives there). */
export function AccountButton() {
  const { user } = useAuth();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
      <NotificationBell />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Account for ${user?.displayName ?? ''}`}
        onPress={() => router.navigate('/account' as Href)}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: 4, paddingRight: space.md, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, opacity: pressed ? 0.7 : 1 })}
      >
        <Avatar emoji={user?.avatar ?? '🙂'} size={28} />
        <Text style={{ fontSize: font.size.xs, color: colors.inkSoft, fontWeight: font.weight.semibold }}>Account</Text>
      </Pressable>
    </View>
  );
}
