import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { outcomeRange, type FanPoint } from '@familydream/finance';
import { LineChart, Row, T, colors, space, scaled } from '@familydream/ui';
import { ChartFallback, Takeaway } from '../shared/layout';
import { ChipSelect, PlayStepper } from '../shared/controls';
import { FUND_FALLBACK, RISK_COLOR, fmt, safe, say } from '../shared/util';
import type { ExplainerProps } from './types';

type FundId = keyof typeof FUND_FALLBACK;

export function InvestingFan({ band, compact, start: s0 = scaled(10000), fund: f0 = 'index' }: ExplainerProps & { start?: number; fund?: FundId }) {
  const [fund, setFund] = useState<FundId>(f0);
  const [start, setStart] = useState(Math.max(scaled(1000), Math.round(s0 / scaled(1000)) * scaled(1000)));
  const [years, setYears] = useState(5);
  const months = years * 12;
  const fan = useMemo(() => safe<FanPoint[]>(() => outcomeRange(fund, start, months, 300, 'fan'), []), [fund, start, months]);
  const meta = FUND_FALLBACK[fund];
  const color = RISK_COLOR[meta.risk];
  const end = fan[fan.length - 1];
  const every = Math.max(1, Math.ceil(fan.length / 60));
  const pts = fan.filter((_, i) => i % every === 0 || i === fan.length - 1);

  return (
    <View style={{ gap: space.md }}>
      <ChipSelect
        label="Pick a fund"
        value={fund}
        onChange={setFund}
        options={(Object.keys(FUND_FALLBACK) as FundId[]).map((id) => ({ value: id, label: `${FUND_FALLBACK[id].emoji} ${FUND_FALLBACK[id].name}`, color: RISK_COLOR[FUND_FALLBACK[id].risk] }))}
      />
      <Row wrap gap={space.md}>
        <PlayStepper label="Invest" value={start} onChange={setStart} min={scaled(1000)} max={scaled(500000)} step={(v, d) => ((d === 1 ? v : v - 1) < scaled(10000) ? scaled(1000) : scaled(10000))} format={(v) => fmt(v, { noCents: true })} />
        <ChipSelect label="Wait" value={years} onChange={setYears} options={[1, 3, 5, 10].map((y) => ({ value: y, label: `${y} yr` }))} style={{ flex: 1, minWidth: 180 }} />
      </Row>
      {pts.length > 1 && end ? (
        <>
          <LineChart
            height={compact ? 180 : 220}
            xLabels={pts.map((p) => `${Math.round(p.month / 12 * 10) / 10}y`)}
            band={{ lower: pts.map((p) => p.p10), upper: pts.map((p) => p.p90), color }}
            series={[
              { label: 'Most likely (middle)', color, data: pts.map((p) => p.p50) },
              { label: 'What you put in', color: colors.muted, data: pts.map(() => start), dashed: true },
            ]}
            accessibilityLabel={`${meta.name} after ${years} years: likely ${fmt(end.p50)}, range ${fmt(end.p10)} to ${fmt(end.p90)}`}
          />
          <Row wrap gap={space.lg}>
            <View><T variant="caption">UNLUCKY (1 IN 10)</T><T variant="heading" color={end.p10 < start ? colors.red : colors.ink}>{fmt(end.p10, { noCents: true })}</T></View>
            <View><T variant="caption">MIDDLE</T><T variant="heading" color={color}>{fmt(end.p50, { noCents: true })}</T></View>
            <View><T variant="caption">LUCKY (1 IN 10)</T><T variant="heading" color={colors.green}>{fmt(end.p90, { noCents: true })}</T></View>
          </Row>
          <Takeaway>
            {say(band, {
              young: `${meta.emoji} The shaded part shows where your money might end up — ${meta.risk === 'high' ? 'super wide, because rockets can crash or soar!' : meta.risk === 'low' ? 'narrow, because this one is steady.' : 'medium wide: some ups and downs.'}`,
              mid: `After ${years} years you'd most likely have about ${fmt(end.p50, { noCents: true })}, but it could be anywhere from ${fmt(end.p10, { noCents: true })} to ${fmt(end.p90, { noCents: true })}. More risk = a wider range.`,
              teen: `Higher expected return comes with a wider range of outcomes; spreading money across funds (diversifying) narrows the bad cases.`,
            })}
          </Takeaway>
        </>
      ) : (
        <ChartFallback />
      )}
    </View>
  );
}
