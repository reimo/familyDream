import { useState } from 'react';
import { Button, Card, ChipGroup, Field, T, colors, space, inUnit, withSymbol, example, formatShort, scaled } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { FormError, Page, QueryView } from '@/components/shell/Page';
import { KidPicker } from '@/components/real/KidPicker';
import { centsToInput, money, parseDollarsToCents } from '@/components/real/format';

const QUICK = [100, 500, 1000, 2000];
const REASONS = ['Great report card 📚', 'Helping out 🤝', 'Being kind 💛', 'Birthday 🎂'];

export default function RewardScreen() {
  const fam = useApiQuery('family');
  const reward = useApiMutation('reward');
  const [kid, setKid] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const cents = parseDollarsToCents(amount);
  const errs = { kid: !kid ? 'Pick a kid' : null, amount: cents == null || cents <= 0 ? `Enter an amount like ${example(500)}` : null, memo: !memo.trim() ? 'Say what it’s for' : null };
  const valid = !Object.values(errs).some(Boolean);

  return (
    <Page title="Give a reward 🎁" subtitle="Play money lands in their Spend bucket right away." back="/family">
      <QueryView query={fam}>
        {({ members }) => {
          const kids = members.filter((m) => m.role === 'CHILD');
          const name = kids.find((k) => k.id === kid)?.displayName;
          const submit = () => {
            setTouched(true);
            if (!valid || !kid || cents == null) return;
            reward.mutate({ body: { userId: kid, amountCents: cents, memo: memo.trim() } }, {
              onSuccess: () => { setDone(`Sent ${money(cents)} to ${name ?? 'your kid'}!`); setAmount(''); setMemo(''); setTouched(false); },
            });
          };
          return (
            <Card style={{ gap: space.lg, maxWidth: 640 }}>
              <KidPicker kids={kids} value={kid} onChange={(id) => { setKid(id); setDone(null); }} />
              {touched && errs.kid ? <T variant="caption" color={colors.negative}>{errs.kid}</T> : null}
              <Field label={withSymbol('Amount')} value={amount} onChangeText={(t) => { setAmount(t); setDone(null); }} keyboardType="decimal-pad" placeholder={example(500)} error={touched ? errs.amount : null} accessibilityLabel={inUnit('Reward amount')} />
              <ChipGroup value={cents != null ? String(cents) : null} onChange={(v) => setAmount(centsToInput(Number(v)))} options={QUICK.map(scaled).map((c) => ({ value: String(c), label: formatShort(c) }))} />
              <Field label="What's it for?" value={memo} onChangeText={setMemo} placeholder="e.g. Great report card" error={touched ? errs.memo : null} accessibilityLabel="Reason for the reward" />
              <ChipGroup value={null} onChange={setMemo} options={REASONS.map((r) => ({ value: r, label: r }))} />
              <FormError error={reward.error} />
              {done ? <T variant="label" color={colors.positive}>✓ {done}</T> : null}
              <Button title="Send reward" mood="play" onPress={submit} loading={reward.isPending} />
            </Card>
          );
        }}
      </QueryView>
    </Page>
  );
}
