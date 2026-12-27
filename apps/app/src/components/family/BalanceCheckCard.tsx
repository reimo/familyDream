import { View } from 'react-native';
import { Button, Card, Row, T, colors, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { FormError, SectionHeader } from '@/components/shell/Page';
import { money } from '@/components/real/format';
import { BUCKET_META } from '@/features/shared/util';
import { timeAgo } from '@/features/notifications/util';

/** does every play-money balance still equal the sum of its history? The server checks once a day. */
export function BalanceCheckCard() {
  const q = useApiQuery('balanceCheck');
  const run = useApiMutation('runBalanceCheck', { invalidate: ['balanceCheck', 'notifications'] });
  const issues = q.data?.issues ?? [];
  return (
    <Card style={{ gap: space.md }}>
      <SectionHeader title="🧮 Balance check" />
      <T>Once a day we add up everyone&apos;s play-money history and compare it with their balances. You get a notification if something doesn&apos;t match.</T>
      {q.data?.checkedAt ? (
        issues.length ? (
          <View style={{ gap: space.sm }}>
            <T variant="label" color={colors.negative}>⚠️ {issues.length === 1 ? 'One balance doesn’t match' : `${issues.length} balances don’t match`}</T>
            {issues.map((i) => (
              <T key={`${i.userId}-${i.bucket}`}>
                {i.displayName}, {BUCKET_META[i.bucket].label}: shows {money(i.walletCents)}, but the history adds up to {money(i.historyCents)}.
              </T>
            ))}
            <T variant="caption">This points to a fault in the app, not to something the kids did. Nothing was changed. Export your data before trying to fix it.</T>
          </View>
        ) : <T variant="label" color={colors.positive}>✅ Everything adds up.</T>
      ) : null}
      <T variant="caption">{q.data?.checkedAt ? `Last checked ${timeAgo(q.data.checkedAt)}.` : q.data ? 'Not checked yet.' : ' '}</T>
      <FormError error={q.error ?? run.error} />
      <Row wrap><Button title="Check now" kind="secondary" loading={run.isPending} onPress={() => run.mutate({})} /></Row>
    </Card>
  );
}
