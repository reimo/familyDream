import { useState } from 'react';
import { Button, Card, ChipGroup, Field, T, ToggleRow, colors, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { FormError, Page, QueryView } from '@/components/shell/Page';
import { KidPicker } from '@/components/real/KidPicker';
import { parseDollarsToCents } from '@/components/real/format';

const EMOJIS = ['🧹', '🛏️', '🍽️', '🐶', '🌱', '🗑️', '🧺', '📚', '🚗', '🧽'];

export default function NewChoreScreen() {
  const fam = useApiQuery('family');
  const create = useApiMutation('createChore', { invalidate: ['listChores', 'gameOverview'] });
  const [kid, setKid] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [emoji, setEmoji] = useState('🧹');
  const [reward, setReward] = useState('');
  const [recurring, setRecurring] = useState(true);
  const [touched, setTouched] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const cents = parseDollarsToCents(reward);
  const errs = { kid: !kid ? 'Pick who does it' : null, title: !title.trim() ? 'Name the chore' : null, reward: cents == null || cents <= 0 ? 'Enter a reward like 2.00' : null };
  const valid = !Object.values(errs).some(Boolean);

  return (
    <Page title="New chore 🧹" subtitle="When they mark it done, you'll get an approval to pay them." back="/family">
      <QueryView query={fam}>
        {({ members }) => {
          const kids = members.filter((m) => m.role === 'CHILD');
          const submit = () => {
            setTouched(true);
            if (!valid || !kid || cents == null) return;
            create.mutate({ body: { assigneeId: kid, title: title.trim(), emoji, rewardCents: cents, recurring } }, {
              onSuccess: (c) => { setDone(`Added “${c.title}”`); setTitle(''); setReward(''); setTouched(false); },
            });
          };
          return (
            <Card style={{ gap: space.lg, maxWidth: 640 }}>
              <KidPicker kids={kids} value={kid} onChange={(id) => { setKid(id); setDone(null); }} label="Who does it?" />
              {touched && errs.kid ? <T variant="caption" color={colors.negative}>{errs.kid}</T> : null}
              <ChipGroup label="Icon" value={emoji} onChange={setEmoji} options={EMOJIS.map((e) => ({ value: e, label: e }))} />
              <Field label="Chore" value={title} onChangeText={(t) => { setTitle(t); setDone(null); }} placeholder="e.g. Feed the dog" error={touched ? errs.title : null} accessibilityLabel="Chore name" />
              <Field label="Reward ($)" value={reward} onChangeText={setReward} keyboardType="decimal-pad" placeholder="2.00" error={touched ? errs.reward : null} accessibilityLabel="Chore reward in dollars" />
              <ToggleRow label="Repeat every game month" description="Reopens after it's been paid" value={recurring} onChange={setRecurring} mood="play" />
              <FormError error={create.error} />
              {done ? <T variant="label" color={colors.positive}>✓ {done}</T> : null}
              <Button title="Create chore" mood="play" onPress={submit} loading={create.isPending} />
            </Card>
          );
        }}
      </QueryView>
    </Page>
  );
}
