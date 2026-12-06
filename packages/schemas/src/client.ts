import { endpoints, type Body, type EndpointName, type Query, type Res } from './endpoints';

export class ApiRequestError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export interface CallOptions<N extends EndpointName> {
  params?: Record<string, string>;
  body?: Body<N>;
  query?: Query<N>;
}

export interface ClientConfig {
  baseUrl: string;
  getAccessToken: () => string | null | Promise<string | null>;
  /** called on 401; return true if tokens were refreshed and the call should be retried once */
  onUnauthorized?: () => Promise<boolean>;
  fetch?: typeof fetch;
}

export function buildPath(path: string, params?: Record<string, string>): string {
  return path.replace(/:([A-Za-z]+)/g, (_, k: string) => {
    const v = params?.[k];
    if (v == null) throw new Error(`Missing path param ${k}`);
    return encodeURIComponent(v);
  });
}

/** Typed client: `api.call('gameOverview', { query: { userId } })` */
export function createApiClient(cfg: ClientConfig) {
  const f = cfg.fetch ?? fetch;
  async function call<N extends EndpointName>(name: N, opts: CallOptions<N> = {}, retried = false): Promise<Res<N>> {
    const def = endpoints[name];
    let url = cfg.baseUrl.replace(/\/$/, '') + buildPath(def.path, opts.params);
    if (opts.query) {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(opts.query as Record<string, unknown>)) if (v != null) qs.set(k, String(v));
      const s = qs.toString();
      if (s) url += `?${s}`;
    }
    const headers: Record<string, string> = {};
    const token = def.auth === 'public' ? null : await cfg.getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await f(url, { method: def.method, headers, body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
    if (res.status === 401 && !retried && def.auth !== 'public' && cfg.onUnauthorized && (await cfg.onUnauthorized())) {
      return call(name, opts, true);
    }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      const err = (data ?? {}) as { error?: string; message?: string };
      throw new ApiRequestError(res.status, err.error ?? 'HTTP_ERROR', err.message ?? res.statusText);
    }
    return data as Res<N>;
  }
  return { call };
}
export type ApiClient = ReturnType<typeof createApiClient>;
