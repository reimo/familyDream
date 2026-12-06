import cors from '@fastify/cors';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import type { z } from 'zod';
import { endpoints, type EndpointDef, type EndpointName } from '@familydream/schemas';
import type { Db } from './db';
import { env } from './env';
import { authHandlers } from './handlers/auth';
import { familyHandlers } from './handlers/family';
import { gameHandlers } from './handlers/game';
import { learnHandlers } from './handlers/learn';
import { onboardingHandlers } from './handlers/onboarding';
import { realHandlers } from './handlers/real';
import { verifyAccessToken, type AuthUser } from './lib/auth';
import { forbidden, HttpError, unauthorized } from './lib/errors';
import type { Ctx, Handlers } from './types';

export const handlers: Handlers = {
  ...authHandlers,
  ...familyHandlers,
  ...realHandlers,
  ...gameHandlers,
  ...learnHandlers,
  ...onboardingHandlers,
};

export interface AppOptions {
  db: Db;
  /** injectable clock for the lazy game tick (tests) */
  now?: () => Date;
  logger?: boolean;
  /** parse every response with its zod schema and log mismatches (default: on outside production) */
  checkResponses?: boolean;
}

const isLocalOrigin = (origin: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|[\w-]+\.localhost)(:\d+)?$/.test(origin);

function zodMessage(err: z.ZodError): string {
  return err.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join('; ');
}

async function authenticate(req: FastifyRequest, level: EndpointDef['auth']): Promise<AuthUser | null> {
  if (level === 'public') return null;
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw unauthorized();
  const user = await verifyAccessToken(header.slice('Bearer '.length).trim());
  if (level === 'parent' && user.role !== 'PARENT') throw forbidden('Only parents can do that', 'PARENT_ONLY');
  return user;
}

export async function buildApp(opts: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger ?? false,
    ajv: { customOptions: { coerceTypes: false } },
  });
  const now = opts.now ?? (() => new Date());
  const checkResponses = opts.checkResponses ?? env.isDev;

  await app.register(cors, {
    origin: (origin, cb) => {
      // non-browser clients send no Origin; any localhost origin (incl. the :8090 web dev server) is allowed in dev
      if (!origin || (env.isDev && isLocalOrigin(origin))) return cb(null, true);
      const allowed = ['http://localhost:8090', ...(process.env.CORS_ORIGINS ?? '').split(',')].map((s) => s.trim()).filter(Boolean);
      cb(null, allowed.includes(origin));
    },
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // tolerate empty JSON bodies (e.g. POST /game/chores/:id/complete)
  app.removeContentTypeParser('application/json');
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    const text = typeof body === 'string' ? body : body.toString('utf8');
    if (!text.trim()) return done(null, undefined);
    try {
      done(null, JSON.parse(text));
    } catch {
      done(new HttpError(400, 'INVALID_JSON', 'Body is not valid JSON'), undefined);
    }
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof HttpError) return reply.status(err.status).send({ error: err.code, message: err.message });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) {
      return reply.status(status).send({ error: status === 400 ? 'BAD_REQUEST' : 'HTTP_ERROR', message: (err as Error).message });
    }
    req.log.error(err);
    if (!opts.logger) console.error(err);
    return reply.status(500).send({ error: 'INTERNAL', message: 'Something went wrong' });
  });
  app.setNotFoundHandler((req, reply) => reply.status(404).send({ error: 'NOT_FOUND', message: `No route ${req.method} ${req.url}` }));

  app.get('/health', async () => ({ ok: true }));

  for (const name of Object.keys(endpoints) as EndpointName[]) {
    const def: EndpointDef = endpoints[name];
    const handler = handlers[name] as (ctx: Ctx<EndpointName>) => Promise<unknown>;
    app.route({
      method: def.method,
      url: def.path,
      handler: async (req, reply) => {
        const auth = await authenticate(req, def.auth);
        let body: unknown;
        if (def.body) {
          const r = def.body.safeParse(req.body ?? {});
          if (!r.success) throw new HttpError(400, 'VALIDATION', zodMessage(r.error));
          body = r.data;
        }
        let query: unknown;
        if (def.query) {
          const r = def.query.safeParse(req.query ?? {});
          if (!r.success) throw new HttpError(400, 'VALIDATION', zodMessage(r.error));
          query = r.data;
        }
        const ctx = { auth, body, query, params: (req.params ?? {}) as Record<string, string>, db: opts.db, req, now: now() } as Ctx<EndpointName>;
        const result = await handler(ctx);
        if (checkResponses) {
          const r = def.response.safeParse(result);
          if (!r.success) {
            const msg = `[contract] response of ${name} (${def.method} ${def.path}) does not match schema: ${zodMessage(r.error)}`;
            req.log.warn(msg);
            if (!opts.logger) console.warn(msg);
          }
        }
        return reply.send(result);
      },
    });
  }
  return app;
}
