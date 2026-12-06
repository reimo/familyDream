import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { creditBand, creditScore, type CreditEvent } from '@familydream/finance';
import type { CreditScore } from '@familydream/schemas';
import { Button, Gauge, Pill, ProgressBar, Row, T, colors, space } from '@familydream/ui';
import { Takeaway, useWide } from '../shared/layout';
import { CREDIT_BANDS, bandFor, say } from '../shared/util';
import type { ExplainerProps } from './types';

const IMPACT_COLOR = { positive: colors.green, neutral: colors.yellow, negative: colors.red } as const;

/** Gauge + factor bars for a real score. */
export function CreditScoreView({ credit, band, showTips = true }: { credit: Pick<CreditScore, 'score' | 'band' | 'factors'>; band?: ExplainerProps['band']; showTips?: boolean }) {
  const { wide } = useWide();
  const b = bandFor(credit.score);
  return (
    <View style={{ gap: space.md }}>
      <Gauge value={credit.score} min={300} max={850} size={wide ? 260 : 230} bands={CREDIT_BANDS.map((x) => ({ to: x.to, color: x.color }))} label={String(credit.score)} sublabel={credit.band} />
      <Row wrap gap={space.xs} style={{ justifyContent: 'center' }}>
        {CREDIT_BANDS.map((x) => <Pill key={x.label} text={x.label} color={x.label === b.label ? '#fff' : x.color} bg={x.label === b.label ? x.color : undefined} />)}
      </Row>
      {credit.factors.length ? (
        <View style={{ gap: space.md }}>
          {credit.factors.map((f) => (
            <View key={f.key} style={{ gap: 4 }}>
              <Row style={{ justifyContent: 'space-between' }}>
                <T variant="label">{f.label}</T>
                <T variant="caption">{Math.round(f.weight * 100)}% of score</T>
              </Row>
              <ProgressBar value={f.value} color={IMPACT_COLOR[f.impact]} />
              {showTips && f.tip ? <T variant="caption">{f.impact === 'negative' ? '⚠️ ' : f.impact === 'positive' ? '✅ ' : '• '}{f.tip}</T> : null}
            </View>
          ))}
        </View>
      ) : null}
      <Takeaway>
        {say(band, {
          young: 'Paying back on time is the #1 way to make your score go up!',
          mid: 'On-time payments matter most (35%) — one missed payment can drop your score a lot.',
          teen: 'Payment history (35%) and how much of your limit you use (30%) drive most of your score.',
        })}
      </Takeaway>
    </View>
  );
}

/** Lesson demo: tap actions and watch the score move. */
export function CreditGaugeDemo({ band }: ExplainerProps) {
  const [events, setEvents] = useState<CreditEvent[]>([{ kind: 'LOAN_OPENED', month: 0 }]);
  const [owed, setOwed] = useState(5000);
  const month = events.length;
  const add = (kind: CreditEvent['kind']) => setEvents((e) => [...e, { kind, month: e.length }]);

  const result = useMemo(() => {
    try {
      return creditScore({ events, currentMonth: month, totalBalance: owed, totalLimit: 10000 });
    } catch {
      // simple stand-in until the finance engine is ready
      let s = 650;
      for (const e of events) s += e.kind === 'PAYMENT_ON_TIME' ? 12 : e.kind === 'PAYMENT_LATE' ? -35 : e.kind === 'PAYMENT_MISSED' ? -70 : 0;
      s -= Math.round((owed / 10000) * 60);
      s = Math.max(300, Math.min(850, s));
      let label: CreditScore['band'];
      try { label = creditBand(s); } catch { label = bandFor(s).label; }
      return { score: s, band: label, factors: [] };
    }
  }, [events, month, owed]);

  return (
    <View style={{ gap: space.md }}>
      <CreditScoreView credit={result} band={band} showTips={false} />
      <Row wrap gap={space.sm}>
        <Button mood="play" kind="secondary" title="Pay on time" icon="✅" onPress={() => { add('PAYMENT_ON_TIME'); setOwed((o) => Math.max(0, o - 1000)); }} />
        <Button mood="play" kind="secondary" title="Pay late" icon="🐢" onPress={() => add('PAYMENT_LATE')} />
        <Button mood="play" kind="secondary" title="Miss it" icon="❌" onPress={() => add('PAYMENT_MISSED')} />
        <Button mood="play" kind="ghost" title="Reset" onPress={() => { setEvents([{ kind: 'LOAN_OPENED', month: 0 }]); setOwed(5000); }} />
      </Row>
    </View>
  );
}
