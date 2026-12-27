import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import type { KidGoal } from '@familydream/schemas';
import { Button, ChipGroup, EmptyState, Field, Pill, ProgressBar, Row, T, colors, font, space, scaled } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { AmountInput, SectionTitle } from '../shared/layout';
import { fmt, parseDollars } from '../shared/util';
import { errorMessage } from './hooks';

const GOAL_EMOJIS = ['🎯', '🚲', '🎮', '🧸', '📚', '🎧', '⚽', '🛹', '🎨', '🐶', '✈️', '💻'];
const MAX_ACTIVE = 10;

function monthsText(g: KidGoal): string {
  if (g.achievedAt) return 'Reached! 🎉';
  if (g.monthsToGo == null) return 'Add a little more each month to get there';
  if (g.monthsToGo === 0) return 'You have enough!';
  return `About ${g.monthsToGo} game month${g.monthsToGo === 1 ? '' : 's'} to go`;
}

/** savings goals on the Save screen: SAVE money set aside per goal, months to go, add/delete */
export function KidGoals({ userId, readOnly, saveCents }: { userId?: string; readOnly: boolean; saveCents: number }) {
  const q = useApiQuery('listKidGoals', userId ? { query: { userId } } : {});
  const del = useApiMutation('deleteKidGoal', { invalidate: ['listKidGoals'] });
  const [adding, setAdding] = useState(false);
  const goals = q.data ?? [];
  const active = goals.filter((g) => !g.achievedAt).length;
  const free = Math.max(0, saveCents - goals.reduce((s, g) => s + g.savedCents, 0));

  return (
    <View style={{ gap: space.md }}>
      <SectionTitle
        emoji="🎯"
        right={!readOnly && !adding && active < MAX_ACTIVE ? <Button mood="play" kind="ghost" icon="➕" title="New goal" onPress={() => setAdding(true)} style={{ paddingHorizontal: 0 }} /> : null}
      >
        My goals
      </SectionTitle>
      {q.error ? <T color={colors.negative}>{errorMessage(q.error)}</T> : null}
      {q.isLoading ? <T variant="caption">Loading goals…</T> : null}
      {!q.isLoading && !goals.length && !adding ? (
        <EmptyState emoji="🎯" title="No goals yet" body={readOnly ? 'No savings goals set yet.' : 'What are you saving for? Set a goal and watch the bar fill up.'} />
      ) : null}
      {goals.length ? (
        <T variant="caption">
          {free > 0
            ? `${fmt(free)} in Save isn't set aside for a goal yet.${readOnly ? '' : ' Pick a goal and put it to work!'}`
            : 'All your Save money is set aside for goals.'}
        </T>
      ) : null}
      {goals.map((g) => (
        <GoalRow
          key={g.id}
          g={g}
          free={free}
          onDelete={readOnly ? undefined : () => del.mutate({ params: { id: g.id } })}
          deleting={del.isPending && del.variables?.params?.id === g.id}
        />
      ))}
      {del.error ? <T variant="caption" color={colors.negative}>{errorMessage(del.error)}</T> : null}
      {adding && !readOnly ? <NewGoalForm onDone={() => setAdding(false)} /> : null}
      {!readOnly && active >= MAX_ACTIVE ? <T variant="caption">You have {MAX_ACTIVE} goals — finish or remove one to add another.</T> : null}
    </View>
  );
}

const CONFIRM_MS = 3000;

/** onDelete omitted = read-only (a parent viewing a kid's goals) */
function GoalRow({ g, free, onDelete, deleting }: { g: KidGoal; free: number; onDelete?: () => void; deleting: boolean }) {
  const done = !!g.achievedAt;
  // two taps to delete: the first turns ✕ into "Delete?" for a few seconds
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => setConfirming(false), CONFIRM_MS);
    return () => clearTimeout(t);
  }, [confirming]);
  const press = () => {
    if (!onDelete) return;
    if (!confirming) return setConfirming(true);
    setConfirming(false);
    onDelete();
  };
  const ratio = g.targetCents > 0 ? g.progressCents / g.targetCents : 0;
  return (
    <View style={{ gap: space.xs, borderWidth: 1, borderColor: done ? colors.green : colors.line, borderRadius: 14, padding: space.md }}>
      <Row gap={space.sm} style={{ alignItems: 'center' }}>
        <Text style={{ fontSize: 24 }}>{g.emoji}</Text>
        <Text style={{ flex: 1, color: colors.ink, fontWeight: font.weight.bold, fontSize: font.size.md }} numberOfLines={1}>{g.name}</Text>
        {done ? <Pill text="Reached" color={colors.green} /> : null}
        {onDelete ? (
          <Pressable
            onPress={press}
            disabled={deleting}
            accessibilityRole="button"
            accessibilityLabel={confirming ? `Tap again to delete goal ${g.name}` : `Remove goal ${g.name}`}
            hitSlop={8}
            style={({ pressed }) => ({ opacity: pressed || deleting ? 0.5 : 1, padding: 4 })}
          >
            {confirming ? (
              <Text style={{ fontSize: font.size.sm, color: colors.negative, fontWeight: font.weight.bold }}>Delete?</Text>
            ) : (
              <Text style={{ fontSize: 16, color: colors.muted }}>✕</Text>
            )}
          </Pressable>
        ) : null}
      </Row>
      <View accessible accessibilityLabel={`${g.name}: ${fmt(g.progressCents)} of ${fmt(g.targetCents)}. ${monthsText(g)}`}>
        <ProgressBar value={Math.min(1, ratio)} color={colors.green} />
      </View>
      <Row style={{ justifyContent: 'space-between' }} wrap>
        <T variant="caption">{fmt(g.progressCents)} of {fmt(g.targetCents)} · {Math.round(Math.min(1, ratio) * 100)}%</T>
        <T variant="caption" color={done ? colors.green : colors.inkSoft}>{monthsText(g)}</T>
      </Row>
      {onDelete ? <GoalMoney g={g} free={free} /> : null}
    </View>
  );
}

/** set Save money aside for one goal, or free it again; the money itself stays in Save and keeps earning */
function GoalMoney({ g, free }: { g: KidGoal; free: number }) {
  const [mode, setMode] = useState<'in' | 'out' | null>(null);
  const [amount, setAmount] = useState('');
  const move = useApiMutation('allocateKidGoal', { invalidate: ['listKidGoals', 'gameOverview', 'learnProgress', 'notifications'] });
  const max = mode === 'out' ? g.savedCents : Math.min(free, g.targetCents - g.savedCents);
  const cents = parseDollars(amount);
  const canAdd = !g.achievedAt && free > 0 && g.savedCents < g.targetCents;
  const close = () => { setMode(null); setAmount(''); move.reset(); };

  if (!mode) {
    if (!canAdd && g.savedCents <= 0) return null;
    return (
      <Row wrap gap={space.sm}>
        {canAdd ? <Button mood="play" kind="secondary" icon="➕" title="Put money in" accessibilityLabel={`Put money in ${g.name}`} onPress={() => setMode('in')} /> : null}
        {g.savedCents > 0 ? <Button mood="play" kind="ghost" title="Take out" accessibilityLabel={`Take money out of ${g.name}`} onPress={() => setMode('out')} /> : null}
      </Row>
    );
  }
  return (
    <View style={{ gap: space.sm }}>
      <AmountInput value={amount} onChange={setAmount} label={mode === 'in' ? 'Put in how much?' : 'Take out how much?'} max={max} quick={[100, 500, 1000].map(scaled).filter((q) => q <= max)} />
      {mode === 'out' ? <T variant="caption">It stays in Save, ready for another goal.</T> : null}
      {move.error ? <T variant="caption" color={colors.negative}>{errorMessage(move.error)}</T> : null}
      <Row wrap gap={space.sm}>
        <Button
          mood="play"
          title={mode === 'in' ? 'Put it in' : 'Take it out'}
          disabled={!cents || cents > max}
          loading={move.isPending}
          onPress={() => cents && move.mutate({ params: { id: g.id }, body: { amountCents: mode === 'in' ? cents : -cents } }, { onSuccess: close })}
        />
        <Button mood="play" kind="ghost" title="Cancel" onPress={close} />
      </Row>
    </View>
  );
}

function NewGoalForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState(GOAL_EMOJIS[0]!);
  const [amount, setAmount] = useState('');
  const create = useApiMutation('createKidGoal', { invalidate: ['listKidGoals', 'notifications'] });
  const cents = parseDollars(amount);
  const valid = name.trim().length > 0 && !!cents && cents > 0;
  return (
    <View style={{ gap: space.md, backgroundColor: `${colors.green}10`, borderRadius: 14, padding: space.md }}>
      <ChipGroup label="Pick an icon" value={emoji} onChange={setEmoji} options={GOAL_EMOJIS.map((e) => ({ value: e, label: e }))} />
      <Field label="What are you saving for?" value={name} onChangeText={setName} placeholder="e.g. New bike" maxLength={40} />
      <AmountInput value={amount} onChange={setAmount} label="How much does it cost?" quick={[1000, 2500, 5000, 10000].map(scaled)} />
      {create.error ? <T color={colors.negative}>{errorMessage(create.error)}</T> : null}
      <Row wrap gap={space.sm}>
        <Button
          mood="play"
          icon="🎯"
          title="Set goal"
          disabled={!valid}
          loading={create.isPending}
          onPress={() => cents && create.mutate({ body: { name: name.trim(), emoji, targetCents: cents } }, { onSuccess: onDone })}
          style={{ flexGrow: 1 }}
        />
        <Button mood="play" kind="secondary" title="Cancel" onPress={onDone} style={{ flexGrow: 1 }} />
      </Row>
    </View>
  );
}
