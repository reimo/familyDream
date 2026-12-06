import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Feature, type ChildSettings, type Member } from '@familydream/schemas';
import { Avatar, Button, Card, EmptyState, Field, Pill, Row, Stepper, T, ToggleRow, colors, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { ErrorCard, FormError, Grid, LoadingCards, Page, SectionHeader } from '@/components/shell/Page';
import { KidLinks } from '@/components/real/KidLinks';
import { EditMemberCard, RemoveMemberCard } from '@/components/onboarding/ManageMember';
import { centsToInput, parseDollarsToCents, parsePercent, rateToInput } from '@/components/real/format';

const FEATURE_META: Record<Feature, { label: string; emoji: string; blurb: string }> = {
  save: { label: 'Save', emoji: '🐖', blurb: 'Savings bucket that earns interest' },
  borrow: { label: 'Borrow', emoji: '🏦', blurb: 'Family Bank loans and credit score' },
  invest: { label: 'Invest', emoji: '📈', blurb: 'Play funds with risk and returns' },
  budget: { label: 'Budget', emoji: '🗂️', blurb: 'Monthly spending plan' },
  chores: { label: 'Chores', emoji: '🧹', blurb: 'Earn by doing chores' },
  learn: { label: 'Learn', emoji: '📚', blurb: 'Lessons, quizzes and XP' },
  give: { label: 'Give', emoji: '💝', blurb: 'Giving bucket for charity and gifts' },
};

export default function ChildControls() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const fam = useApiQuery('family');
  const member = fam.data?.members.find((m) => m.id === id);

  if (fam.error && !fam.data) return <Page title="Kid controls" back="/family"><ErrorCard error={fam.error} onRetry={() => fam.refetch()} /></Page>;
  if (!fam.data) return <Page title="Kid controls" back="/family"><LoadingCards count={2} /></Page>;
  if (!member || member.role !== 'CHILD' || !member.settings) {
    return <Page title="Kid controls" back="/family"><Card><EmptyState emoji="🔍" title="We couldn't find that kid" /></Card></Page>;
  }
  return <ControlsForm key={member.id} member={member} settings={member.settings} />;
}

function ControlsForm({ member, settings }: { member: Member; settings: ChildSettings }) {
  const save = useApiMutation('updateChildSettings', { invalidate: ['family', 'gameOverview'] });
  const [features, setFeatures] = useState<Feature[]>(settings.visibleFeatures);
  const [allowance, setAllowance] = useState(centsToInput(settings.allowanceCents));
  const [savePct, setSavePct] = useState(Math.round(settings.allowanceSavePercent * 100));
  const [apr, setApr] = useState(rateToInput(settings.savingsApr));
  const [loanLimit, setLoanLimit] = useState(centsToInput(settings.loanLimitCents));
  const [loanApr, setLoanApr] = useState(rateToInput(settings.loanApr));
  const [spendRule, setSpendRule] = useState(settings.approvalRules.spendOverCents != null);
  const [spendOver, setSpendOver] = useState(centsToInput(settings.approvalRules.spendOverCents ?? 2000));
  const [rules, setRules] = useState({ loans: settings.approvalRules.loans, investments: settings.approvalRules.investments, withdrawals: settings.approvalRules.withdrawals });
  const [saved, setSaved] = useState(false);

  useEffect(() => { if (saved) { const t = setTimeout(() => setSaved(false), 2500); return () => clearTimeout(t); } }, [saved]);

  const allowanceCents = parseDollarsToCents(allowance);
  const aprVal = parsePercent(apr);
  const loanLimitCents = parseDollarsToCents(loanLimit);
  const loanAprVal = parsePercent(loanApr);
  const spendOverCents = spendRule ? parseDollarsToCents(spendOver) : null;
  const errs = {
    allowance: allowanceCents == null ? 'Enter an amount like 10.00' : null,
    apr: aprVal == null ? 'Enter a rate from 0 to 100' : null,
    loanLimit: loanLimitCents == null ? 'Enter an amount like 50.00' : null,
    loanApr: loanAprVal == null ? 'Enter a rate from 0 to 100' : null,
    spendOver: spendRule && spendOverCents == null ? 'Enter an amount like 20.00' : null,
  };
  const valid = !Object.values(errs).some(Boolean);

  const toggleFeature = (f: Feature, on: boolean) => setFeatures((cur) => (on ? [...new Set([...cur, f])] : cur.filter((x) => x !== f)));

  const submit = () => {
    if (!valid || allowanceCents == null || aprVal == null || loanLimitCents == null || loanAprVal == null) return;
    save.mutate(
      {
        params: { id: member.id },
        body: {
          visibleFeatures: Feature.options.filter((f) => features.includes(f)),
          allowanceCents,
          allowanceSavePercent: savePct / 100,
          savingsApr: aprVal,
          loanLimitCents,
          loanApr: loanAprVal,
          approvalRules: { spendOverCents: spendRule ? spendOverCents : null, ...rules },
        },
      },
      { onSuccess: () => setSaved(true) },
    );
  };

  const saveBar = (
    <View style={{ gap: space.sm }}>
      <FormError error={save.error} />
      {!valid ? <T variant="caption" color={colors.negative}>Fix the highlighted fields to save.</T> : null}
      <Row wrap>
        <Button title={saved ? 'Saved ✓' : 'Save changes'} onPress={submit} loading={save.isPending} disabled={!valid} style={{ flexGrow: 1 }} />
      </Row>
    </View>
  );

  return (
    <Page
      eyebrow="Kid controls"
      title={member.displayName}
      back="/family"
      actions={<Avatar emoji={member.avatar} size={48} bg={colors.play.tint} />}
    >
      <KidLinks id={member.id} name={member.displayName} inset={0} />
      <Grid columns={2}>
        <Card style={{ gap: space.xs }}>
          <SectionHeader title="What they can see" />
          <T variant="caption">Hide features that aren't right for their age yet.</T>
          {Feature.options.map((f) => (
            <ToggleRow
              key={f}
              label={`${FEATURE_META[f].emoji}  ${FEATURE_META[f].label}`}
              description={FEATURE_META[f].blurb}
              value={features.includes(f)}
              onChange={(on) => toggleFeature(f, on)}
            />
          ))}
        </Card>

        <View style={{ gap: space.lg }}>
          <Card style={{ gap: space.md }}>
            <SectionHeader title="Allowance" />
            <Field label="Allowance per game month ($)" value={allowance} onChangeText={setAllowance} keyboardType="decimal-pad" error={errs.allowance} accessibilityLabel="Allowance per game month in dollars" />
            <T variant="label">Auto-save portion</T>
            <Stepper label="Percent of allowance auto-saved" value={savePct} onChange={setSavePct} step={5} min={0} max={100} format={(v) => `${v}%`} />
            <T variant="caption">{savePct}% goes straight to Save, {100 - savePct}% to Spend.</T>
          </Card>
          <Card style={{ gap: space.md }}>
            <SectionHeader title="Family Bank" />
            <Field label="Savings interest (APR %)" value={apr} onChangeText={setApr} keyboardType="decimal-pad" error={errs.apr} accessibilityLabel="Savings interest rate percent" />
            <T variant="caption">A generous rate (like 5–10%) makes growth easy to see.</T>
            <Field label="Loan limit ($)" value={loanLimit} onChangeText={setLoanLimit} keyboardType="decimal-pad" error={errs.loanLimit} accessibilityLabel="Loan limit in dollars" />
            <Field label="Loan interest (APR %)" value={loanApr} onChangeText={setLoanApr} keyboardType="decimal-pad" error={errs.loanApr} accessibilityLabel="Loan interest rate percent" />
          </Card>
        </View>
      </Grid>

      <Card style={{ gap: space.xs }}>
        <SectionHeader title="Needs my approval" action={<Pill text="Parent OK" color={colors.real.accent} />} />
        <ToggleRow label="Big spends" description="Spending above an amount you choose" value={spendRule} onChange={setSpendRule} />
        {spendRule ? (
          <View style={{ paddingBottom: space.sm }}>
            <Field label="Ask me when spending more than ($)" value={spendOver} onChangeText={setSpendOver} keyboardType="decimal-pad" error={errs.spendOver} accessibilityLabel="Spending approval threshold in dollars" />
          </View>
        ) : null}
        <ToggleRow label="All loans" description="Family Bank loan requests" value={rules.loans} onChange={(v) => setRules((r) => ({ ...r, loans: v }))} />
        <ToggleRow label="Investments" description="Buying or selling play funds" value={rules.investments} onChange={(v) => setRules((r) => ({ ...r, investments: v }))} />
        <ToggleRow label="Savings withdrawals" description="Moving money out of Save" value={rules.withdrawals} onChange={(v) => setRules((r) => ({ ...r, withdrawals: v }))} />
      </Card>

      {saveBar}

      <Grid columns={2}>
        <EditMemberCard key={`edit-${member.id}`} member={member} />
        <View style={{ gap: space.lg }}>
          <ChangePinCard member={member} />
          <RemoveMemberCard member={member} onRemoved={() => router.replace('/family')} />
        </View>
      </Grid>
    </Page>
  );
}

function ChangePinCard({ member }: { member: Member }) {
  const setPin = useApiMutation('setChildPin', { invalidate: [] });
  const [pin, setPinValue] = useState('');
  const [done, setDone] = useState(false);
  const valid = /^\d{4}$/.test(pin);
  return (
    <Card style={{ gap: space.md }}>
      <SectionHeader title="Sign-in PIN" />
      <T>Forgot their PIN? Set a new 4-digit one for {member.displayName}.</T>
      <Row style={{ alignItems: 'flex-end' }} wrap>
        <View style={{ width: 160 }}>
          <Field label="New PIN" value={pin} onChangeText={(v) => { setDone(false); setPinValue(v.replace(/\D/g, '').slice(0, 4)); }} keyboardType="number-pad" secureTextEntry placeholder="••••" maxLength={4} accessibilityLabel={`New PIN for ${member.displayName}`} />
        </View>
        <Button
          title="Change PIN"
          kind="secondary"
          disabled={!valid}
          loading={setPin.isPending}
          onPress={() => setPin.mutate({ params: { id: member.id }, body: { pin } }, { onSuccess: () => { setPinValue(''); setDone(true); } })}
        />
      </Row>
      {done ? <T variant="caption" color={colors.positive}>✅ PIN updated. Tell {member.displayName} the new one.</T> : null}
      <FormError error={setPin.error} />
    </Card>
  );
}
