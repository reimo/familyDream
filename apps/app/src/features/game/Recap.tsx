import { View } from 'react-native';
import { Card, Row, T, colors, space } from '@familydream/ui';
import { useApiQuery } from '@/lib/api';
import { SectionTitle } from '../shared/layout';
import { fmt } from '../shared/util';

/** "Last month" card on the Play home; hidden until a first game month has ended */
export function RecapCard({ userId }: { userId?: string }) {
  const q = useApiQuery('monthRecap', userId ? { query: { userId } } : {});
  const r = q.data;
  if (!r || r.month < 0) return null;
  const facts = [
    { label: 'Came in', value: r.allowanceCents + r.earnedCents, color: colors.ink },
    { label: 'Saved', value: r.savedCents, color: colors.green },
    { label: 'Growth', value: r.interestCents + r.matchCents, color: colors.green },
    { label: 'Spent', value: r.spentCents, color: colors.ink },
    { label: 'Given', value: r.givenCents, color: colors.ink },
  ].filter((f) => f.value !== 0);
  return (
    <Card style={{ gap: space.md }}>
      <SectionTitle emoji="🗓️">Last month (month {r.month})</SectionTitle>
      {facts.length ? (
        <Row wrap gap={space.xl}>
          {facts.map((f) => (
            <View key={f.label}>
              <T variant="caption">{f.label.toUpperCase()}</T>
              <T variant="heading" color={f.color} style={{ fontVariant: ['tabular-nums'] }}>{fmt(f.value)}</T>
            </View>
          ))}
        </Row>
      ) : null}
      {r.messages.map((m) => <T key={m}>{m}</T>)}
      {r.creditChange ? <T variant="caption">Credit score {r.creditChange > 0 ? 'up' : 'down'} {Math.abs(r.creditChange)} points to {r.creditScore}.</T> : null}
    </Card>
  );
}
