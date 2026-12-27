import { useState } from 'react';
import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Avatar, Button, Card, Divider, Pill, Row, T, colors, font, space } from '@familydream/ui';
import { useApiQuery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Page, SectionHeader, Split, TextLink } from '@/components/shell/Page';
import { showCode } from '@/components/family/FamilyCode';
import { AddKidForm, AddParentForm } from '@/components/onboarding/MemberForms';

/** First-run setup after sign-up: family code, add kids, optionally a co-parent, then go. */
export default function FamilySetup() {
  const { family, user, finishSetup } = useAuth();
  const fam = useApiQuery('family');
  const [showParent, setShowParent] = useState(false);
  const kids = (fam.data?.members ?? []).filter((m) => m.role === 'CHILD');
  const parents = (fam.data?.members ?? []).filter((m) => m.role === 'PARENT');

  const done = (to: '/real' | '/play') => {
    finishSetup();
    router.replace(to);
  };

  return (
    <Page eyebrow="Getting started" title={`Welcome, ${family?.name ?? 'family'}! 🎉`} subtitle="Add your kids so they can sign in and start playing. You can change anything later in the Family tab.">
      <Split
        left={
          <>
            <Card style={{ gap: space.lg }}>
              <SectionHeader title={kids.length ? 'Add another kid' : 'Add your first kid'} />
              <AddKidForm submitLabel={kids.length ? 'Add another kid' : 'Add kid'} />
            </Card>
            <Card style={{ gap: space.md }}>
              <SectionHeader title="Another parent?" action={showParent ? null : <TextLink title="+ Add a parent" onPress={() => setShowParent(true)} />} />
              {showParent ? <AddParentForm onAdded={() => setShowParent(false)} /> : <T>Invite a partner or co-parent so you can both approve requests and track money.</T>}
            </Card>
          </>
        }
        right={
          <>
            <Card tint={colors.play.tint} style={{ gap: space.md }}>
              <SectionHeader title="Your family code" />
              <Text accessibilityLabel={`Family code ${family?.joinCode ?? ''}`} style={{ fontSize: 34, fontWeight: font.weight.heavy, letterSpacing: 4, color: colors.play.primary }}>
                {showCode(family?.joinCode)}
              </Text>
              <T>The first time on a device, kids tap "I'm a kid", type this code, pick their avatar and enter their PIN.</T>
            </Card>
            <Card style={{ gap: space.md }}>
              <SectionHeader title="Your family" action={<Pill text={`${parents.length + kids.length} member${parents.length + kids.length === 1 ? '' : 's'}`} />} />
              {[...parents, ...kids].map((m, i) => (
                <View key={m.id}>
                  {i ? <Divider inset={52} /> : null}
                  <Row style={{ paddingVertical: space.sm }}>
                    <Avatar emoji={m.avatar} size={40} />
                    <View style={{ flex: 1 }}>
                      <T variant="label" color={colors.ink}>{m.displayName}{m.id === user?.id ? ' (you)' : ''}</T>
                      <T variant="caption">{m.role === 'PARENT' ? 'Parent' : `Kid · age group ${m.ageBand}`}</T>
                    </View>
                  </Row>
                </View>
              ))}
              {kids.length === 0 ? <T variant="caption">No kids yet. Add one on the left.</T> : null}
            </Card>
            <Card style={{ gap: space.md }}>
              <SectionHeader title="What's next" />
              <T>🏦 Add your real accounts and goals on the Home tab (only parents can see them).</T>
              <T>🎮 Kids get a play-money allowance every game month. Game time moves one month per real week (change it in Family → Game clock).</T>
              <Button title={kids.length ? "I'm done, let's go" : 'Skip for now'} kind={kids.length ? 'primary' : 'secondary'} onPress={() => done('/real')} />
            </Card>
          </>
        }
      />
    </Page>
  );
}
