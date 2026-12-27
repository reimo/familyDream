import { useState } from 'react';
import { View } from 'react-native';
import type { FinancialAccount, GoalInput, SavingsGoal } from '@familydream/schemas';
import { Button, Card, ChipGroup, Field, Row, space, inUnit, withSymbol, example } from '@familydream/ui';
import { FormError } from '@/components/shell/Page';
import { centsToInput, isLiability, isValidISODate, parseDollarsToCents } from './format';

const EMOJIS = ['🎯', '🛟', '🏖️', '🚗', '🏠', '🎓', '🎁', '💍', '🐶', '✈️'];

/**
 * Create or edit a savings goal. When `initial` is given the form is pre-filled and the
 * "saved so far" field is hidden (use Add money / Withdraw on the goal screen instead).
 */
export function GoalForm({ accounts, onSubmit, submitting, error, onCancel, initial, submitLabel = 'Save goal' }: {
  accounts: FinancialAccount[];
  onSubmit: (g: GoalInput, reset: () => void) => void;
  submitting?: boolean; error?: unknown; onCancel?: () => void;
  initial?: SavingsGoal; submitLabel?: string;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [emoji, setEmoji] = useState(initial?.emoji || '🎯');
  const [target, setTarget] = useState(initial ? centsToInput(initial.targetCents) : '');
  const [saved, setSaved] = useState(initial ? centsToInput(initial.savedCents) : '');
  const [date, setDate] = useState(initial?.targetDate ?? '');
  const [linked, setLinked] = useState<string>(initial?.linkedAccountId ?? 'none');
  const [touched, setTouched] = useState(false);

  const targetCents = parseDollarsToCents(target);
  const savedCents = saved.trim() ? parseDollarsToCents(saved) : 0;
  const errs = {
    name: !name.trim() ? 'Name your goal' : null,
    target: targetCents == null || targetCents <= 0 ? `Enter a target like ${example(500000)}` : null,
    saved: savedCents == null ? `Enter an amount like ${example(25000)}` : null,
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
      <ChipGroup label="Icon" value={emoji} onChange={setEmoji} options={(EMOJIS.includes(emoji) ? EMOJIS : [emoji, ...EMOJIS]).map((e) => ({ value: e, label: e }))} />
      <Field label="Goal name" value={name} onChangeText={setName} placeholder="e.g. Emergency fund" error={show(errs.name)} accessibilityLabel="Goal name" />
      <Row gap={space.md} wrap style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1, minWidth: 140 }}>
          <Field label={withSymbol('Target')} value={target} onChangeText={setTarget} keyboardType="decimal-pad" placeholder={example(500000)} error={show(errs.target)} accessibilityLabel={inUnit('Target amount')} />
        </View>
        {initial ? null : <View style={{ flex: 1, minWidth: 140 }}>
          <Field label={withSymbol('Saved so far')} value={saved} onChangeText={setSaved} keyboardType="decimal-pad" placeholder={example(0)} error={show(errs.saved)} accessibilityLabel={inUnit('Amount saved so far')} />
        </View>}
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
        <Button title={submitLabel} onPress={submit} loading={submitting} style={{ flexGrow: 1 }} />
        {onCancel ? <Button title="Cancel" kind="ghost" onPress={onCancel} style={{ flexGrow: 1 }} /> : null}
      </Row>
    </Card>
  );
}
