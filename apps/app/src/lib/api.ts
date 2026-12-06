import { Platform } from 'react-native';
import { useMutation, useQuery, useQueryClient, type UseQueryOptions } from '@tanstack/react-query';
import { createApiClient, type Body, type CallOptions, type EndpointName, type Res } from '@familydream/schemas';
import { tokenStore } from './storage';

const defaultHost = Platform.OS === 'android' ? 'http://10.0.2.2:4300' : 'http://localhost:4300';
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? defaultHost;

export const session = {
  accessToken: null as string | null,
  refreshToken: null as string | null,
  onSignedOut: () => {},
  async load() {
    this.accessToken = await tokenStore.get('fd.access');
    this.refreshToken = await tokenStore.get('fd.refresh');
  },
  async save(access: string | null, refresh: string | null) {
    this.accessToken = access;
    this.refreshToken = refresh;
    await tokenStore.set('fd.access', access);
    await tokenStore.set('fd.refresh', refresh);
  },
};

export const api = createApiClient({
  baseUrl: API_URL,
  getAccessToken: () => session.accessToken,
  onUnauthorized: async () => {
    if (!session.refreshToken) return false;
    try {
      const r = await api.call('refresh', { body: { refreshToken: session.refreshToken } });
      await session.save(r.accessToken, r.refreshToken);
      return true;
    } catch {
      await session.save(null, null);
      session.onSignedOut();
      return false;
    }
  },
});

/** React Query wrapper. Query key = [name, opts]. */
export function useApiQuery<N extends EndpointName>(
  name: N,
  opts: CallOptions<N> = {},
  options: Omit<UseQueryOptions<Res<N>>, 'queryKey' | 'queryFn'> = {},
) {
  return useQuery<Res<N>>({ queryKey: [name, opts], queryFn: () => api.call(name, opts), ...options });
}

/**
 * Mutation wrapper. `mutate({ body, params })`. Invalidates the listed query names on success
 * (defaults to everything under the `game`/`real`/`learn` families via `invalidateAll`).
 */
export function useApiMutation<N extends EndpointName>(name: N, cfg: { invalidate?: EndpointName[] | 'all' } = { invalidate: 'all' }) {
  const qc = useQueryClient();
  return useMutation<Res<N>, Error, { body?: Body<N>; params?: Record<string, string> }>({
    mutationFn: (v) => api.call(name, v as CallOptions<N>),
    onSuccess: async () => {
      if (cfg.invalidate === 'all' || cfg.invalidate == null) await qc.invalidateQueries();
      else await Promise.all(cfg.invalidate.map((n) => qc.invalidateQueries({ queryKey: [n] })));
    },
  });
}
