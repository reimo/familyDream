import { useState } from 'react';
import { View } from 'react-native';
import { fiftyThirtyTwenty } from '@familydream/finance';
import { Row, StackBar, T, colors, space, scaled } from '@familydream/ui';
import { Takeaway } from '../shared/layout';
import { PlayStepper } from '../shared/controls';
import { fmt, safe, say } from '../shared/util';
import type { ExplainerProps } from './types';

export function Budget503020({ band, income: i0 = scaled(2000) }: ExplainerProps & { income?: number }) {
  const [income, setIncome] = useState(Math.max(scaled(500), Math.round(i0 / scaled(500)) * scaled(500)));
  const split = safe(() => fiftyThirtyTwenty(income), { needs: Math.round(income * 0.5), wants: Math.round(income * 0.3), savings: income - Math.round(income * 0.5) - Math.round(income * 0.3) });
  const young = band === '6-9';
  const parts = [
    { label: `${young ? 'Must-haves' : 'Needs'} 50%`, value: split.needs, color: colors.blue, emoji: '🏠', hint: young ? 'school lunch, bus fare' : 'things you must pay for' },
    { label: `${young ? 'Fun stuff' : 'Wants'} 30%`, value: split.wants, color: colors.orange, emoji: '🎮', hint: young ? 'toys, treats, games' : 'nice-to-haves' },
    { label: `${young ? 'Save & give' : 'Savings'} 20%`, value: split.savings, color: colors.green, emoji: '🐷', hint: young ? 'for later and for others' : 'future you + giving' },
  ];
  return (
    <View style={{ gap: space.md }}>
      <PlayStepper label="Money coming in each month" value={income} onChange={setIncome} min={scaled(500)} max={scaled(1000000)} step={(v, d) => ((d === 1 ? v : v - 1) < scaled(10000) ? scaled(500) : scaled(5000))} format={(v) => fmt(v, { noCents: true })} />
      <StackBar parts={parts} height={22} />
      <Row wrap gap={space.md}>
        {parts.map((p) => (
          <View key={p.label} style={{ flex: 1, minWidth: 100, gap: 2 }}>
            <T variant="caption">{p.emoji} {p.label}</T>
            <T variant="heading" color={p.color}>{fmt(p.value)}</T>
            <T variant="caption">{p.hint}</T>
          </View>
        ))}
      </Row>
      <Takeaway>
        {say(band, {
          young: 'Split your money into three jars: half for must-haves, some for fun, and some to save.',
          mid: `With ${fmt(income, { noCents: true })} coming in, the 50/30/20 rule puts ${fmt(split.savings)} into savings first.`,
          teen: '50/30/20 is a starting point: cover needs, cap wants, and pay your future self 20% before anything else.',
        })}
      </Takeaway>
    </View>
  );
}
