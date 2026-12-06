import { router, useLocalSearchParams } from 'expo-router';
import { Avatar, Button, Card, EmptyState, Pill, colors } from '@familydream/ui';
import { useApiQuery } from '@/lib/api';
import { ErrorCard, LoadingCards, Page } from '@/components/shell/Page';
import { EditMemberCard, RemoveMemberCard } from '@/components/onboarding/ManageMember';

/** Edit or remove any family member. Kids also have a full controls screen at /family/child/[id]. */
export default function MemberScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const fam = useApiQuery('family');
  const member = fam.data?.members.find((m) => m.id === id);

  if (fam.error && !fam.data) return <Page title="Family member" back="/family"><ErrorCard error={fam.error} onRetry={() => fam.refetch()} /></Page>;
  if (!fam.data) return <Page title="Family member" back="/family"><LoadingCards count={2} /></Page>;
  if (!member) return <Page title="Family member" back="/family"><Card><EmptyState emoji="🔍" title="We couldn't find that family member" /></Card></Page>;

  const isKid = member.role === 'CHILD';
  return (
    <Page
      eyebrow={isKid ? 'Kid' : 'Parent'}
      title={member.displayName}
      back="/family"
      actions={
        <>
          <Pill text={isKid ? 'Kid' : 'Parent'} color={isKid ? colors.play.primary : colors.real.primary} />
          <Avatar emoji={member.avatar} size={48} bg={isKid ? colors.play.tint : colors.real.tint} />
        </>
      }
    >
      {isKid ? (
        <Button title="Open kid controls" kind="secondary" onPress={() => router.push({ pathname: '/family/child/[id]', params: { id: member.id } })} />
      ) : null}
      <EditMemberCard key={`edit-${member.id}`} member={member} />
      <RemoveMemberCard member={member} onRemoved={() => router.replace('/family')} />
    </Page>
  );
}
