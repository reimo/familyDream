import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { fixedPaymentPayoff, minimumPaymentPayoff, type PayoffResult } from '@familydream/finance';
import { LineChart, Row, T, colors, space, scaled } from '@familydream/ui';
import { ChartFallback, Takeaway } from '../shared/layout';
import { PlayStepper } from '../shared/controls';
import { fmt, pct, safe, say } from '../shared/util';
import type { ExplainerProps } from './types';

const MIN_PERCENT = 0.03;

function balances(r: PayoffResult, start: number) {
  return [start, ...r.schedule.map((s) => s.balance)];
}
const years = (m: number) => (m >= 24 ? `${(m / 12).toFixed(1)} years` : `${m} months`);

export function MinPaymentTrap({ band, compact, balance = scaled(50000), apr = 0.24 }: ExplainerProps & { balance?: number; apr?: number }) {
  const MIN_FLOOR = scaled(1000);
  const [payment, setPayment] = useState(() => scaled(5000));
  const minRes = useMemo(() => safe<PayoffResult | null>(() => minimumPaymentPayoff(balance, apr, MIN_PERCENT, MIN_FLOOR, 600), null), [balance, apr, MIN_FLOOR]);
  const fixRes = useMemo(() => safe<PayoffResult | null>(() => fixedPaymentPayoff(balance, apr, payment, 600), null), [balance, apr, payment]);

  if (!minRes || !fixRes) return <ChartFallback />;

  const a = balances(minRes, balance);
  const b = balances(fixRes, balance);
  const len = Math.max(a.length, b.length);
  const every = Math.max(1, Math.ceil(len / 80));
  const sample = (d: number[]) => d.filter((_, i) => i % every === 0 || i === d.length - 1);
  const sa = sample(a);
  const sb = sample(b);
  const labels = Array.from({ length: Math.max(sa.length, sb.length) }, (_, i) => `${Math.round((i * every) / 12)}y`);
  const firstMin = minRes.schedule[0]?.payment ?? MIN_FLOOR;
  const saved = minRes.totalInterest - fixRes.totalInterest;

  return (
    <View style={{ gap: space.md }}>
      <T variant="caption">
        Play credit card: {fmt(balance)} owed at {pct(apr, 0)} APR. The minimum is {pct(MIN_PERCENT, 0)} of the balance (at least {fmt(MIN_FLOOR, { noCents: true })}) — about {fmt(firstMin)} to start.
      </T>
      <PlayStepper label="Your monthly payment" value={payment} onChange={setPayment} min={scaled(1500)} max={Math.max(scaled(20000), balance)} step={(v, d) => ((d === 1 ? v : v - 1) < scaled(10000) ? scaled(500) : scaled(2500))} format={(v) => fmt(v, { noCents: true })} />
      <LineChart
        height={compact ? 170 : 210}
        xLabels={labels}
        series={[
          { label: 'Minimum payments', color: colors.red, data: sa },
          { label: `Paying ${fmt(payment, { noCents: true })}/month`, color: colors.green, data: sb, fill: true },
        ]}
        accessibilityLabel={`Minimum payments take ${years(minRes.months)}; paying ${fmt(payment)} takes ${years(fixRes.months)}`}
      />
      <Row wrap gap={space.lg} style={{ alignItems: 'flex-start' }}>
        <View style={{ gap: 2, flex: 1, minWidth: 140 }}>
          <T variant="caption">MINIMUM ONLY</T>
          <T variant="heading" color={colors.red}>{minRes.neverPaysOff ? 'Never 😱' : years(minRes.months)}</T>
          <T variant="caption">{fmt(minRes.totalInterest)} interest</T>
        </View>
        <View style={{ gap: 2, flex: 1, minWidth: 140 }}>
          <T variant="caption">{fmt(payment, { noCents: true })} A MONTH</T>
          <T variant="heading" color={colors.green}>{fixRes.neverPaysOff ? 'Never 😱' : years(fixRes.months)}</T>
          <T variant="caption">{fmt(fixRes.totalInterest)} interest</T>
        </View>
      </Row>
      <Takeaway>
        {fixRes.neverPaysOff
          ? 'That payment is smaller than the interest each month, so the debt never shrinks — pay a bit more!'
          : say(band, {
              young: `Paying ${fmt(payment, { noCents: true })} a month saves ${fmt(saved)} — paying only the tiny minimum keeps you stuck for ages.`,
              mid: `Paying ${fmt(payment, { noCents: true })} instead of the minimum saves ${fmt(saved)} and ${years(Math.max(0, minRes.months - fixRes.months))}.`,
              teen: `The minimum shrinks as the balance shrinks, so it drags on for ${years(minRes.months)}; a fixed ${fmt(payment, { noCents: true })} saves ${fmt(saved)} in interest.`,
            })}
      </Takeaway>
    </View>
  );
}
