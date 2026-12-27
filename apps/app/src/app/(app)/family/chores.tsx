import { View } from 'react-native';
import { router, type Href } from 'expo-router';
import type { Chore } from '@familydream/schemas';
import { Avatar, Button, Card, Divider, EmptyState, ListRow, Pill, Row, T, colors, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { confirmAction } from '@/components/shell/AccountButton';
import { FormError, Page, QueryView, SectionHeader } from '@/components/shell/Page';
import { money } from '@/components/real/format';

const QUERIES = ['listChores', 'gameOverview', 'checkIn', 'approvals'] as const;
const STATE: Record<Chore['status'], { text: string; color: string }> = {
  OPEN: { text: 'To do', color: colors.blue },
  DONE: { text: 'Waiting for your OK', color: colors.orange },
  PAID: { text: 'Paid', color: colors.green },
};

export default function ManageChores() {
  const chores = useApiQuery('listChores');
  const fam = useApiQuery('family');
  const update = useApiMutation('updateChore', { invalidate: [...QUERIES] });
  const remove = useApiMutation('deleteChore', { invalidate: [...QUERIES] });

  return (
    <Page
      title="Chores 🧹"
      subtitle="Change the reward, pause one for the holidays, or remove it."
      back="/family"
      onRefresh={() => chores.refetch()}
      refreshing={chores.isRefetching}
      actions={<Button title="New chore" icon="＋" onPress={() => router.push('/family/chore')} />}
    >
      <FormError error={update.error ?? remove.error} />
      <QueryView query={chores}>
        {(all) => {
          const kids = (fam.data?.members ?? []).filter((m) => all.some((c) => c.assigneeId === m.id));
          if (!all.length) return <Card><EmptyState emoji="🧹" title="No chores yet" body="Add one and the kids can start earning." /></Card>;
          return kids.map((k) => (
            <Card key={k.id}>
              <SectionHeader title={k.displayName} action={<Avatar emoji={k.avatar} size={32} bg={colors.play.tint} />} />
              {all.filter((c) => c.assigneeId === k.id).map((c, i) => (
                <View key={c.id}>
                  {i ? <Divider /> : null}
                  <ListRow
                    onPress={() => router.push({ pathname: '/family/chore', params: { id: c.id } } as unknown as Href)}
                    accessibilityLabel={`Edit chore ${c.title}`}
                    leading={<T variant="title">{c.emoji}</T>}
                    trailing={<T variant="label" color={colors.ink}>{money(c.rewardCents)}</T>}
                  >
                    <T variant="label" color={colors.ink}>{c.title}</T>
                    <Row gap={space.sm} wrap>
                      <Pill text={c.paused ? 'Paused' : STATE[c.status].text} color={c.paused ? colors.muted : STATE[c.status].color} />
                      <T variant="caption">{c.recurring ? 'Every game month' : 'Once'}</T>
                    </Row>
                  </ListRow>
                  <Row gap={space.sm} wrap style={{ paddingBottom: space.sm }}>
                    <Button
                      title={c.paused ? 'Resume' : 'Pause'}
                      kind="ghost"
                      accessibilityLabel={`${c.paused ? 'Resume' : 'Pause'} ${c.title}`}
                      onPress={() => update.mutate({ params: { id: c.id }, body: { paused: !c.paused } })}
                    />
                    <Button
                      title="Delete"
                      kind="ghost"
                      accessibilityLabel={`Delete ${c.title}`}
                      onPress={() => confirmAction('Delete this chore?', `“${c.title}” goes away. Money already earned stays.`, 'Delete', () => remove.mutate({ params: { id: c.id } }))}
                    />
                  </Row>
                </View>
              ))}
            </Card>
          ));
        }}
      </QueryView>
    </Page>
  );
}
