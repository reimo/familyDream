import { useState } from 'react';
import { router } from 'expo-router';
import { Button, Card, T, colors, space } from '@familydream/ui';
import { Page } from '@/components/shell/Page';
import { AddParentForm } from '@/components/onboarding/MemberForms';

export default function AddParentScreen() {
  const [added, setAdded] = useState<string | null>(null);
  return (
    <Page title="Add a parent 🧑‍🤝‍🧑" subtitle="Co-parents can see the real-money accounts, approve requests and manage the kids' game." back="/family">
      <Card style={{ gap: space.lg, maxWidth: 640 }}>
        {added ? (
          <Card tint={colors.real.tint} style={{ gap: space.sm }}>
            <T variant="heading">✅ {added} can sign in now</T>
            <T>They use the email and temporary password you set.</T>
            <Button title="Back to Family" onPress={() => router.replace('/family')} />
          </Card>
        ) : (
          <AddParentForm onAdded={(m) => setAdded(m.displayName)} />
        )}
      </Card>
    </Page>
  );
}
