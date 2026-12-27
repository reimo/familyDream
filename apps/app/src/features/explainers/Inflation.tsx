import { useState } from 'react';
import { View } from 'react-native';
import { BarChart, T, colors, space, scaled } from '@familydream/ui';
import { Takeaway } from '../shared/layout';
import { ChipSelect } from '../shared/controls';
import { fmt, say } from '../shared/util';
import type { ExplainerProps } from './types';

const SNACKS = [
  { id: 'icecream', label: '🍦 Ice cream', price: 300 },
  { id: 'pizza', label: '🍕 Pizza slice', price: 400 },
  { id: 'movie', label: '🎬 Movie ticket', price: 1200 },
] as const;

export function Inflation({ band }: ExplainerProps) {
  const [snack, setSnack] = useState<(typeof SNACKS)[number]['id']>('icecream');
  const [rate, setRate] = useState(0.03);
  const base = scaled(SNACKS.find((s) => s.id === snack)!.price);
  const years = [0, 5, 10, 20, 30];
  const prices = years.map((y) => Math.round(base * (1 + rate) ** y));
  const last = prices[prices.length - 1]!;
  const buys = Math.floor((base * 10) / last);

  return (
    <View style={{ gap: space.md }}>
      <ChipSelect label="Pick a treat" value={snack} onChange={setSnack} options={SNACKS.map((s) => ({ value: s.id, label: s.label }))} />
      <ChipSelect label="Prices rise each year by" value={rate} onChange={setRate} options={[0.02, 0.03, 0.05].map((r) => ({ value: r, label: `${Math.round(r * 100)}%` }))} />
      <BarChart
        height={180}
        formatY={(v) => fmt(v, { compact: true })}
        data={years.map((y, i) => ({ label: y === 0 ? 'Now' : `+${y}y`, value: prices[i]!, color: i === 0 ? colors.blue : colors.orange }))}
        accessibilityLabel={`Costs ${fmt(base)} now and about ${fmt(last)} in 30 years`}
      />
      <T variant="caption">Today {fmt(base)} → in 30 years about {fmt(last)}.</T>
      <Takeaway>
        {say(band, {
          young: `The same treat costs more later, so ${fmt(base * 10, { noCents: true })} hidden under your bed buys fewer treats over time.`,
          mid: `${fmt(base * 10, { noCents: true })} buys 10 today but only ${buys} in 30 years — that's why savings that earn interest matter.`,
          teen: `At ${Math.round(rate * 100)}% inflation prices roughly double every ${Math.round(72 / (rate * 100))} years; cash that earns less than that is losing value.`,
        })}
      </Takeaway>
    </View>
  );
}
