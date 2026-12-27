import { View } from 'react-native';
import type { CashOut, StoreOrder } from '@familydream/schemas';
import { Avatar, Button, Divider, Row, T, colors, space } from '@familydream/ui';
import { useApiMutation } from '@/lib/api';
import { FormError } from '@/components/shell/Page';
import { money } from '@/components/real/format';

interface Owed { id: string; avatar: string; what: string; kid: string; note: string }

/** approved cash-outs a parent still has to hand over */
export function CashOwedList({ items }: { items: CashOut[] }) {
  const done = useApiMutation('markCashDelivered', { invalidate: ['listCashOuts', 'checkIn', 'notifications'] });
  return <OwedList items={items.map((c) => ({ id: c.id, avatar: c.avatar, what: money(c.amountCents), kid: c.displayName, note: c.memo }))} done={done} />;
}

/** approved store rewards a parent still has to hand over */
export function StoreOwedList({ items }: { items: StoreOrder[] }) {
  const done = useApiMutation('markStoreDelivered', { invalidate: ['listStoreOrders', 'checkIn', 'notifications'] });
  return <OwedList items={items.map((o) => ({ id: o.id, avatar: o.avatar, what: o.title, kid: o.displayName, note: `Paid ${money(o.amountCents)}` }))} done={done} />;
}

function OwedList({ items, done }: { items: Owed[]; done: ReturnType<typeof useApiMutation<'markCashDelivered'>> | ReturnType<typeof useApiMutation<'markStoreDelivered'>> }) {
  return (
    <View>
      <FormError error={done.error} />
      {items.map((o, i) => (
        <View key={o.id}>
          {i ? <Divider inset={48} /> : null}
          <Row gap={space.md} wrap style={{ paddingVertical: space.sm }}>
            <Avatar emoji={o.avatar} size={36} bg={colors.play.tint} />
            <View style={{ flex: 1, minWidth: 140 }}>
              <T variant="label" color={colors.ink}>{o.what} for {o.kid}</T>
              {o.note ? <T variant="caption" numberOfLines={1}>{o.note}</T> : null}
            </View>
            <Button
              title="Handed over"
              icon="✓"
              kind="secondary"
              accessibilityLabel={`Mark ${o.what} for ${o.kid} as handed over`}
              loading={done.isPending && done.variables?.params?.id === o.id}
              onPress={() => done.mutate({ params: { id: o.id } })}
            />
          </Row>
        </View>
      ))}
    </View>
  );
}
