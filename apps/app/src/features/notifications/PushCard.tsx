import { useEffect, useState } from 'react';
import { Button, Card, Row, T, colors, space } from '@familydream/ui';
import { disablePush, enablePush, pushState, type PushState } from '@/lib/push';
import { FormError, SectionHeader } from '@/components/shell/Page';

const TEXT: Record<Exclude<PushState, 'unsupported'>, string> = {
  on: 'This device gets a notification even when FamilyDream is closed.',
  off: 'Get a notification on this device when something needs you, even when FamilyDream is closed.',
  blocked: "Notifications are blocked for this site. Allow them in your browser's site settings, then come back here.",
  'needs-install': 'On iPhone and iPad: tap Share, then “Add to Home Screen”, and open FamilyDream from there to turn notifications on.',
};

/** turn push notifications on or off for this device; hidden where the platform has none */
export function PushCard({ mood }: { mood: 'real' | 'play' }) {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => { void pushState().then(setState, () => setState('unsupported')); }, []);
  if (!state || state === 'unsupported') return null;

  const run = async (fn: () => Promise<PushState>) => {
    setBusy(true); setError(null);
    try { setState(await fn()); } catch (e) { setError(e); } finally { setBusy(false); }
  };

  return (
    <Card style={{ gap: space.sm }}>
      <SectionHeader title="Notifications on this device" />
      <T>{TEXT[state]}</T>
      <FormError error={error} />
      {state === 'on' ? <T variant="caption" color={colors.positive}>✅ On</T> : null}
      {state === 'on' || state === 'off' ? (
        <Row wrap>
          <Button mood={mood} kind="secondary" loading={busy} title={state === 'on' ? 'Turn off' : 'Turn on notifications'} onPress={() => void run(state === 'on' ? disablePush : enablePush)} />
        </Row>
      ) : null}
    </Card>
  );
}
