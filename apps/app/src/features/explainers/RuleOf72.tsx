import { useState } from 'react';
import { View } from 'react-native';
import { ruleOf72, yearsToDouble } from '@familydream/finance';
import { BarChart, T, colors, space, scaled } from '@familydream/ui';
import { Takeaway } from '../shared/layout';
import { ChipSelect } from '../shared/controls';
import { fmt, safe, say } from '../shared/util';
import type { ExplainerProps } from './types';

const RATES = [0.02, 0.04, 0.06, 0.08, 0.12];

export function RuleOf72({ band, compact, start = scaled(10000) }: ExplainerProps & { start?: number }) {
  const [rate, setRate] = useState(0.06);
  const quick = safe(() => ruleOf72(rate), 72 / (rate * 100));
  const exact = safe(() => yearsToDouble(rate, 12), Math.log(2) / (12 * Math.log(1 + rate / 12)));
  const horizon = 36;
  const doublings = Math.max(1, Math.floor(horizon / quick));
  const steps = Array.from({ length: Math.min(doublings, 6) + 1 }, (_, i) => ({ year: Math.round(i * quick), value: start * 2 ** i }));

  return (
    <View style={{ gap: space.md }}>
      <ChipSelect label="Pick an interest rate" value={rate} onChange={setRate} options={RATES.map((r) => ({ value: r, label: `${Math.round(r * 100)}%` }))} />
      <View style={{ alignItems: 'center', gap: 2 }}>
        <T variant="caption">72 ÷ {Math.round(rate * 100)} =</T>
        <T variant="display" color={colors.purple}>{quick.toFixed(1)} years</T>
        <T variant="caption">to double (exact: {exact.toFixed(1)} years)</T>
      </View>
      <BarChart
        height={compact ? 150 : 180}
        data={steps.map((s, i) => ({ label: `${s.year}y`, value: s.value, color: i === 0 ? colors.muted : colors.green }))}
        accessibilityLabel={`At ${Math.round(rate * 100)} percent, ${fmt(start)} doubles about every ${quick.toFixed(0)} years`}
      />
      <Takeaway>
        {say(band, {
          young: `At ${Math.round(rate * 100)}%, your ${fmt(start, { noCents: true })} becomes ${fmt(start * 2, { noCents: true })} in about ${Math.round(quick)} years — then doubles again!`,
          mid: `Divide 72 by the rate to guess how long money takes to double: about ${Math.round(quick)} years at ${Math.round(rate * 100)}%.`,
          teen: `In ${steps[steps.length - 1]!.year} years at ${Math.round(rate * 100)}%, ${fmt(start, { noCents: true })} could become ${fmt(steps[steps.length - 1]!.value, { noCents: true })} — a higher rate means faster doubling.`,
        })}
      </Takeaway>
    </View>
  );
}
