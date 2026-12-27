import { useState } from 'react';
import { Text, View } from 'react-native';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import { KID_SPEND_CATEGORIES, type Bucket, type VirtualTxn } from '@familydream/schemas';
import { Button, Card, Field, Row, T, colors, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { AmountInput, Page, QueryGate } from '../shared/layout';
import { ChipSelect } from '../shared/controls';
import { BUCKETS, BUCKET_META, fmt, parseDollars, say } from '../shared/util';
import { FeatureLocked } from './components';
import { errorMessage, featureOn, useBand, useGame, walletOf } from './hooks';

export type FlowMode = 'spend' | 'give' | 'move';

const GIVE_CAUSES = ['Charity', 'Animals', 'Planet', 'Community', 'Family', 'Friend'];
const CAT_EMOJI: Record<string, string> = { Toys: '🧸', Games: '🎮', Snacks: '🍿', Books: '📚', Clothes: '👕', Outings: '🎡', Gifts: '🎁', Other: '✨', Charity: '🤝', Animals: '🐶', Planet: '🌍', Community: '🏘️', Family: '👨‍👩‍👧', Friend: '🧑‍🤝‍🧑' };

export function MoneyFlow({ mode }: { mode: FlowMode }) {
  const q = useGame();
  const params = useLocalSearchParams<{ from?: string; to?: string }>();
  const band = useBand(q.data?.member);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<string | null>(mode === 'give' ? 'Charity' : null);
  const [memo, setMemo] = useState('');
  const isBucket = (b?: string): b is Bucket => !!b && (BUCKETS as string[]).includes(b);
  const [from, setFrom] = useState<Bucket>(isBucket(params.from) ? params.from : 'SPEND');
  const [to, setTo] = useState<Bucket>(isBucket(params.to) ? params.to : 'SAVE');
  const [result, setResult] = useState<VirtualTxn | null>(null);

  const goals = useApiQuery('listKidGoals', {}, { enabled: mode === 'move' && from === 'SAVE' });
  const spend = useApiMutation('spend');
  const transfer = useApiMutation('transfer');
  const busy = spend.isPending || transfer.isPending;
  const error = spend.error ?? transfer.error;

  return (
    <QueryGate loading={q.isLoading} error={q.error} onRetry={() => q.refetch()}>
      {() => {
        const o = q.data!;
        if (mode === 'give' && !featureOn(o.member, 'give')) return <FeatureLocked feature="Giving" />;
        const allowed = BUCKETS.filter((b) => b === 'SPEND' || featureOn(o.member, b === 'SAVE' ? 'save' : b === 'GIVE' ? 'give' : 'invest'));
        const source: Bucket = mode === 'spend' ? 'SPEND' : mode === 'give' ? 'GIVE' : from;
        const available = source === 'SPEND' ? o.spendAvailableCents : walletOf(o, source);
        const waiting = walletOf(o, source) - available;
        const cents = parseDollars(amount);
        const valid = cents != null && cents <= available && (mode === 'move' ? from !== to : !!category);

        const setAside = mode === 'move' && from === 'SAVE' ? (goals.data ?? []).reduce((s, g) => s + g.savedCents, 0) : 0;
        const fromGoals = cents ? Math.max(0, cents - (available - setAside)) : 0;

        const submit = () => {
          if (!valid || cents == null) return;
          const onSuccess = (t: VirtualTxn) => setResult(t);
          if (mode === 'move') transfer.mutate({ body: { from, to, amountCents: cents, memo } }, { onSuccess });
          else spend.mutate({ body: { bucket: mode === 'give' ? 'GIVE' : 'SPEND', amountCents: cents, category: category!, memo } }, { onSuccess });
        };

        if (result) {
          const pending = result.status === 'PENDING';
          return (
            <Page>
              <Card style={{ alignItems: 'center', gap: space.md, paddingVertical: space.xxl, maxWidth: 560, alignSelf: 'center', width: '100%' }}>
                <Text style={{ fontSize: 56 }}>{pending ? '📨' : mode === 'give' ? '💝' : mode === 'move' ? '🔀' : '🎉'}</Text>
                <T variant="title" style={{ textAlign: 'center' }}>
                  {pending ? say(band, { young: 'Sent to a grown-up!', mid: 'Sent to a grown-up for approval' }) : mode === 'give' ? 'Thank you for giving!' : 'Done!'}
                </T>
                <T style={{ textAlign: 'center' }}>
                  {pending
                    ? `${fmt(Math.abs(result.amountCents))} will move once a grown-up says yes. You'll see it in your activity.`
                    : `${fmt(Math.abs(result.amountCents))} ${mode === 'move' ? `moved from ${BUCKET_META[from].label} to ${BUCKET_META[to].label}` : mode === 'give' ? 'given' : 'spent'}.`}
                </T>
                <Row gap={space.md} wrap style={{ justifyContent: 'center' }}>
                  <Button mood="play" title="Back to Play" onPress={() => (router.canGoBack() ? router.back() : router.replace('/play' as Href))} />
                  <Button mood="play" kind="secondary" title="Do another" onPress={() => { setResult(null); setAmount(''); setMemo(''); spend.reset(); transfer.reset(); }} />
                </Row>
              </Card>
            </Page>
          );
        }

        return (
          <Page>
            <Card style={{ gap: space.lg, maxWidth: 640, alignSelf: 'center', width: '100%' }}>
              <View style={{ gap: 4 }}>
                <T variant="title">
                  {mode === 'spend' ? '🛍️ Spend money' : mode === 'give' ? '💝 Give to others' : '🔀 Move money'}
                </T>
                <T variant="caption">
                  {mode === 'move'
                    ? say(band, { young: 'Put money into a different jar.', mid: 'Move money between your buckets.', teen: 'Rebalance between buckets — money in Save earns interest.' })
                    : `You have ${fmt(available)} in ${BUCKET_META[source].label}.`}
                </T>
              </View>

              {mode === 'move' ? (
                <>
                  <ChipSelect label="From" value={from} onChange={(b) => { setFrom(b); if (b === to) setTo(allowed.find((x) => x !== b) ?? 'SAVE'); }}
                    options={allowed.map((b) => ({ value: b, label: `${BUCKET_META[b].emoji} ${BUCKET_META[b].label} · ${fmt(walletOf(o, b), { compact: true })}`, color: BUCKET_META[b].color }))} />
                  <ChipSelect label="To" value={to} onChange={setTo}
                    options={allowed.filter((b) => b !== from).map((b) => ({ value: b, label: `${BUCKET_META[b].emoji} ${BUCKET_META[b].label}`, color: BUCKET_META[b].color }))} />
                </>
              ) : null}

              <AmountInput value={amount} onChange={setAmount} max={available} />

              {mode !== 'move' ? (
                <ChipSelect
                  label={mode === 'give' ? 'Who are you helping?' : 'What is it for?'}
                  value={category}
                  onChange={setCategory}
                  options={(mode === 'give' ? GIVE_CAUSES : [...KID_SPEND_CATEGORIES]).map((c) => ({ value: c, label: `${CAT_EMOJI[c] ?? ''} ${c}`.trim() }))}
                />
              ) : null}

              {fromGoals > 0 && valid ? <T variant="caption" color={colors.orange}>Heads up: {fmt(fromGoals)} of this is set aside for your goals, so they will go down.</T> : null}

              <Field label="Note (optional)" value={memo} onChangeText={setMemo} placeholder={mode === 'give' ? 'e.g. Animal shelter' : mode === 'spend' ? 'e.g. Comic book' : 'e.g. Saving for a bike'} maxLength={80} />

              {error ? <T color={colors.negative}>{errorMessage(error)}</T> : null}
              {available <= 0 ? <T variant="caption" color={colors.orange}>Your {BUCKET_META[source].label} bucket {waiting ? `has nothing left: ${fmt(waiting)} is waiting for a grown-up's answer` : 'is empty right now'}.</T> : null}

              <Button
                mood="play"
                title={mode === 'spend' ? `Spend ${cents ? fmt(cents) : ''}`.trim() : mode === 'give' ? `Give ${cents ? fmt(cents) : ''}`.trim() : `Move ${cents ? fmt(cents) : ''}`.trim()}
                onPress={submit}
                disabled={!valid}
                loading={busy}
              />
            </Card>
          </Page>
        );
      }}
    </QueryGate>
  );
}
