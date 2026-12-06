import { View } from 'react-native';
import { router, type Href } from 'expo-router';
import type { GameClockMode, Member } from '@familydream/schemas';
import { Avatar, Button, Card, CountBadge, Divider, ListRow, Money, Pill, Row, SegmentedControl, Skeleton, T, colors, space } from '@familydream/ui';
import { useApiMutation, useApiQuery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FormError, Grid, Page, QueryView, SectionHeader, Split, TextLink } from '@/components/shell/Page';
import { KidLinks } from '@/components/real/KidLinks';
import { ApprovalRow } from '@/components/real/ApprovalCard';
import { useDecide } from '@/components/real/approvals';

const CLOCK_HELP: Record<GameClockMode, string> = {
  DAILY: '1 real day = 1 game month. Interest and loan payments happen daily.',
  HOURLY: '1 real hour = 1 game month. Great for demos — things move fast!',
  MANUAL: 'Time only moves when you press "Advance one month".',
};

export default function FamilyScreen() {
  const { refreshMe } = useAuth();
  const fam = useApiQuery('family');
  const approvals = useApiQuery('approvals', {}, { refetchInterval: 30_000 });
  const decide = useDecide();
  const setClock = useApiMutation('setClock', { invalidate: ['family', 'me'] });
  const advance = useApiMutation('advanceMonth');

  return (
    <Page
      account
      eyebrow="Family"
      title="Family & game controls"
      subtitle="Set up the money game for each kid and approve their requests."
      onRefresh={() => { void fam.refetch(); void approvals.refetch(); }}
      refreshing={fam.isRefetching}
      actions={
        <>
          <Button title="Give reward" icon="🎁" kind="secondary" onPress={() => router.push('/family/reward')} />
          <Button title="New chore" icon="🧹" kind="secondary" onPress={() => router.push('/family/chore')} />
        </>
      }
    >
      <QueryView query={fam}>
        {({ family, members }) => {
          const kids = members.filter((m) => m.role === 'CHILD');
          const parents = members.filter((m) => m.role === 'PARENT');
          const pending = approvals.data ?? [];
          return (
            <Split
              left={
                <>
                  <Card>
                    <SectionHeader
                      title="Approvals"
                      action={<Row gap={space.sm}><CountBadge count={pending.length} /><TextLink title="Open inbox" onPress={() => router.push('/family/approvals')} /></Row>}
                    />
                    {decide.error ? <FormError error={decide.error} /> : null}
                    {approvals.isPending ? <Skeleton height={60} /> : pending.length === 0 ? (
                      <T>✅ Nothing waiting. Nice!</T>
                    ) : (
                      pending.slice(0, 3).map((it, i) => (
                        <View key={`${it.kind}-${it.id}`}>
                          {i ? <Divider /> : null}
                          <ApprovalRow item={it} onDecide={(decision) => decide.mutate({ item: it, decision })} />
                        </View>
                      ))
                    )}
                    {pending.length > 3 ? <Button title={`See all ${pending.length}`} kind="ghost" onPress={() => router.push('/family/approvals')} /> : null}
                  </Card>

                  <Card>
                    <SectionHeader title="Kids" action={<TextLink title="+ Add a kid" onPress={() => router.push('/family/add-kid')} />} />
                    {kids.length === 0 ? <T>No kids yet. Add one so they can start playing.</T> : kids.map((m, i) => (
                      <View key={m.id}>
                        {i ? <Divider inset={56} /> : null}
                        <MemberRow member={m} onPress={() => router.push({ pathname: '/family/child/[id]', params: { id: m.id } })} />
                        <KidLinks id={m.id} name={m.displayName} />
                      </View>
                    ))}
                  </Card>
                  <Card>
                    <SectionHeader title="Parents" action={<TextLink title="+ Add a parent" onPress={() => router.push('/family/add-parent')} />} />
                    {parents.map((m, i) => (
                      <View key={m.id}>
                        {i ? <Divider inset={56} /> : null}
                        <MemberRow member={m} onPress={() => router.push({ pathname: '/family/member/[id]', params: { id: m.id } } as Href)} />
                      </View>
                    ))}
                  </Card>
                </>
              }
              right={
                <>
                  <Card tint={colors.play.tint} style={{ gap: space.md }}>
                    <SectionHeader title="⏱️ Game clock" action={<Pill text={`Month ${family.gameMonth}`} color={colors.play.primary} />} />
                    <SegmentedControl<GameClockMode>
                      mood="play"
                      value={family.gameClockMode}
                      onChange={(mode) => setClock.mutate({ body: { mode } }, { onSuccess: () => { void refreshMe(); } })}
                      options={[{ value: 'MANUAL', label: 'Manual' }, { value: 'DAILY', label: 'Daily' }, { value: 'HOURLY', label: 'Hourly' }]}
                    />
                    <T variant="caption" color={colors.inkSoft}>{CLOCK_HELP[family.gameClockMode]}</T>
                    <FormError error={setClock.error ?? advance.error} />
                    <Button
                      title="Advance one month ⏩"
                      mood="play"
                      loading={advance.isPending}
                      onPress={() => advance.mutate({ body: { months: 1 } }, { onSuccess: () => { void refreshMe(); } })}
                    />
                    <T variant="caption">Posts allowance and savings interest, and makes loan payments due.</T>
                  </Card>
                  <Card style={{ gap: space.sm }}>
                    <SectionHeader title="Kid sign-in" />
                    <T>Kids sign in with this family code and their own PIN:</T>
                    <View style={{ alignSelf: 'flex-start', paddingHorizontal: space.lg, paddingVertical: space.sm, borderRadius: 12, backgroundColor: colors.real.tint }}>
                      <T variant="title" color={colors.real.primary} style={{ letterSpacing: 4 }}>{family.joinCode}</T>
                    </View>
                  </Card>
                  <Card style={{ gap: space.sm }}>
                    <SectionHeader title="🔒 Family data" />
                    <T>Download everything as a file, or delete the family and all its data.</T>
                    <Row wrap gap={space.sm}>
                      <Button title="Export data" icon="📦" kind="secondary" onPress={() => router.push('/family/settings' as Href)} />
                      <Button title="Danger zone" icon="⚠️" kind="ghost" onPress={() => router.push('/family/settings' as Href)} />
                    </Row>
                  </Card>
                </>
              }
            />
          );
        }}
      </QueryView>
    </Page>
  );
}

function MemberRow({ member, onPress }: { member: Member; onPress?: () => void }) {
  const ov = useApiQuery('gameOverview', { query: { userId: member.id } }, { retry: false });
  const age = member.birthYear ? new Date().getFullYear() - member.birthYear : null;
  return (
    <ListRow
      onPress={onPress}
      accessibilityLabel={`${member.displayName}${onPress ? ', open controls' : ''}`}
      leading={<Avatar emoji={member.avatar} size={44} bg={member.role === 'CHILD' ? colors.play.tint : colors.real.tint} />}
      trailing={
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          {ov.data ? <Money cents={ov.data.totalCents} variant="label" style={{ color: colors.ink }} /> : ov.isPending ? <Skeleton width={70} height={14} /> : <T variant="caption">—</T>}
          <T variant="caption">{ov.data ? `Lvl ${ov.data.xp.level} · game $` : 'game balance'}</T>
        </View>
      }
    >
      <Row gap={space.sm}>
        <T variant="label" color={colors.ink} style={{ fontSize: 16 }}>{member.displayName}</T>
        <Pill text={member.role === 'CHILD' ? 'Kid' : 'Parent'} color={member.role === 'CHILD' ? colors.play.primary : colors.real.primary} />
      </Row>
      <T variant="caption">
        {[age != null ? `Age ${age}` : null, member.settings ? `Allowance $${(member.settings.allowanceCents / 100).toFixed(2)}/mo` : null, ov.data?.pendingCount ? `${ov.data.pendingCount} pending` : null].filter(Boolean).join(' · ') || ' '}
      </T>
    </ListRow>
  );
}

