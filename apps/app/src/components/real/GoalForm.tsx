import { useState } from 'react';
import { View } from 'react-native';
import type { FinancialAccount, GoalInput } from '@familydream/schemas';
import { Button, Card, ChipGroup, Field, Row, space } from '@familydream/ui';
import { FormError } from '@/components/shell/Page';
import { isLiability, isValidISODate, parseDollarsToCents } from './format';

const EMOJIS = ['🎯', '🛟', '🏖️', '🚗', '🏠', '🎓', '🎁', '💍', '🐶', '✈️'];

export function GoalForm({ accounts, onSubmit, submitting, error, onCancel }: {
  accounts: FinancialAccount[];
  onSubmit: (g: GoalInput, reset: () => void) => void;
  submitting?: boolean; error?: unknown; onCancel?: () => void;
}) {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🎯');
  const [target, setTarget] = useState('');
  const [saved, setSaved] = useState('');
  const [date, setDate] = useState('');
  const [linked, setLinked] = useState<string>('none');
  const [touched, setTouched] = useState(false);

  const targetCents = parseDollarsToCents(target);
  const savedCents = saved.trim() ? parseDollarsToCents(saved) : 0;
  const errs = {
    name: !name.trim() ? 'Name your goal' : null,
    target: targetCents == null || targetCents <= 0 ? 'Enter a target like 5000' : null,
    saved: savedCents == null ? 'Enter an amount like 250' : null,
    date: date.trim() && !isValidISODate(date.trim()) ? 'Use the format YYYY-MM-DD' : null,
  };
  const valid = !Object.values(errs).some(Boolean);
  const show = (e: string | null) => (touched ? e : null);
  const reset = () => { setName(''); setTarget(''); setSaved(''); setDate(''); setLinked('none'); setTouched(false); };

  const submit = () => {
    setTouched(true);
    if (!valid || targetCents == null || savedCents == null) return;
    onSubmit({
      name: name.trim(), emoji, targetCents, savedCents,
      targetDate: date.trim() || null,
      linkedAccountId: linked === 'none' ? null : linked,
    }, reset);
  };

  const savingsAccounts = accounts.filter((a) => !isLiability(a.type));
  return (
    <Card style={{ gap: space.lg }}>
      <ChipGroup label="Icon" value={emoji} onChange={setEmoji} options={EMOJIS.map((e) => ({ value: e, label: e }))} />
      <Field label="Goal name" value={name} onChangeText={setName} placeholder="e.g. Emergency fund" error={show(errs.name)} accessibilityLabel="Goal name" />
      <Row gap={space.md} wrap style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Field label="Target ($)" value={target} onChangeText={setTarget} keyboardType="decimal-pad" placeholder="5000" error={show(errs.target)} accessibilityLabel="Target amount in dollars" />
        </View>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Field label="Saved so far ($)" value={saved} onChangeText={setSaved} keyboardType="decimal-pad" placeholder="0" error={show(errs.saved)} accessibilityLabel="Amount saved so far in dollars" />
        </View>
      </Row>
      <Field label="Target date (optional)" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" autoCapitalize="none" error={show(errs.date)} accessibilityLabel="Target date, year month day" />
      {savingsAccounts.length ? (
        <ChipGroup
          label="Linked account (optional)"
          value={linked}
          onChange={setLinked}
          options={[{ value: 'none', label: 'None' }, ...savingsAccounts.map((a) => ({ value: a.id, label: a.name }))]}
        />
      ) : null}
      <FormError error={error} />
      <Row wrap>
        <Button title="Save goal" onPress={submit} loading={submitting} style={{ flexGrow: 1 }} />
        {onCancel ? <Button title="Cancel" kind="ghost" onPress={onCancel} style={{ flexGrow: 1 }} /> : null}
      </Row>
    </Card>
  );
}
