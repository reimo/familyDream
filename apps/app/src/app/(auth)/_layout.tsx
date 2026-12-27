import { Redirect, Stack, useSegments } from 'expo-router';
import { colors } from '@familydream/ui';
import { useAuth } from '@/lib/auth';
import { Splash } from '@/components/shell/Splash';

/** auth screens a signed-in member may still open (a reset link works even while signed in) */
const OPEN_WHEN_SIGNED_IN = new Set(['reset-password']);

export default function AuthLayout() {
  const { status, isParent, justSignedUp } = useAuth();
  const segments = useSegments() as string[];
  const screen = segments[segments.length - 1] ?? '';
  if (status === 'loading' || status === 'offline') return <Splash />;
  if (status === 'signedIn' && !OPEN_WHEN_SIGNED_IN.has(screen)) {
    return <Redirect href={isParent ? (justSignedUp ? '/family/setup' : '/real') : '/play'} />;
  }
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />;
}
