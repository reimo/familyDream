import { useState } from 'react';
import { Text, View } from 'react-native';
import { getFund } from '@familydream/finance';
import type { FundQuote, GameOverview, Holding } from '@familydream/schemas';
import { Button, Card, LineChart, Pill, Row, SegmentedControl, T, colors, space, scaled } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { ExplainerBoundary, InvestingFan } from '@/features/explainers';
import { FeatureLocked } from '@/features/game/components';
import { errorMessage, featureOn, useBand, useGame, useViewing, walletOf } from '@/features/game/hooks';
import { AmountInput, ChartFallback, Columns, Page, QueryGate, SectionTitle, Takeaway } from '@/features/shared/layout';
import { Banner, ChipSelect } from '@/features/shared/controls';
import { FUND_FALLBACK, RISK_COLOR, fmt, parseDollars, safe, say } from '@/features/shared/util';

type FundId = FundQuote['fundId'];
const FUND_IDS: FundId[] = ['bond', 'index', 'rocket'];

function fundMeta(id: FundId) {
  const f = safe(() => getFund(id), undefined);
  const fb = FUND_FALLBACK[id];
  return { name: f?.name ?? fb.name, emoji: f?.emoji ?? fb.emoji, risk: f?.risk ?? fb.risk, description: f?.description ?? fb.description };
}

export default function InvestScreen() {
  const { userId, readOnly } = useViewing();
  const q = useGame(userId);
  const funds = useApiQuery('funds', {}, { staleTime: 60_000 });
  const band = useBand(q.data?.member);

  return (
    <QueryGate loading={q.isLoading} error={q.error} onRetry={() => q.refetch()}>
      {() => {
        const o = q.data!;
        if (!featureOn(o.member, 'invest')) return <FeatureLocked feature="Investing" />;
        const quotes = funds.data ?? [];
        const invested = o.holdings.reduce((s, h) => s + h.valueCents, 0);
        const cost = o.holdings.reduce((s, h) => s + h.costBasisCents, 0);
        const cash = walletOf(o, 'INVEST');
        return (
          <Page onRefresh={() => { q.refetch(); funds.refetch(); }} refreshing={q.isRefetching}>
            <Card tint={`${colors.orange}14`} style={{ gap: space.md }}>
              <Row wrap gap={space.xl} style={{ justifyContent: 'space-between' }}>
                <View><T variant="caption">IN FUNDS</T><T variant="title">{fmt(invested)}</T></View>
                <View><T variant="caption">GAIN / LOSS</T><T variant="title" color={invested - cost >= 0 ? colors.green : colors.red}>{fmt(invested - cost, { signed: true })}</T></View>
                <View><T variant="caption">READY TO INVEST</T><T variant="title">{fmt(cash)}</T></View>
              </Row>
              <T variant="caption">{say(band, { young: 'Funds can go up AND down. That is called risk!', mid: 'Fund prices move every game month — up or down.', teen: 'Prices update each game month. Returns are never guaranteed.' })}</T>
            </Card>

            <SectionTitle emoji="🧺">The three funds</SectionTitle>
            {funds.error ? <T color={colors.negative}>Couldn't load fund prices: {errorMessage(funds.error)}</T> : null}
            <Columns split={2}>
              {FUND_IDS.map((id) => (
                <FundCard key={id} id={id} quote={quotes.find((x) => x.fundId === id)} holding={o.holdings.find((h) => h.fundId === id)} />
              ))}
              {o.holdings.length > 1 ? (
                <Banner emoji="🧺" color={colors.teal} title={`Diversified across ${o.holdings.length} funds`} body="Spreading money out means one bad fund can't sink everything." />
              ) : (
                <Banner emoji="🥚" color={colors.yellow} title="Don't put all your eggs in one basket" body="Owning more than one fund (diversifying) smooths out the bumps." />
              )}
            </Columns>

            <Columns>
              {!readOnly ? (
                <Card style={{ gap: space.md }}>
                  <SectionTitle emoji="🛒">Buy or sell</SectionTitle>
                  <TradeForm o={o} />
                </Card>
              ) : null}
              <Card style={{ gap: space.md }}>
                <SectionTitle emoji="🌈">Range of outcomes</SectionTitle>
                <T>{say(band, { young: 'Nobody knows the future! The shaded area shows what might happen.', mid: 'We ran hundreds of pretend futures. The shaded band is where most of them landed.', teen: 'Simulated outcomes: the band is the 10th–90th percentile, the line the median.' })}</T>
                <ExplainerBoundary>
                  <InvestingFan band={band} start={invested || cash || scaled(10000)} />
                </ExplainerBoundary>
              </Card>
            </Columns>
          </Page>
        );
      }}
    </QueryGate>
  );
}

function FundCard({ id, quote, holding }: { id: FundId; quote?: FundQuote; holding?: Holding }) {
  const m = fundMeta(id);
  const c = RISK_COLOR[m.risk];
  const h = quote?.history ?? [];
  const change = h.length > 1 && h[0]! > 0 ? (h[h.length - 1]! - h[0]!) / h[0]! : null;
  const gain = holding ? holding.valueCents - holding.costBasisCents : 0;
  return (
    <Card style={{ gap: space.sm, borderLeftWidth: 5, borderLeftColor: c }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Row gap={space.sm} style={{ flex: 1 }}>
          <Text style={{ fontSize: 28 }}>{m.emoji}</Text>
          <View style={{ flex: 1 }}>
            <T variant="heading" numberOfLines={1}>{m.name}</T>
            <Pill text={`${m.risk.toUpperCase()} RISK`} color={c} />
          </View>
        </Row>
        <View style={{ alignItems: 'flex-end' }}>
          <T variant="heading">{quote ? fmt(quote.priceCents) : '—'}</T>
          {change != null ? <T variant="caption" color={change >= 0 ? colors.green : colors.red}>{change >= 0 ? '▲' : '▼'} {Math.abs(change * 100).toFixed(1)}% all time</T> : null}
        </View>
      </Row>
      <T variant="caption">{m.description}</T>
      {h.length > 1 ? (
        <LineChart height={90} legend={false} formatY={(v) => fmt(v, { compact: true })} series={[{ label: m.name, color: c, data: h, fill: true }]} accessibilityLabel={`${m.name} price history`} />
      ) : (
        <ChartFallback height={70} text="Price history appears after a game month." />
      )}
      {holding ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <T variant="label">You own {fmt(holding.valueCents)}</T>
          <T variant="label" color={gain >= 0 ? colors.green : colors.red}>{fmt(gain, { signed: true })}</T>
        </Row>
      ) : null}
    </Card>
  );
}

function TradeForm({ o }: { o: GameOverview }) {
  const [fund, setFund] = useState<FundId>('index');
  const [side, setSide] = useState<'BUY' | 'SELL'>('BUY');
  const [amount, setAmount] = useState('');
  const trade = useApiMutation('trade');
  const holding = o.holdings.find((h) => h.fundId === fund);
  const max = side === 'BUY' ? walletOf(o, 'INVEST') : holding?.valueCents ?? 0;
  const cents = parseDollars(amount);
  const valid = !!cents && cents <= max;

  if (trade.data) {
    const pending = trade.data.status === 'PENDING';
    return (
      <Banner emoji={pending ? '📨' : '✅'} color={pending ? colors.yellow : colors.green}
        title={pending ? 'Sent to a grown-up for approval' : side === 'BUY' ? 'Bought!' : 'Sold!'}
        body={`${fmt(Math.abs(trade.data.amountCents))} ${side === 'BUY' ? 'into' : 'from'} ${fundMeta(fund).name}.`}>
        <Button mood="play" kind="ghost" title="Make another trade" onPress={() => { trade.reset(); setAmount(''); }} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
      </Banner>
    );
  }

  return (
    <View style={{ gap: space.md }}>
      <SegmentedControl mood="play" value={side} onChange={(v) => { setSide(v); setAmount(''); }} options={[{ value: 'BUY', label: 'Buy' }, { value: 'SELL', label: 'Sell' }]} />
      <ChipSelect label="Fund" value={fund} onChange={setFund} options={FUND_IDS.map((id) => ({ value: id, label: `${fundMeta(id).emoji} ${fundMeta(id).name}`, color: RISK_COLOR[fundMeta(id).risk] }))} />
      <AmountInput value={amount} onChange={setAmount} max={max} label={side === 'BUY' ? `Amount (you have ${fmt(max)} in Invest)` : `Amount (you own ${fmt(max)})`} />
      {side === 'BUY' && max === 0 ? <T variant="caption" color={colors.orange}>Move money into your Invest bucket first.</T> : null}
      {trade.error ? <T color={colors.negative}>{errorMessage(trade.error)}</T> : null}
      <Button mood="play" title={side === 'BUY' ? 'Buy' : 'Sell'} icon={side === 'BUY' ? '🌱' : '💰'} disabled={!valid} loading={trade.isPending}
        onPress={() => cents && trade.mutate({ body: { fundId: fund, side, amountCents: cents } })} />
      <Takeaway>{side === 'BUY' ? 'Only invest money you can leave alone for a while — prices bounce around.' : 'Selling after a drop locks in the loss; selling after a rise locks in the gain.'}</Takeaway>
    </View>
  );
}
