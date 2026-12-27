import { Text, View } from 'react-native';
import type { StoreItem, StoreOrder } from '@familydream/schemas';
import { Button, Card, EmptyState, Pill, ProgressBar, Row, T, colors, font, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { REQUEST_STATE } from '@/features/game/components';
import { availableIn, errorMessage, useBand, useGame, useViewing } from '@/features/game/hooks';
import { Columns, Page, QueryGate, SectionTitle } from '@/features/shared/layout';
import { fmt, say } from '@/features/shared/util';

/** The family store: a kid asks for a reward, a parent approves (the price leaves Spend), then hands it over. */
export default function StoreScreen() {
  const { userId, readOnly } = useViewing();
  const game = useGame(userId);
  const items = useApiQuery('listStoreItems');
  const orders = useApiQuery('listStoreOrders', userId ? { query: { userId } } : {});
  const ask = useApiMutation('requestStoreItem');
  const band = useBand(game.data?.member);
  const refetch = () => { void game.refetch(); void items.refetch(); void orders.refetch(); };

  return (
    <QueryGate loading={game.isLoading || items.isLoading || orders.isLoading} error={game.error ?? items.error ?? orders.error} onRetry={refetch}>
      {() => {
        const o = game.data!;
        const canBuy = o.member.role === 'CHILD' && !readOnly;
        const available = availableIn(o, 'SPEND');
        const mine = orders.data ?? [];
        const shown = items.data!.filter((it) => !it.hidden);
        return (
          <Page onRefresh={refetch} refreshing={items.isRefetching}>
            <Columns>
              <Card style={{ gap: space.md }}>
                <SectionTitle emoji="🏪">Family store</SectionTitle>
                <T>{say(band, {
                  young: 'Use your Spend money to get something fun! A grown-up says yes first.',
                  mid: 'Buy rewards with your Spend money. A grown-up says yes first, and the money leaves Spend then.',
                })}</T>
                <T variant="label" color={colors.ink}>{readOnly ? 'They' : 'You'} can use {fmt(available)}</T>
                {ask.error ? <T color={colors.negative}>{errorMessage(ask.error)}</T> : null}
                {shown.length === 0 ? <EmptyState emoji="🏪" title="Nothing here yet" body="A grown-up can add rewards in Family → Store." /> : shown.map((it) => (
                  <Item
                    key={it.id}
                    item={it}
                    available={available}
                    waiting={mine.some((r) => r.itemId === it.id && r.state === 'WAITING')}
                    busy={ask.isPending && ask.variables?.params?.id === it.id}
                    onAsk={canBuy ? () => ask.mutate({ params: { id: it.id } }) : undefined}
                  />
                ))}
              </Card>
              <Card style={{ gap: space.sm }}>
                <SectionTitle emoji="🧾">{readOnly ? 'Requests' : 'My requests'}</SectionTitle>
                {mine.length === 0 ? <EmptyState emoji="🎁" title="Nothing yet" body="Rewards you ask for show up here." /> : mine.map((r) => <Order key={r.id} order={r} />)}
              </Card>
            </Columns>
          </Page>
        );
      }}
    </QueryGate>
  );
}

function Item({ item, available, waiting, busy, onAsk }: { item: StoreItem; available: number; waiting: boolean; busy: boolean; onAsk?: () => void }) {
  const missing = item.priceCents - available;
  return (
    <Row gap={space.md} style={{ paddingVertical: space.sm }} wrap>
      <Text style={{ fontSize: 30 }}>{item.emoji}</Text>
      <View style={{ flex: 1, minWidth: 140, gap: 4 }}>
        <T variant="label" color={colors.ink} style={{ fontSize: font.size.md }}>{item.title}</T>
        <T variant="caption">{fmt(item.priceCents)}{!waiting && missing > 0 ? ` · ${fmt(missing)} to go` : ''}</T>
        {!waiting && missing > 0 ? <ProgressBar value={Math.max(0, available) / item.priceCents} color={colors.purple} /> : null}
      </View>
      {waiting ? <Pill text={REQUEST_STATE.WAITING.text} color={REQUEST_STATE.WAITING.color} /> : onAsk ? (
        <Button mood="play" title="Ask for it" accessibilityLabel={`Ask for ${item.title}`} disabled={missing > 0} loading={busy} onPress={onAsk} />
      ) : null}
    </Row>
  );
}

function Order({ order }: { order: StoreOrder }) {
  const s = order.state === 'OWED' ? { text: 'Approved: coming soon', color: colors.blue } : REQUEST_STATE[order.state];
  return (
    <Row gap={space.md} style={{ justifyContent: 'space-between', paddingVertical: space.sm }} wrap>
      <View style={{ flex: 1, minWidth: 120 }}>
        <T variant="label" color={colors.ink}>{order.title}</T>
        <T variant="caption">{fmt(order.amountCents)}</T>
      </View>
      <Pill text={s.text} color={s.color} />
    </Row>
  );
}
