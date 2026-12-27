import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import type { FinancialAccount } from '@familydream/schemas';
import { Button, Card, ChipGroup, EmptyState, Field, Row, T, space, inUnit, withSymbol, example } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { FormError, Page, QueryView } from '@/components/shell/Page';
import { ACCOUNT_META, isValidISODate, parseDollarsToCents, todayISO } from '@/components/real/format';
import { REAL_QUERIES } from '@/components/real/transfers';

/** Record a move between two of your own accounts: both sides at once, and not counted as spending. */
export default function TransferScreen() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const accounts = useApiQuery('listAccounts');
  return (
    <Page title="Move between accounts" subtitle="Paying a card, topping up savings, taking out cash. It updates both accounts." back="/real/accounts">
      <QueryView query={accounts}>
        {(all) => {
          // a house isn't somewhere money moves in and out of
          const list = all.filter((a) => a.type !== 'PROPERTY');
          return list.length < 2
          ? <Card><EmptyState emoji="🔁" title="Add a second account first" body="A transfer needs one account to take from and one to put into." /></Card>
          : <TransferForm accounts={list} initialFrom={from} />;
        }}
      </QueryView>
    </Page>
  );
}

function TransferForm({ accounts, initialFrom }: { accounts: FinancialAccount[]; initialFrom?: string }) {
  const create = useApiMutation('createTransfer', { invalidate: [...REAL_QUERIES] });
  const [from, setFrom] = useState<string | null>(accounts.some((a) => a.id === initialFrom) ? initialFrom! : null);
  const [to, setTo] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayISO());
  const [description, setDescription] = useState('');
  const [touched, setTouched] = useState(false);

  const cents = parseDollarsToCents(amount);
  const errs = {
    accounts: !from || !to ? 'Pick both accounts' : null,
    amount: !cents ? `Enter an amount like ${example(4250)}` : null,
    date: !isValidISODate(date) ? 'Use the format YYYY-MM-DD' : null,
  };
  const chip = (a: FinancialAccount) => ({ value: a.id, label: `${ACCOUNT_META[a.type].emoji} ${a.name}` });
  const toType = accounts.find((a) => a.id === to)?.type;

  const submit = () => {
    setTouched(true);
    if (errs.accounts || errs.amount || errs.date || !from || !to || !cents) return;
    create.mutate(
      { body: { fromAccountId: from, toAccountId: to, amountCents: cents, date, description: description.trim() } },
      { onSuccess: () => (router.canGoBack() ? router.back() : router.replace('/real/accounts')) },
    );
  };

  return (
    <Card style={{ gap: space.lg, maxWidth: 640 }}>
      <ChipGroup label="From" value={from} onChange={(v) => { setFrom(v); if (v === to) setTo(null); }} options={accounts.map(chip)} />
      <ChipGroup label="To" value={to} onChange={setTo} options={accounts.filter((a) => a.id !== from).map(chip)} />
      <Row gap={space.md} style={{ alignItems: 'flex-start' }} wrap>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Field label={withSymbol('Amount')} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder={example(0)} error={touched ? errs.amount : null} accessibilityLabel={inUnit('Amount')} />
        </View>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Field label="Date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" autoCapitalize="none" error={touched ? errs.date : null} accessibilityLabel="Date, year month day" />
        </View>
      </Row>
      <Field label="Note (optional)" value={description} onChangeText={setDescription} placeholder="e.g. Visa payment" maxLength={200} accessibilityLabel="Note" />
      <T variant="caption">
        {toType === 'LOAN' || toType === 'MORTGAGE'
          ? 'Loan and mortgage payments still count as spending this month. The full amount comes off what you owe, so leave out the interest part if you want the balance to match the bank.'
          : 'This is not income or spending: the money is still yours.'}
      </T>
      <FormError error={(touched && errs.accounts) || create.error} />
      <Button title="Record transfer" onPress={submit} loading={create.isPending} />
    </Card>
  );
}
