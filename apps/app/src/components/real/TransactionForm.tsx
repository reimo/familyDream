import { useState } from 'react';
import { TxnCategory, type TransactionInput } from '@familydream/schemas';
import { Button, ChipGroup, Field, Row, SegmentedControl, space } from '@familydream/ui';
import { View } from 'react-native';
import { FormError } from '@/components/shell/Page';
import { CATEGORY_EMOJI, isValidISODate, parseDollarsToCents, todayISO } from './format';

/** Add a manual transaction to one account. Amount is typed positive; direction picks the sign. */
export function TransactionForm({ accountId, onSubmit, submitting, error, onCancel }: {
  accountId: string;
  onSubmit: (input: TransactionInput, reset: () => void) => void;
  submitting?: boolean; error?: unknown; onCancel?: () => void;
}) {
  const [dir, setDir] = useState<'out' | 'in'>('out');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TxnCategory>('Groceries');
  const [date, setDate] = useState(todayISO());
  const [touched, setTouched] = useState(false);

  const cents = parseDollarsToCents(amount);
  const errs = {
    amount: cents == null || cents === 0 ? 'Enter an amount like 42.50' : null,
    description: !description.trim() ? 'Add a short description' : null,
    date: !isValidISODate(date) ? 'Use the format YYYY-MM-DD' : null,
  };
  const valid = !Object.values(errs).some(Boolean);
  const show = (e: string | null) => (touched ? e : null);

  const reset = () => { setAmount(''); setDescription(''); setTouched(false); };
  const submit = () => {
    setTouched(true);
    if (!valid || cents == null) return;
    onSubmit({ accountId, date, description: description.trim(), category, amountCents: dir === 'out' ? -cents : cents }, reset);
  };

  return (
    <View style={{ gap: space.md }}>
      <SegmentedControl
        value={dir}
        onChange={(v) => { setDir(v); if (v === 'in' && category !== 'Income') setCategory('Income'); if (v === 'out' && category === 'Income') setCategory('Groceries'); }}
        options={[{ value: 'out', label: '− Money out' }, { value: 'in', label: '+ Money in' }]}
      />
      <Row gap={space.md} style={{ alignItems: 'flex-start' }} wrap>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Field label="Amount ($)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" error={show(errs.amount)} accessibilityLabel="Amount in dollars" />
        </View>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Field label="Date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" autoCapitalize="none" error={show(errs.date)} accessibilityLabel="Date, year month day" />
        </View>
      </Row>
      <Field label="Description" value={description} onChangeText={setDescription} placeholder="e.g. Weekly groceries" error={show(errs.description)} accessibilityLabel="Description" />
      <ChipGroup label="Category" value={category} onChange={setCategory} options={TxnCategory.options.map((c) => ({ value: c, label: `${CATEGORY_EMOJI[c]} ${c}` }))} />
      <FormError error={error} />
      <Row wrap>
        <Button title="Add transaction" onPress={submit} loading={submitting} style={{ flexGrow: 1 }} />
        {onCancel ? <Button title="Cancel" kind="ghost" onPress={onCancel} style={{ flexGrow: 1 }} /> : null}
      </Row>
    </View>
  );
}
