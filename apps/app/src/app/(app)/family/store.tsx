import { useState } from 'react';
import { View } from 'react-native';
import type { StoreItem } from '@familydream/schemas';
import { Button, Card, ChipGroup, Divider, EmptyState, Field, Pill, Row, T, colors, inUnit, space, withSymbol, example } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { confirmAction } from '@/components/shell/AccountButton';
import { FormError, Page, QueryView, SectionHeader, Split } from '@/components/shell/Page';
import { StoreOwedList } from '@/components/family/CashOwed';
import { centsToInput, money, parseDollarsToCents } from '@/components/real/format';

const EMOJIS = ['🎁', '🍦', '🎬', '🌙', '🎮', '🍕', '🏊', '📖', '🧸', '🎡'];
const IDEAS = [
  { emoji: '🎬', title: 'Pick the family movie' },
  { emoji: '🌙', title: 'Stay up 30 minutes late' },
  { emoji: '🍕', title: 'Choose dinner' },
  { emoji: '🎮', title: 'An extra hour of games' },
];

/** Parents list rewards with a price; kids ask to buy them with Spend money. */
export default function ManageStore() {
  const items = useApiQuery('listStoreItems');
  const orders = useApiQuery('listStoreOrders');
  const update = useApiMutation('updateStoreItem', { invalidate: ['listStoreItems'] });
  const remove = useApiMutation('deleteStoreItem', { invalidate: ['listStoreItems'] });
  const [editing, setEditing] = useState<StoreItem | null>(null);
  const owed = (orders.data ?? []).filter((o) => o.state === 'OWED');

  return (
    <Page
      title="Family store 🏪"
      subtitle="Rewards the kids can buy with Spend money. You approve every purchase, then hand the reward over."
      back="/family"
      onRefresh={() => { void items.refetch(); void orders.refetch(); }}
      refreshing={items.isRefetching}
    >
      <Split
        left={
          <>
            {owed.length ? (
              <Card>
                <SectionHeader title="🎁 Rewards to hand over" />
                <StoreOwedList items={owed} />
              </Card>
            ) : null}
            <FormError error={update.error ?? remove.error} />
            <QueryView query={items}>
              {(all) => (
                <Card>
                  <SectionHeader title="In the store" />
                  {!all.length ? <EmptyState emoji="🏪" title="The store is empty" body="Add a reward and the kids will see it in Play." /> : all.map((it, i) => (
                    <View key={it.id}>
                      {i ? <Divider /> : null}
                      <Row gap={space.md} style={{ paddingTop: space.md }}>
                        <T variant="title">{it.emoji}</T>
                        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                          <T variant="label" color={colors.ink}>{it.title}</T>
                          {it.hidden ? <Pill text="Hidden from kids" color={colors.muted} /> : null}
                        </View>
                        <T variant="label" color={colors.ink}>{money(it.priceCents)}</T>
                      </Row>
                      <Row gap={space.sm} wrap style={{ paddingBottom: space.sm }}>
                        <Button title="Edit" kind="ghost" accessibilityLabel={`Edit ${it.title}`} onPress={() => setEditing(it)} />
                        <Button
                          title={it.hidden ? 'Show' : 'Hide'}
                          kind="ghost"
                          accessibilityLabel={`${it.hidden ? 'Show' : 'Hide'} ${it.title}`}
                          onPress={() => update.mutate({ params: { id: it.id }, body: { hidden: !it.hidden } })}
                        />
                        <Button
                          title="Delete"
                          kind="ghost"
                          accessibilityLabel={`Delete ${it.title}`}
                          onPress={() => confirmAction('Delete this reward?', `“${it.title}” leaves the store. Requests already made stay.`, 'Delete', () => {
                            if (editing?.id === it.id) setEditing(null);
                            remove.mutate({ params: { id: it.id } });
                          })}
                        />
                      </Row>
                    </View>
                  ))}
                </Card>
              )}
            </QueryView>
          </>
        }
        right={<ItemForm key={editing?.id ?? 'new'} item={editing} onDone={() => setEditing(null)} />}
      />
    </Page>
  );
}

function ItemForm({ item, onDone }: { item: StoreItem | null; onDone: () => void }) {
  const create = useApiMutation('createStoreItem', { invalidate: ['listStoreItems'] });
  const update = useApiMutation('updateStoreItem', { invalidate: ['listStoreItems'] });
  const [title, setTitle] = useState(item?.title ?? '');
  const [emoji, setEmoji] = useState(item?.emoji ?? '🎁');
  const [price, setPrice] = useState(item ? centsToInput(item.priceCents) : '');
  const [touched, setTouched] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const cents = parseDollarsToCents(price);
  const errs = { title: !title.trim() ? 'Name the reward' : null, price: !cents ? `Enter a price like ${example(500)}` : null };

  const submit = () => {
    setTouched(true);
    if (errs.title || errs.price || !cents) return;
    const body = { title: title.trim(), emoji, priceCents: cents };
    if (item) update.mutate({ params: { id: item.id }, body }, { onSuccess: onDone });
    else create.mutate({ body }, { onSuccess: (r) => { setDone(`Added “${r.title}”`); setTitle(''); setPrice(''); setTouched(false); } });
  };

  return (
    <Card style={{ gap: space.lg }}>
      <SectionHeader title={item ? 'Edit reward' : 'New reward'} />
      <ChipGroup label="Icon" value={emoji} onChange={setEmoji} options={(EMOJIS.includes(emoji) ? EMOJIS : [emoji, ...EMOJIS]).map((e) => ({ value: e, label: e }))} />
      <Field label="Reward" value={title} onChangeText={(t) => { setTitle(t); setDone(null); }} placeholder="e.g. Ice cream trip" maxLength={60} error={touched ? errs.title : null} accessibilityLabel="Reward name" />
      {item ? null : <ChipGroup label="Ideas" value={null} onChange={(t) => { setTitle(t); setEmoji(IDEAS.find((x) => x.title === t)?.emoji ?? emoji); setDone(null); }} options={IDEAS.map((x) => ({ value: x.title, label: `${x.emoji} ${x.title}` }))} />}
      <Field label={withSymbol('Price')} value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder={example(500)} error={touched ? errs.price : null} accessibilityLabel={inUnit('Reward price')} />
      <T variant="caption">Compare it with their allowance, so a reward takes some saving but stays within reach.</T>
      <FormError error={create.error ?? update.error} />
      {done ? <T variant="label" color={colors.positive}>✓ {done}</T> : null}
      <Row wrap gap={space.sm}>
        <Button title={item ? 'Save reward' : 'Add to store'} mood="play" onPress={submit} loading={create.isPending || update.isPending} style={{ flexGrow: 1 }} />
        {item ? <Button title="Cancel" kind="secondary" onPress={onDone} /> : null}
      </Row>
    </Card>
  );
}
