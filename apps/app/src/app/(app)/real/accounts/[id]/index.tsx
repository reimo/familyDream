import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Card, Divider, EmptyState, Money, Pill, ProgressBar, Row, T, colors, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { ErrorCard, LoadingCards, Page, SectionHeader, Split } from '@/components/shell/Page';
import { confirmAction } from '@/components/shell/AccountButton';
import { useLayout } from '@/components/shell/layout';
import { errorMessage } from '@/components/shell/errors';
import { TxnRow } from '@/components/real/rows';
import { TransactionForm } from '@/components/real/TransactionForm';
import { ACCOUNT_META, isLiability, money, pct, shortDate } from '@/components/real/format';
import { REAL_QUERIES } from '@/components/real/transfers';
import { importHref, transferHref, txnHref } from '@/components/real/links';

export default function AccountDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const accounts = useApiQuery('listAccounts');
  const txns = useApiQuery('listTransactions', { query: { accountId: id, limit: 200 } });
  const add = useApiMutation('createTransaction', { invalidate: [...REAL_QUERIES] });
  const del = useApiMutation('deleteTransaction', { invalidate: [...REAL_QUERIES] });
  const [adding, setAdding] = useState(false);
  const { columns } = useLayout();

  const account = accounts.data?.find((a) => a.id === id);

  if (accounts.error && !accounts.data) return <Page title="Account" back="/real/accounts"><ErrorCard error={accounts.error} onRetry={() => accounts.refetch()} /></Page>;
  if (!accounts.data) return <Page title="Account" back="/real/accounts"><LoadingCards count={2} /></Page>;
  if (!account) {
    return (
      <Page title="Account not found" back="/real/accounts">
        <Card><EmptyState emoji="🔍" title="We couldn't find that account" body="It may have been deleted." /></Card>
      </Page>
    );
  }

  const meta = ACCOUNT_META[account.type];
  const liab = isLiability(account.type);
  const utilization = account.type === 'CREDIT_CARD' && account.creditLimitCents ? account.balanceCents / account.creditLimitCents : null;

  const form = (
    <Card>
      <SectionHeader title="Add a transaction" />
      <TransactionForm
        accountId={account.id}
        submitting={add.isPending}
        error={add.error}
        onCancel={() => setAdding(false)}
        onSubmit={(body, reset) => add.mutate({ body }, { onSuccess: () => { reset(); setAdding(false); } })}
      />
    </Card>
  );

  const list = (
    <Card>
      <SectionHeader title="Transactions" />
      {txns.error && !txns.data ? <ErrorCard error={txns.error} onRetry={() => txns.refetch()} /> : null}
      {txns.isPending ? <LoadingCards count={1} /> : null}
      {txns.data && txns.data.length === 0 ? <EmptyState emoji="🧾" title="No transactions yet" body="Add one to start tracking this account." /> : null}
      {del.error ? <T color={colors.negative}>Couldn't delete: {errorMessage(del.error)}</T> : null}
      {txns.data?.map((t, i) => (
        <View key={t.id}>
          {i ? <Divider inset={48} /> : null}
          <TxnRow
            txn={t}
            partnerName={accounts.data.find((a) => a.id === t.transferAccountId)?.name}
            onPress={() => router.push(txnHref(t.id, account.id))}
            onDelete={t.transferId ? undefined : () => confirmAction('Delete transaction?', `${t.description} · ${money(t.amountCents, { signed: true })}`, 'Delete', () => del.mutate({ params: { id: t.id } }))}
          />
        </View>
      ))}
    </Card>
  );

  return (
    <Page
      eyebrow={`${meta.emoji} ${meta.label}`}
      title={account.name}
      subtitle={account.institution ?? undefined}
      back="/real/accounts"
      onRefresh={() => { void accounts.refetch(); void txns.refetch(); }}
      refreshing={accounts.isRefetching || txns.isRefetching}
      actions={
        <>
          {!adding ? <Button title="Add transaction" icon="＋" onPress={() => setAdding(true)} /> : null}
          <Button title="Transfer" icon="🔁" kind="secondary" onPress={() => router.push(transferHref(account.id))} />
          <Button title="Import CSV" icon="📄" kind="secondary" onPress={() => router.push(importHref(account.id))} />
          <Button title="Edit" kind="secondary" onPress={() => router.push({ pathname: '/real/accounts/[id]/edit', params: { id: account.id } })} />
        </>
      }
    >
      <Card style={{ gap: space.md }}>
        <Row gap={space.xl} wrap style={{ alignItems: 'flex-start' }}>
          <View style={{ gap: 2 }}>
            <T variant="caption">{liab ? 'AMOUNT OWED' : 'BALANCE'}</T>
            <Money cents={account.balanceCents} variant="display" style={liab ? { color: colors.negative } : null} />
          </View>
          {account.apr != null ? <Info label="APR" value={pct(account.apr)} /> : null}
          {account.minPaymentCents != null ? <Info label="Min payment" value={money(account.minPaymentCents)} /> : null}
          {account.creditLimitCents != null ? <Info label="Credit limit" value={money(account.creditLimitCents)} /> : null}
        </Row>
        {utilization != null ? (
          <View style={{ gap: 6 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <T variant="label">Credit used</T>
              <T variant="label" color={utilization > 0.3 ? colors.orange : colors.green}>{Math.round(utilization * 100)}%</T>
            </Row>
            <ProgressBar value={utilization} color={utilization > 0.3 ? colors.orange : colors.green} />
            <T variant="caption">Keeping this under 30% helps a credit score.</T>
          </View>
        ) : null}
        <Row gap={space.sm} wrap>
          <Pill text={account.source === 'LINKED' ? 'Linked' : 'Manual'} color={colors.real.accent} />
          <T variant="caption">Updated {shortDate(account.updatedAt)}</T>
        </Row>
        {liab ? <Button title="Plan payoff" kind="secondary" icon="📉" onPress={() => router.push('/real/debts')} style={{ alignSelf: 'flex-start' }} /> : null}
      </Card>

      {!adding ? list : columns >= 2 ? <Split left={list} right={form} /> : <>{form}{list}</>}
    </Page>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <T variant="caption">{label.toUpperCase()}</T>
      <T variant="heading" style={{ fontVariant: ['tabular-nums'] }}>{value}</T>
    </View>
  );
}
