import { useCallback, useEffect, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import type { AgeBand, Feature, GameOverview, Member } from '@familydream/schemas';
import { useApiMutation, useApiQuery } from '@/lib/api';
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
/** what can still be used: money waiting for a grown-up's answer is left out */
export function availableIn(o: GameOverview, bucket: GameOverview['wallets'][number]['bucket']): number {
  return o.wallets.find((w) => w.bucket === bucket)?.availableCents ?? 0;
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : 'Something went wrong';
}

/**
 * Celebrate newly unlocked achievements once: keeps the ids on screen until the kid dismisses them
 * (or leaves the screen) and tells the API exactly those ids have been seen (the overview keeps
 * reporting them until then). Pass enabled=false when a parent is only viewing a kid's game, so the
 * kid still gets their celebration.
 */
export function useCelebrateAchievements(ids: readonly string[] | undefined, enabled = true): { ids: string[]; dismiss: () => void } {
  const [shown, setShown] = useState<string[]>([]);
  const { mutate } = useApiMutation('markAchievementsSeen', { invalidate: ['gameOverview'] });
  const key = (ids ?? []).join(',');
  useEffect(() => {
    if (!enabled || !key) return;
    const fresh = key.split(',');
    setShown((prev) => [...new Set([...prev, ...fresh])]);
    mutate({ body: { ids: fresh } });
  }, [enabled, key, mutate]);
  const dismiss = useCallback(() => setShown([]), []);
  // don't let the banner linger: it goes away when the screen loses focus
  useFocusEffect(useCallback(() => () => setShown([]), []));
  return { ids: shown, dismiss };
}
