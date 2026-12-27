import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { growthSeries, ruleOf72 } from '@familydream/finance';
import { LineChart, Row, T, colors, space, scaled } from '@familydream/ui';
import { ChartFallback, Takeaway } from '../shared/layout';
import { PlayStepper } from '../shared/controls';
import { fmt, pct, safe, say } from '../shared/util';
import type { ExplainerProps } from './types';

const depositStep = (v: number, dir: 1 | -1) => {
  const base = dir === 1 ? v : v - 1;
  return scaled(base < scaled(10000) ? 1000 : base < scaled(50000) ? 5000 : base < scaled(200000) ? 25000 : 100000);
};

export function CompoundVsSimple({ band, deposit: d0 = scaled(10000), rate: r0 = 0.05, years: y0 = 10, compact }: ExplainerProps & { deposit?: number; rate?: number; years?: number }) {
  const [deposit, setDeposit] = useState(Math.max(scaled(1000), Math.round(d0 / scaled(1000)) * scaled(1000)));
  const [rate, setRate] = useState(Math.max(0.01, Math.round(r0 * 100) / 100));
  const [years, setYears] = useState(y0);

  const points = useMemo(() => safe(() => growthSeries(deposit, rate, years).filter((p) => p.month % 12 === 0), []), [deposit, rate, years]);
  const last = points[points.length - 1];
  const gap = last ? last.compound - last.simple : 0;
  const double = safe(() => ruleOf72(rate), 72 / (rate * 100));

  return (
    <View style={{ gap: space.md }}>
      <Row wrap gap={space.md}>
        <PlayStepper label="Deposit" value={deposit} onChange={setDeposit} min={scaled(1000)} max={scaled(1000000)} step={depositStep} format={(v) => fmt(v, { noCents: true })} />
        <PlayStepper label="Interest rate" value={rate} onChange={setRate} min={0.01} max={0.15} step={0.01} format={(v) => pct(v, 0)} />
        <PlayStepper label="Years" value={years} onChange={setYears} min={1} max={40} step={(v, dir) => ((dir === 1 ? v >= 10 : v > 10) ? 5 : 1)} format={(v) => `${v} yr`} />
      </Row>
      {points.length > 1 && last ? (
        <>
          <LineChart
            height={compact ? 170 : 210}
            xLabels={points.map((p) => `${p.year}y`)}
            series={[
              { label: 'Compound (interest on interest)', color: colors.green, data: points.map((p) => p.compound), fill: true },
              { label: 'Simple (interest on deposit only)', color: colors.orange, data: points.map((p) => p.simple), dashed: true },
              { label: 'What you put in', color: colors.muted, data: points.map((p) => p.contributed), dashed: true },
            ]}
            accessibilityLabel={`After ${years} years: compound ${fmt(last.compound)}, simple ${fmt(last.simple)}`}
          />
          <Row wrap gap={space.lg}>
            <View><T variant="caption">COMPOUND</T><T variant="heading" color={colors.green}>{fmt(last.compound)}</T></View>
            <View><T variant="caption">SIMPLE</T><T variant="heading" color={colors.orange}>{fmt(last.simple)}</T></View>
            <View><T variant="caption">EXTRA FROM COMPOUNDING</T><T variant="heading" color={colors.purple}>{fmt(gap)}</T></View>
          </Row>
          <Takeaway>
            {say(band, {
              young: `Compounding earned you ${fmt(gap)} extra — your interest made its own interest!`,
              mid: `Compounding earned you ${fmt(gap)} extra, because each month's interest starts earning interest too.`,
              teen: `Compounding earned you ${fmt(gap)} extra over ${years} years — the gap widens the longer you wait.`,
              adult: `Compounding adds ${fmt(gap)} over simple interest in ${years} years; time is the biggest lever.`,
            })}
          </Takeaway>
          {!compact ? (
            <T variant="caption">
              Rule of 72: at {pct(rate, 0)}, money doubles in about {double.toFixed(1)} years (72 ÷ {Math.round(rate * 100)}).
            </T>
          ) : null}
        </>
      ) : (
        <ChartFallback />
      )}
    </View>
  );
}
