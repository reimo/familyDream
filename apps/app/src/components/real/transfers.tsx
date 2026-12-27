import { View } from 'react-native';
import type { Transaction } from '@familydream/schemas';
import { Button, Card, Divider, Row, T, colors, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { FormError, SectionHeader } from '@/components/shell/Page';
import { money, shortDate } from './format';

/** everything that changes when a transaction, transfer or link does */
export const REAL_QUERIES = ['listTransactions', 'listAccounts', 'realDashboard', 'listGoals', 'transferSuggestions'] as const;

/** pairs that look like one move between own accounts; linking stops them counting as income and spending */
export function TransferSuggestions({ limit = 3 }: { limit?: number }) {
  const q = useApiQuery('transferSuggestions');
  const accounts = useApiQuery('listAccounts');
  const link = useApiMutation('linkTransfer', { invalidate: [...REAL_QUERIES] });
  if (!q.data?.length) return null;
  const name = (t: Transaction) => accounts.data?.find((a) => a.id === t.accountId)?.name ?? 'an account';
  return (
    <Card>
      <SectionHeader title={`🔁 Same money? (${q.data.length})`} />
      <T variant="caption">These look like you moving money between your own accounts. Link them so they don't count as income or spending.</T>
      <FormError error={link.error} />
      {q.data.slice(0, limit).map(({ from, to }, i) => (
        <View key={from.id}>
          {i ? <Divider /> : null}
          <Row gap={space.md} wrap style={{ justifyContent: 'space-between', paddingVertical: space.sm }}>
            <View style={{ flex: 1, minWidth: 180 }}>
              <T variant="label" color={colors.ink}>{money(to.amountCents)} · {name(from)} → {name(to)}</T>
              <T variant="caption" numberOfLines={2}>{shortDate(from.date)} “{from.description}” and {shortDate(to.date)} “{to.description}”</T>
            </View>
            <Button
              title="Link"
              kind="secondary"
              accessibilityLabel={`Link ${money(to.amountCents)} from ${name(from)} to ${name(to)}`}
              loading={link.isPending && link.variables?.body?.transactionIds[0] === from.id}
              onPress={() => link.mutate({ body: { transactionIds: [from.id, to.id] } })}
            />
          </Row>
        </View>
      ))}
    </Card>
  );
}
