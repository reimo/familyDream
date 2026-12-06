import type { FastifyRequest } from 'fastify';
import type { z } from 'zod';
import type { EndpointName, Endpoints, Res } from '@familydream/schemas';
import type { Db } from './db';
import type { AuthUser } from './lib/auth';

type Def<N extends EndpointName> = Endpoints[N];
export type BodyOut<N extends EndpointName> = Def<N> extends { body: infer B extends z.ZodType } ? z.output<B> : undefined;
export type QueryOut<N extends EndpointName> = Def<N> extends { query: infer Q extends z.ZodType } ? z.output<Q> : undefined;

export interface Ctx<N extends EndpointName> {
  /** null only for public endpoints */
  auth: Def<N>['auth'] extends 'public' ? null : AuthUser;
  body: BodyOut<N>;
  query: QueryOut<N>;
  params: Record<string, string>;
  db: Db;
  req: FastifyRequest;
  now: Date;
}

export type Handler<N extends EndpointName> = (ctx: Ctx<N>) => Promise<Res<N>>;
/** one handler per contract entry — TypeScript enforces full coverage */
export type Handlers = { [N in EndpointName]: Handler<N> };
export type HandlerGroup<K extends EndpointName> = { [N in K]: Handler<N> };
