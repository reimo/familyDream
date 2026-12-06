import type { AccountType, TxnCategory } from '@familydream/schemas';

/**
 * Bank-linking seam. v1 only ships ManualProvider (data typed in by parents).
 * A Plaid/TrueLayer provider implements the same interface; its access token lives in a
 * secret store and BankConnection.tokenRef points at it. Imported rows are upserted into
 * FinancialAccount / Transaction with source = 'LINKED' and externalId = provider id.
 */
export interface ExternalAccount {
  externalId: string;
  type: AccountType;
  name: string;
  institution: string | null;
  balanceCents: number;
  apr: number | null;
  creditLimitCents: number | null;
}

export interface ExternalTransaction {
  externalId: string;
  accountExternalId: string;
  date: string; // YYYY-MM-DD
  amountCents: number; // positive = money in
  category: TxnCategory;
  description: string;
}

export interface LinkResult {
  /** opaque reference stored in BankConnection.tokenRef (never the raw token) */
  tokenRef: string;
}

export interface BankProvider {
  readonly id: string;
  readonly displayName: string;
  /** whether the provider can pull data automatically */
  readonly linked: boolean;
  /** exchange a provider public token / auth code for a stored connection */
  link(familyId: string, publicToken: string): Promise<LinkResult>;
  fetchAccounts(tokenRef: string): Promise<ExternalAccount[]>;
  /** incremental sync; cursor is provider-specific */
  fetchTransactions(tokenRef: string, cursor: string | null): Promise<{ added: ExternalTransaction[]; removedExternalIds: string[]; nextCursor: string | null }>;
  unlink(tokenRef: string): Promise<void>;
}

/** Manual entry: nothing to sync — accounts and transactions come from the /real CRUD routes. */
export class ManualProvider implements BankProvider {
  readonly id = 'manual';
  readonly displayName = 'Manual entry';
  readonly linked = false;
  async link(): Promise<LinkResult> {
    throw new Error('Manual accounts are not linked');
  }
  async fetchAccounts(): Promise<ExternalAccount[]> {
    return [];
  }
  async fetchTransactions(): Promise<{ added: ExternalTransaction[]; removedExternalIds: string[]; nextCursor: string | null }> {
    return { added: [], removedExternalIds: [], nextCursor: null };
  }
  async unlink(): Promise<void> {}
}

const providers = new Map<string, BankProvider>([['manual', new ManualProvider()]]);
export function getProvider(id: string): BankProvider | undefined {
  return providers.get(id);
}
export function registerProvider(p: BankProvider): void {
  providers.set(p.id, p);
}
