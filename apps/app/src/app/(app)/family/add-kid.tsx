import { useState } from 'react';
import { router } from 'expo-router';
import { Button, Card, Row, T, colors, space } from '@familydream/ui';
import { useAuth } from '@/lib/auth';
import { Page } from '@/components/shell/Page';
import { AddKidForm } from '@/components/onboarding/MemberForms';

export default function AddKidScreen() {
  const { family } = useAuth();
  const [added, setAdded] = useState<string | null>(null);
  return (
    <Page title="Add a kid 🧒" subtitle="They'll get their own play wallet and lessons for their age." back="/family">
      <Card style={{ gap: space.lg, maxWidth: 640 }}>
        {added ? (
          <Card tint={colors.play.tint} style={{ gap: space.sm }}>
            <T variant="heading">🎉 {added} is in!</T>
            <T>They can sign in now: "I'm a kid" → family code {family?.joinCode} → their avatar → their PIN.</T>
            <Row wrap>
              <Button title="Back to Family" onPress={() => router.replace('/family')} />
              <Button title="Add another" kind="secondary" onPress={() => setAdded(null)} />
            </Row>
          </Card>
        ) : (
          <AddKidForm onAdded={(m) => setAdded(m.displayName)} />
        )}
      </Card>
    </Page>
  );
}
