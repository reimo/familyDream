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
import { FamilyCodeCard } from '@/components/family/FamilyCode';
import { AllowanceDay } from '@/components/family/AllowanceDay';
import { CashOwedList, StoreOwedList } from '@/components/family/CashOwed';
import { money } from '@/components/real/format';
import { periodName } from '@/components/real/savings';

const CLOCK_HELP: Record<GameClockMode, string> = {
  WEEKLY: '1 real week = 1 game month. Allowance once a week, like most families do it.',
  DAILY: '1 real day = 1 game month. Interest and loan payments happen daily.',
  HOURLY: '1 real hour = 1 game month. Great for demos — things move fast!',
  MANUAL: 'Time only moves when you press "Advance one month".',
};

export default function FamilyScreen() {
  const { refreshMe } = useAuth();
  const fam = useApiQuery('family');
  const approvals = useApiQuery('approvals', {}, { refetchInterval: 30_000 });
  const cash = useApiQuery('listCashOuts');
  const orders = useApiQuery('listStoreOrders');
  const checkIn = useApiQuery('checkIn');
  const decide = useDecide();
  const setClock = useApiMutation('setClock', { invalidate: ['family', 'me'] });
  const advance = useApiMutation('advanceMonth');

  return (
    <Page
      account
      eyebrow="Family"
      title="Family & game controls"
      subtitle="Set up the money game for each kid and approve their requests."
      onRefresh={() => { void fam.refetch(); void approvals.refetch(); void cash.refetch(); void orders.refetch(); void checkIn.refetch(); }}
      refreshing={fam.isRefetching}
      actions={
        <>
          <Button title="Give reward" icon="🎁" kind="secondary" onPress={() => router.push('/family/reward')} />
          <Button title="Chores" icon="🧹" kind="secondary" onPress={() => router.push('/family/chores' as Href)} />
          <Button title="Store" icon="🏪" kind="secondary" onPress={() => router.push('/family/store' as Href)} />
        </>
      }
    >
      <QueryView query={fam}>
        {({ family, members }) => {
          const kids = members.filter((m) => m.role === 'CHILD');
          const parents = members.filter((m) => m.role === 'PARENT');
          const pending = approvals.data ?? [];
          const owed = (cash.data ?? []).filter((c) => c.state === 'OWED');
          const rewards = (orders.data ?? []).filter((r) => r.state === 'OWED');
          return (
            <Split
              left={
                <>
                  {checkIn.data && kids.length ? (
                    <Card tint={checkIn.data.due ? colors.real.tint : undefined} style={{ gap: space.sm }}>
                      <SectionHeader title={checkIn.data.due ? '🗓️ Time for your weekly check-in' : '🗓️ Weekly check-in'} />
                      <T>{checkIn.data.due ? 'Ten minutes with the kids: approvals, cash to hand over, and how their month went.' : checkIn.data.lastCheckInAt ? 'All done for this week. You can look back at it any time.' : 'Once a week, ten minutes with the kids. We will remind you here, or start whenever you like.'}</T>
                      <Row wrap><Button title={checkIn.data.due ? 'Start check-in' : 'Open check-in'} kind={checkIn.data.due ? 'primary' : 'secondary'} onPress={() => router.push('/family/checkin' as Href)} /></Row>
                    </Card>
                  ) : null}
                  {owed.length ? (
                    <Card>
                      <SectionHeader title="💵 Cash to hand over" />
                      <T variant="caption">You approved these. Give them the real money, then tick it off.</T>
                      <CashOwedList items={owed} />
                    </Card>
                  ) : null}
                  {rewards.length ? (
                    <Card>
                      <SectionHeader title="🎁 Rewards to hand over" />
                      <T variant="caption">Bought in the family store and approved by you.</T>
                      <StoreOwedList items={rewards} />
                    </Card>
                  ) : null}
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
                        <MemberRow member={m} period={periodName(family.gameClockMode)} onPress={() => router.push({ pathname: '/family/child/[id]', params: { id: m.id } })} />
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
                      options={[{ value: 'MANUAL', label: 'Manual' }, { value: 'WEEKLY', label: 'Weekly' }, { value: 'DAILY', label: 'Daily' }, { value: 'HOURLY', label: 'Hourly' }]}
                    />
                    <T variant="caption" color={colors.inkSoft}>{CLOCK_HELP[family.gameClockMode]}</T>
                    <AllowanceDay family={family} />
                    <FormError error={setClock.error ?? advance.error} />
                    <Button
                      title="Advance one month ⏩"
                      mood="play"
                      loading={advance.isPending}
                      onPress={() => advance.mutate({ body: { months: 1 } }, { onSuccess: () => { void refreshMe(); } })}
                    />
                    <T variant="caption">Posts allowance and savings interest, and makes loan payments due.</T>
                  </Card>
                  <FamilyCodeCard code={family.joinCode} />
                  <Card style={{ gap: space.sm }}>
                    <SectionHeader title="🔒 Devices & data" />
                    <T>See the kids' devices, download everything as a file, or delete the family and all its data.</T>
                    <Row wrap gap={space.sm}>
                      <Button title="Open settings" icon="⚙️" kind="secondary" onPress={() => router.push('/family/settings' as Href)} />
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

function MemberRow({ member, period, onPress }: { member: Member; period?: string; onPress?: () => void }) {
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
          <T variant="caption">{ov.data ? `Lvl ${ov.data.xp.level} · play money` : 'game balance'}</T>
        </View>
      }
    >
      <Row gap={space.sm}>
        <T variant="label" color={colors.ink} style={{ fontSize: 16 }}>{member.displayName}</T>
        <Pill text={member.role === 'CHILD' ? 'Kid' : 'Parent'} color={member.role === 'CHILD' ? colors.play.primary : colors.real.primary} />
      </Row>
      <T variant="caption">
        {[age != null ? `Age ${age}` : null, member.settings ? `Allowance ${money(member.settings.allowanceCents)} a ${period ?? 'month'}` : null, ov.data?.pendingCount ? `${ov.data.pendingCount} pending` : null].filter(Boolean).join(' · ') || ' '}
      </T>
    </ListRow>
  );
}

