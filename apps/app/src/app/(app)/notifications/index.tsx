import { Pressable, Text, View } from 'react-native';
import { router, type Href } from 'expo-router';
import type { Notification } from '@familydream/schemas';
import { Button, Card, EmptyState, T, colors, font, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { FormError, Page, QueryView } from '@/components/shell/Page';
import { KIND_EMOJI, timeAgo } from '@/features/notifications/util';

export default function NotificationsScreen() {
  const q = useApiQuery('notifications', {}, { refetchInterval: 30_000 });
  const markRead = useApiMutation('markNotificationsRead', { invalidate: ['notifications'] });
  const unread = q.data?.unread ?? 0;

  const open = (n: Notification) => {
    if (!n.readAt) markRead.mutate({ body: { ids: [n.id] } });
    if (n.link) router.push(n.link as Href);
  };

  return (
    <Page
      title="Notifications 🔔"
      subtitle={unread ? `${unread} new` : "You're all caught up"}
      account
      onRefresh={() => q.refetch()}
      refreshing={q.isRefetching}
      actions={unread ? <Button title="Mark all read" kind="secondary" icon="✓" onPress={() => markRead.mutate({ body: {} })} loading={markRead.isPending} /> : null}
    >
      <FormError error={markRead.error} />
      <QueryView query={q}>
        {({ items }) =>
          items.length === 0 ? (
            <Card><EmptyState emoji="📭" title="Nothing here yet" body="Approvals, rewards, trophies and reached goals will show up here." /></Card>
          ) : (
            <Card style={{ paddingVertical: space.xs, paddingHorizontal: 0 }}>
              {items.map((n, i) => <NotificationRow key={n.id} n={n} first={i === 0} onPress={() => open(n)} />)}
            </Card>
          )
        }
      </QueryView>
    </Page>
  );
}

function NotificationRow({ n, first, onPress }: { n: Notification; first: boolean; onPress: () => void }) {
  const unread = !n.readAt;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? 'Unread: ' : ''}${n.title}. ${n.body}. ${timeAgo(n.createdAt)}`}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: space.md,
        paddingVertical: space.md,
        paddingHorizontal: space.lg,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: colors.line,
        backgroundColor: pressed ? colors.surfaceAlt : unread ? `${colors.purple}0D` : 'transparent',
      })}
    >
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 20 }}>{KIND_EMOJI[n.kind] ?? '🔔'}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ color: colors.ink, fontSize: font.size.md, fontWeight: unread ? font.weight.heavy : font.weight.semibold }}>{n.title}</Text>
        {n.body ? <T variant="caption" color={colors.inkSoft}>{n.body}</T> : null}
        <T variant="caption">{timeAgo(n.createdAt)}{n.link ? ' · Tap to open' : ''}</T>
      </View>
      {unread ? <View accessibilityLabel="Unread" style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.purple, marginTop: 6 }} /> : null}
    </Pressable>
  );
}
