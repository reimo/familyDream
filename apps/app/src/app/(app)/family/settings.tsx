import { useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Card, Field, Row, T, colors, space } from '@familydream/ui';
import { api, useApiMutation, useApiQuery } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { FormError, Page, SectionHeader } from '@/components/shell/Page';
import { BalanceCheckCard } from '@/components/family/BalanceCheckCard';
import { DevicesCard } from '@/components/family/FamilyCode';
import { ConfirmButton } from '@/components/onboarding/ManageMember';

const NATIVE_SHARE_LIMIT = 400_000;

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/** Family data: export everything as JSON, or delete the family for good. */
export default function FamilySettings() {
  const fam = useApiQuery('family');
  const name = fam.data?.family.name ?? '';
  return (
    <Page eyebrow="Family" title="Devices & data" subtitle="Who can sign in without the family code, and your family's data." back="/family">
      <DevicesCard />
      <BalanceCheckCard />
      <ExportCard familyName={name} />
      <DeleteFamilyCard familyName={name} />
    </Page>
  );
}

function fileName(familyName: string) {
  const slug = familyName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'family';
  return `familydream-${slug}-${new Date().toISOString().slice(0, 10)}.json`;
}

function ExportCard({ familyName }: { familyName: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);

  const run = async () => {
    setBusy(true); setError(null); setDone(false);
    try {
      const data = await api.call('exportFamily', {});
      const json = JSON.stringify(data, null, 2);
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName(familyName);
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        // the share sheet passes the JSON as text; Android can't carry much more than ~500 KB that way
        if (json.length > NATIVE_SHARE_LIMIT) {
          throw new Error("Your family's data is too big to share from the phone. Open FamilyDream in a web browser and export it there.");
        }
        await Share.share({ title: fileName(familyName), message: json });
      }
      setDone(true);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: space.md }}>
      <SectionHeader title="📦 Export data" />
      <T>
        A JSON file with your family's members, kid settings, real-money accounts, transactions and goals, and every kid's game
        history (wallets, chores, loans, investments, budgets, lessons and badges). Passwords and PINs are never included.
      </T>
      <FormError error={error} />
      {done ? <T variant="caption" color={colors.positive}>✅ Export ready.</T> : null}
      <Row wrap>
        <Button title={Platform.OS === 'web' ? 'Download JSON' : 'Share export'} icon="⬇️" kind="secondary" loading={busy} onPress={() => void run()} />
      </Row>
    </Card>
  );
}

function DeleteFamilyCard({ familyName }: { familyName: string }) {
  const { signOut } = useAuth();
  const del = useApiMutation('deleteFamily', { invalidate: [] });
  const [confirmName, setConfirmName] = useState('');
  const [password, setPassword] = useState('');
  const nameOk = !!familyName && norm(confirmName) === norm(familyName);
  const ready = nameOk && password.length > 0;

  const submit = () => {
    if (!ready) return;
    del.mutate(
      { body: { password, confirmName: confirmName.trim() } },
      {
        onSuccess: async () => {
          await signOut();
          router.replace('/welcome');
        },
      },
    );
  };

  return (
    <Card style={{ gap: space.md, borderWidth: 1, borderColor: colors.negative }}>
      <SectionHeader title="⚠️ Danger zone" />
      <T color={colors.ink}>
        Deleting the family permanently removes every parent and kid account and all of their data. Everyone is signed out. This
        can't be undone, so export a copy first if you want one.
      </T>
      <View style={{ gap: space.md }}>
        <Field
          label={`Type the family name (${familyName || '…'}) to confirm`}
          value={confirmName}
          onChangeText={setConfirmName}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={familyName}
          accessibilityLabel="Family name to confirm"
          error={confirmName && !nameOk ? "That doesn't match the family name" : null}
        />
        <Field
          label="Your password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          accessibilityLabel="Your password"
        />
      </View>
      <FormError error={del.error} />
      <ConfirmButton
        title="Delete family…"
        icon="🗑️"
        confirmTitle="Delete everything forever"
        warning={`Last check: delete ${familyName} and all its data?`}
        disabled={!ready}
        loading={del.isPending}
        onConfirm={submit}
      />
    </Card>
  );
}
