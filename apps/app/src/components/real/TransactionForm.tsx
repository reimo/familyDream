import { useState } from 'react';
import { TxnCategory, type FinancialAccount, type Transaction, type TransactionInput } from '@familydream/schemas';
import { Button, ChipGroup, Field, Row, SegmentedControl, space, inUnit, withSymbol, example } from '@familydream/ui';
import { View } from 'react-native';
import { FormError } from '@/components/shell/Page';
import { ACCOUNT_META, CATEGORY_EMOJI, centsToInput, isValidISODate, parseDollarsToCents, todayISO } from './format';

/**
 * Add (or, with `initial`, edit) a transaction. Amount is typed positive; direction picks the sign.
 * Pass `accounts` to show an account picker (used when editing, so a transaction can be moved).
 */
export function TransactionForm({ accountId, onSubmit, submitting, error, onCancel, initial, accounts, linked, submitLabel = 'Add transaction' }: {
  accountId: string;
  onSubmit: (input: TransactionInput, reset: () => void) => void;
  submitting?: boolean; error?: unknown; onCancel?: () => void;
  initial?: Transaction; accounts?: FinancialAccount[];
  /** one side of a transfer: only the date and description can change, or the two sides would disagree */
  linked?: boolean; submitLabel?: string;
}) {
  const [account, setAccount] = useState(initial?.accountId ?? accountId);
  const [dir, setDir] = useState<'out' | 'in'>(initial && initial.amountCents > 0 ? 'in' : 'out');
  const [amount, setAmount] = useState(initial ? centsToInput(Math.abs(initial.amountCents)) : '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [category, setCategory] = useState<TxnCategory>(initial?.category ?? 'Groceries');
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [touched, setTouched] = useState(false);

  const cents = parseDollarsToCents(amount);
  const errs = {
    amount: cents == null || cents === 0 ? `Enter an amount like ${example(4250)}` : null,
    description: !description.trim() ? 'Add a short description' : null,
    date: !isValidISODate(date) ? 'Use the format YYYY-MM-DD' : null,
  };
  const valid = !Object.values(errs).some(Boolean);
  const show = (e: string | null) => (touched ? e : null);

  const reset = () => { setAmount(''); setDescription(''); setTouched(false); };
  const submit = () => {
    setTouched(true);
    if (!valid || cents == null) return;
    onSubmit({ accountId: account, date, description: description.trim(), category, amountCents: dir === 'out' ? -cents : cents }, reset);
  };

  return (
    <View style={{ gap: space.md }}>
      {!linked && accounts && accounts.length > 1 ? (
        <ChipGroup
          label="Account"
          value={account}
          onChange={setAccount}
          options={accounts.map((a) => ({ value: a.id, label: `${ACCOUNT_META[a.type].emoji} ${a.name}` }))}
        />
      ) : null}
      {linked ? null : <SegmentedControl
        value={dir}
        onChange={(v) => { setDir(v); if (initial) return; if (v === 'in' && category !== 'Income') setCategory('Income'); if (v === 'out' && category === 'Income') setCategory('Groceries'); }}
        options={[{ value: 'out', label: '− Money out' }, { value: 'in', label: '+ Money in' }]}
      />}
      <Row gap={space.md} style={{ alignItems: 'flex-start' }} wrap>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Field label={withSymbol('Amount')} value={amount} onChangeText={setAmount} editable={!linked} keyboardType="decimal-pad" placeholder={example(0)} error={show(errs.amount)} accessibilityLabel={inUnit('Amount')} />
        </View>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Field label="Date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" autoCapitalize="none" error={show(errs.date)} accessibilityLabel="Date, year month day" />
        </View>
      </Row>
      <Field label="Description" value={description} onChangeText={setDescription} placeholder="e.g. Weekly groceries" error={show(errs.description)} accessibilityLabel="Description" />
      {linked ? null : <ChipGroup label="Category" value={category} onChange={setCategory} options={TxnCategory.options.map((c) => ({ value: c, label: `${CATEGORY_EMOJI[c]} ${c}` }))} />}
      <FormError error={error} />
      <Row wrap>
        <Button title={submitLabel} onPress={submit} loading={submitting} style={{ flexGrow: 1 }} />
        {onCancel ? <Button title="Cancel" kind="ghost" onPress={onCancel} style={{ flexGrow: 1 }} /> : null}
      </Row>
    </View>
  );
}
