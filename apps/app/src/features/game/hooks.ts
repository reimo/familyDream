import { useCallback } from 'react';
import { router, useLocalSearchParams, type Href } from 'expo-router';
import type { AgeBand, Feature, GameOverview, Member } from '@familydream/schemas';
import { useApiQuery } from '@/lib/api';
import { useAuth } from '@/lib/auth';

/** `?userId=` support: a parent viewing a child's game read-only. */
export function useViewing() {
  const { user } = useAuth();
  const params = useLocalSearchParams<{ userId?: string }>();
  const userId = typeof params.userId === 'string' && params.userId && params.userId !== user?.id ? params.userId : undefined;
  return { userId, readOnly: !!userId };
}

export function useGame(userId?: string) {
  return useApiQuery('gameOverview', userId ? { query: { userId } } : {}, { staleTime: 15_000 });
}

/** age band of whoever's game is on screen (falls back to signed-in user) */
export function useBand(member?: Pick<Member, 'ageBand'> | null): AgeBand {
  const { user } = useAuth();
  return member?.ageBand ?? user?.ageBand ?? '10-13';
}

/** feature visibility for a member (parents see everything) */
export function featureOn(member: Member | undefined | null, f: Feature): boolean {
  if (!member || member.role === 'PARENT' || !member.settings) return true;
  return member.settings.visibleFeatures.includes(f);
}

/** navigate keeping `?userId=` when viewing a child */
export function useGo(userId?: string) {
  return useCallback(
    (path: string, extra: Record<string, string> = {}) => {
      const q = new URLSearchParams({ ...(userId ? { userId } : {}), ...extra }).toString();
      router.push((q ? `${path}?${q}` : path) as Href);
    },
    [userId],
  );
}

export function walletOf(o: GameOverview, bucket: GameOverview['wallets'][number]['bucket']): number {
  return o.wallets.find((w) => w.bucket === bucket)?.balanceCents ?? 0;
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Something went wrong';
}
