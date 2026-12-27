import { useState } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import type { Chore, Member } from '@familydream/schemas';
import { Button, Card, ChipGroup, EmptyState, Field, T, ToggleRow, colors, space, inUnit, withSymbol, example } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { ErrorCard, FormError, LoadingCards, Page } from '@/components/shell/Page';
import { KidPicker } from '@/components/real/KidPicker';
import { centsToInput, parseDollarsToCents } from '@/components/real/format';

const EMOJIS = ['🧹', '🛏️', '🍽️', '🐶', '🌱', '🗑️', '🧺', '📚', '🚗', '🧽'];
const CHORES = '/family/chores' as Href;

/** add a chore, or edit one with ?id= */
export default function ChoreScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const fam = useApiQuery('family');
  const chores = useApiQuery('listChores', {}, { enabled: !!id });
  const chore = id ? chores.data?.find((c) => c.id === id) : undefined;
  const error = fam.error ?? (id ? chores.error : null);
  const loading = !fam.data || (id ? !chores.data : false);

  return (
    <Page title={id ? 'Edit chore' : 'New chore 🧹'} subtitle="When they mark it done, you'll get an approval to pay them." back={id ? CHORES : '/family'}>
      {error && loading ? <ErrorCard error={error} onRetry={() => { void fam.refetch(); if (id) void chores.refetch(); }} /> : loading ? <LoadingCards count={1} /> : null}
      {!loading && id && !chore ? <Card><EmptyState emoji="🔍" title="We couldn't find that chore" body="It may have been deleted." /></Card> : null}
      {!loading && (!id || chore) ? <ChoreForm key={id ?? 'new'} chore={chore} kids={fam.data!.members.filter((m) => m.role === 'CHILD')} /> : null}
    </Page>
  );
}

function ChoreForm({ chore, kids }: { chore?: Chore; kids: Member[] }) {
  const create = useApiMutation('createChore', { invalidate: ['listChores', 'gameOverview', 'checkIn'] });
  const update = useApiMutation('updateChore', { invalidate: ['listChores', 'gameOverview', 'checkIn', 'approvals'] });
  const [kid, setKid] = useState<string | null>(chore?.assigneeId ?? null);
  const [title, setTitle] = useState(chore?.title ?? '');
  const [emoji, setEmoji] = useState(chore?.emoji ?? '🧹');
  const [reward, setReward] = useState(chore ? centsToInput(chore.rewardCents) : '');
  const [recurring, setRecurring] = useState(chore?.recurring ?? true);
  const [touched, setTouched] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const cents = parseDollarsToCents(reward);
  const errs = { kid: !kid ? 'Pick who does it' : null, title: !title.trim() ? 'Name the chore' : null, reward: cents == null || cents <= 0 ? `Enter a reward like ${example(200)}` : null };
  const valid = !Object.values(errs).some(Boolean);

  const submit = () => {
    setTouched(true);
    if (!valid || !kid || cents == null) return;
    const body = { assigneeId: kid, title: title.trim(), emoji, rewardCents: cents, recurring };
    if (chore) {
      update.mutate({ params: { id: chore.id }, body }, { onSuccess: () => (router.canGoBack() ? router.back() : router.replace(CHORES)) });
    } else {
      create.mutate({ body }, { onSuccess: (c) => { setDone(`Added “${c.title}”`); setTitle(''); setReward(''); setTouched(false); } });
    }
  };

  return (
    <Card style={{ gap: space.lg, maxWidth: 640 }}>
      <KidPicker kids={kids} value={kid} onChange={(id) => { setKid(id); setDone(null); }} label="Who does it?" />
      {touched && errs.kid ? <T variant="caption" color={colors.negative}>{errs.kid}</T> : null}
      <ChipGroup label="Icon" value={emoji} onChange={setEmoji} options={(EMOJIS.includes(emoji) ? EMOJIS : [emoji, ...EMOJIS]).map((e) => ({ value: e, label: e }))} />
      <Field label="Chore" value={title} onChangeText={(t) => { setTitle(t); setDone(null); }} placeholder="e.g. Feed the dog" error={touched ? errs.title : null} accessibilityLabel="Chore name" />
      <Field label={withSymbol('Reward')} value={reward} onChangeText={setReward} keyboardType="decimal-pad" placeholder={example(200)} error={touched ? errs.reward : null} accessibilityLabel={inUnit('Chore reward')} />
      <ToggleRow label="Repeat every game month" description="Reopens after it's been paid" value={recurring} onChange={setRecurring} mood="play" />
      <FormError error={create.error ?? update.error} />
      {done ? <T variant="label" color={colors.positive}>✓ {done}</T> : null}
      <Button title={chore ? 'Save chore' : 'Create chore'} mood="play" onPress={submit} loading={create.isPending || update.isPending} />
    </Card>
  );
}
