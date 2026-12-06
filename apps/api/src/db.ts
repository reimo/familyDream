import { PrismaLibSql } from '@prisma/adapter-libsql';
import { PrismaClient } from './generated/prisma/client';

export type Db = PrismaClient;
/** a transaction client or the root client */
export type Tx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'>;

export function createDb(url: string): Db {
  const adapter = new PrismaLibSql({ url });
  return new PrismaClient({ adapter });
}
