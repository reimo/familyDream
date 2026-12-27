import { useState } from 'react';
import { View } from 'react-native';
import { AccountType, type AccountInput, type FinancialAccount } from '@familydream/schemas';
import { Button, Card, ChipGroup, Field, Row, T, space, inUnit, withSymbol, example } from '@familydream/ui';
import { FormError } from '@/components/shell/Page';
import { ACCOUNT_META, centsToInput, isLiability, parseDollarsToCents, parsePercent, rateToInput } from './format';

/** Create / edit form for a manual financial account. Money typed as "12.50", stored as cents. */
export function AccountForm({ initial, onSubmit, submitting, error, submitLabel, onDelete, deleting }: {
  initial?: FinancialAccount;
  onSubmit: (input: AccountInput) => void;
  submitting?: boolean; error?: unknown; submitLabel: string;
  onDelete?: () => void; deleting?: boolean;
}) {
  const [type, setType] = useState<AccountType>(initial?.type ?? 'CHECKING');
  const [name, setName] = useState(initial?.name ?? '');
  const [institution, setInstitution] = useState(initial?.institution ?? '');
  const [balance, setBalance] = useState(centsToInput(initial?.balanceCents));
  const [apr, setApr] = useState(rateToInput(initial?.apr));
  const [minPay, setMinPay] = useState(centsToInput(initial?.minPaymentCents));
  const [limit, setLimit] = useState(centsToInput(initial?.creditLimitCents));
  const [touched, setTouched] = useState(false);

  const liab = isLiability(type);
  const balanceCents = parseDollarsToCents(balance, { allowNegative: !liab });
  const aprVal = apr.trim() ? parsePercent(apr) : null;
  const minPayCents = minPay.trim() ? parseDollarsToCents(minPay) : null;
  const limitCents = limit.trim() ? parseDollarsToCents(limit) : null;

  const errs = {
    name: !name.trim() ? 'Give the account a name' : null,
    balance: balanceCents == null ? `Enter an amount like ${example(1250_00)}` : null,
    apr: apr.trim() && aprVal == null ? 'Enter a rate between 0 and 100' : null,
    minPay: minPay.trim() && minPayCents == null ? `Enter an amount like ${example(35_00)}` : null,
    limit: limit.trim() && limitCents == null ? `Enter an amount like ${example(500000)}` : null,
  };
  const valid = !Object.values(errs).some(Boolean);
  const show = (e: string | null) => (touched ? e : null);

  const submit = () => {
    setTouched(true);
    if (!valid || balanceCents == null) return;
    onSubmit({
      type,
      name: name.trim(),
      institution: institution.trim() || null,
      balanceCents,
      apr: aprVal,
      minPaymentCents: liab ? minPayCents : null,
      creditLimitCents: type === 'CREDIT_CARD' ? limitCents : null,
    });
  };

  return (
    <Card style={{ gap: space.lg }}>
      <ChipGroup
        label="Account type"
        value={type}
        onChange={setType}
        options={AccountType.options.map((t) => ({ value: t, label: `${ACCOUNT_META[t].emoji} ${ACCOUNT_META[t].label}` }))}
      />
      <Field label="Name" value={name} onChangeText={setName} placeholder={liab ? 'e.g. Visa Rewards' : 'e.g. Joint checking'} error={show(errs.name)} accessibilityLabel="Account name" />
      <Field label="Institution (optional)" value={institution} onChangeText={setInstitution} placeholder="e.g. First Community Bank" accessibilityLabel="Institution" />
      <Field
        label={withSymbol(liab ? 'Amount owed' : 'Current balance')}
        value={balance}
        onChangeText={setBalance}
        keyboardType="decimal-pad"
        placeholder={example(0)}
        error={show(errs.balance)}
        accessibilityLabel={inUnit(liab ? 'Amount owed' : 'Balance')}
      />
      {liab ? <T variant="caption">For cards and loans, enter what you owe as a positive number.</T> : null}
      <Field label={`Interest rate (APR %)${liab ? '' : ' — optional'}`} value={apr} onChangeText={setApr} keyboardType="decimal-pad" placeholder={liab ? 'e.g. 22.9' : 'e.g. 4.5'} error={show(errs.apr)} accessibilityLabel="Annual interest rate percent" />
      {liab ? (
        <Field label={withSymbol('Minimum monthly payment')} value={minPay} onChangeText={setMinPay} keyboardType="decimal-pad" placeholder={`e.g. ${example(35_00)}`} error={show(errs.minPay)} accessibilityLabel={inUnit('Minimum monthly payment')} />
      ) : null}
      {type === 'CREDIT_CARD' ? (
        <Field label={withSymbol('Credit limit')} value={limit} onChangeText={setLimit} keyboardType="decimal-pad" placeholder={`e.g. ${example(5000_00)}`} error={show(errs.limit)} accessibilityLabel={inUnit('Credit limit')} />
      ) : null}
      <FormError error={error} />
      <Row wrap>
        <Button title={submitLabel} onPress={submit} loading={submitting} style={{ flexGrow: 1 }} />
        {onDelete ? <Button title="Delete account" kind="ghost" onPress={onDelete} loading={deleting} style={{ flexGrow: 1 }} /> : null}
      </Row>
      <View />
    </Card>
  );
}
