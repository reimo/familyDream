import { useState } from 'react';
import { Text, View } from 'react-native';
import { Button, Card, EmptyState, Field, Pill, Row, T, colors, font, space, scaled } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { FeatureLocked, REQUEST_STATE } from '@/features/game/components';
import { availableIn, errorMessage, useBand, useGame, useViewing, walletOf } from '@/features/game/hooks';
import { AmountInput, Columns, Page, QueryGate, SectionTitle, Takeaway } from '@/features/shared/layout';
import { Banner } from '@/features/shared/controls';
import { fmt, parseDollars, say } from '@/features/shared/util';

/** Swap play money for real cash: the kid asks, a parent approves, then hands it over. */
export default function CashScreen() {
  const { userId, readOnly } = useViewing();
  const game = useGame(userId);
  const list = useApiQuery('listCashOuts', userId ? { query: { userId } } : {});
  const band = useBand(game.data?.member);

  return (
    <QueryGate loading={game.isLoading || list.isLoading} error={game.error ?? list.error} onRetry={() => { game.refetch(); list.refetch(); }}>
      {() => {
        const o = game.data!;
        const isKid = o.member.role === 'CHILD';
        const items = list.data ?? [];
        if (isKid && !o.member.settings?.cashOut && !items.length) return <FeatureLocked feature="Cashing out" />;
        const available = availableIn(o, 'SPEND');
        const waiting = walletOf(o, 'SPEND') - available;
        return (
          <Page onRefresh={() => { game.refetch(); list.refetch(); }} refreshing={list.isRefetching}>
            <Columns>
              {isKid && !readOnly && o.member.settings?.cashOut ? <AskCard available={available} waiting={waiting} band={band} /> : null}
              <Card style={{ gap: space.sm }}>
                <SectionTitle emoji="🧾">{readOnly ? 'Cash requests' : 'My cash requests'}</SectionTitle>
                {items.length === 0 ? <EmptyState emoji="💵" title="Nothing yet" body="Cash requests show up here." /> : items.map((c) => (
                  <Row key={c.id} gap={space.md} style={{ justifyContent: 'space-between', paddingVertical: space.sm }} wrap>
                    <View style={{ flex: 1, minWidth: 120 }}>
                      <Text style={{ fontSize: font.size.lg, fontWeight: font.weight.bold, color: colors.ink }}>{fmt(c.amountCents)}</Text>
                      {c.memo ? <T variant="caption">{c.memo}</T> : null}
                    </View>
                    <Pill text={REQUEST_STATE[c.state].text} color={REQUEST_STATE[c.state].color} />
                  </Row>
                ))}
              </Card>
            </Columns>
          </Page>
        );
      }}
    </QueryGate>
  );
}

function AskCard({ available, waiting, band }: { available: number; waiting: number; band: ReturnType<typeof useBand> }) {
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const ask = useApiMutation('requestCashOut');
  const cents = parseDollars(amount);
  const valid = cents != null && cents <= available;

  return (
    <Card style={{ gap: space.md }}>
      <SectionTitle emoji="💵">Get real cash</SectionTitle>
      <T>{say(band, {
        young: 'Swap your play money for real money! Ask here and a grown-up will say yes or no.',
        mid: 'Swap money from Spend for real cash. A grown-up says yes first, then hands it to you.',
        teen: 'Convert Spend money to real cash. A parent approves it, and the money leaves Spend at that point.',
      })}</T>
      {ask.isSuccess ? (
        <Banner emoji="📨" color={colors.green} title={`Asked for ${fmt(ask.data.amountCents)}`} body="A grown-up will answer soon.">
          <Row style={{ marginTop: space.sm }}><Button mood="play" kind="secondary" title="Ask for more" onPress={() => ask.reset()} /></Row>
        </Banner>
      ) : (
        <>
          <AmountInput value={amount} onChange={setAmount} max={available} quick={[500, 1000, 2000].map(scaled).filter((q) => q <= available)} />
          <T variant="caption">You can ask for up to {fmt(available)} from Spend{waiting ? ` (${fmt(waiting)} is already waiting)` : ''}.</T>
          <Field label="What will you use it for? (optional)" value={memo} onChangeText={setMemo} placeholder="e.g. School fair" maxLength={80} />
          {ask.error ? <T color={colors.negative}>{errorMessage(ask.error)}</T> : null}
          <Button mood="play" icon="✋" title={cents ? `Ask for ${fmt(cents)}` : 'Ask for cash'} disabled={!valid} loading={ask.isPending}
            onPress={() => cents && ask.mutate({ body: { amountCents: cents, memo: memo.trim() } }, { onSuccess: () => { setAmount(''); setMemo(''); } })} />
        </>
      )}
      <Takeaway>Real cash is easy to lose or spend without noticing. Not sure you need it yet? Move it to Save, where it grows.</Takeaway>
    </Card>
  );
}
