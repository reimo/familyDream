import type { Bucket } from '@familydream/schemas';
import { evaluateFor } from '../game/achievements';
import { decide, listApprovals, payChore, spend, trade, transfer } from '../game/actions';
import { createTxn, adjustWallet, FUND_IDS, fundHistory, loadMember, memberConfig, money, requireFeature } from '../game/core';
import { createLoan, disburseLoan, payLoan } from '../game/loans';
import { buildOverview } from '../game/overview';
import { conflict, forbidden, notFound } from '../lib/errors';
import { toChore, toLoan, toVirtualTxn } from '../lib/mappers';
import { notify, notifyApprovalNeeded } from '../lib/notify';
import type { HandlerGroup } from '../types';
import { gameScope, resolveTargetUser } from './util';

export const gameHandlers = {
  async gameOverview({ db, auth, query, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const user = await resolveTargetUser(tx, auth, query.userId);
      return buildOverview(tx, family, user);
    });
  },

  async gameTxns({ db, auth, query, now }) {
    return gameScope(db, auth, now, async (tx) => {
      const user = await resolveTargetUser(tx, auth, query.userId);
      const rows = await tx.virtualTxn.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 200 });
      return rows.map(toVirtualTxn);
    });
  },

  async transfer({ db, auth, body, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const cfg = memberConfig(await loadMember(tx, auth.id));
      const featureOf: Partial<Record<Bucket, 'save' | 'give' | 'invest'>> = { SAVE: 'save', GIVE: 'give', INVEST: 'invest' };
      for (const b of [body.from, body.to]) {
        const f = featureOf[b];
        if (f) requireFeature(cfg, f);
      }
      const t = await transfer(tx, cfg, family.id, family.gameMonth, body);
      await evaluateFor(tx, auth.id, family.gameMonth, now);
      return toVirtualTxn(t);
    });
  },

  async spend({ db, auth, body, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const cfg = memberConfig(await loadMember(tx, auth.id));
      if (body.bucket === 'GIVE') requireFeature(cfg, 'give');
      const t = await spend(tx, cfg, family.id, family.gameMonth, body);
      await evaluateFor(tx, auth.id, family.gameMonth, now);
      return toVirtualTxn(t);
    });
  },

  async reward({ db, auth, body, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const target = await resolveTargetUser(tx, auth, body.userId);
      await adjustWallet(tx, target.id, 'SPEND', body.amountCents);
      const t = await createTxn(tx, {
        userId: target.id,
        type: 'REWARD',
        bucket: 'SPEND',
        amountCents: body.amountCents,
        memo: body.memo,
        status: 'POSTED',
        gameMonth: family.gameMonth,
        requestedById: auth.id,
        decidedById: auth.id,
      });
      if (target.id !== auth.id) {
        await notify(tx, target.id, {
          kind: 'REWARD',
          title: `You got a reward of ${money(body.amountCents, family.currency)}! 🎁`,
          body: body.memo ? `"${body.memo}" — it's in your Spend bucket.` : "It's in your Spend bucket.",
          link: '/play',
        });
      }
      await evaluateFor(tx, target.id, family.gameMonth, now);
      return toVirtualTxn(t);
    });
  },

  async listChores({ db, auth, query, now }) {
    return gameScope(db, auth, now, async (tx) => {
      // a parent without ?userId sees every chore in the family (to manage them)
      const where =
        auth.role === 'PARENT' && !query.userId
          ? { familyId: auth.familyId }
          : { assigneeId: (await resolveTargetUser(tx, auth, query.userId)).id, ...(auth.role === 'CHILD' ? { paused: false } : {}) };
      const rows = await tx.chore.findMany({ where, orderBy: { createdAt: 'asc' } });
      return rows.map(toChore);
    });
  },

  async createChore({ db, auth, body, now }) {
    return gameScope(db, auth, now, async (tx) => {
      const assignee = await resolveTargetUser(tx, auth, body.assigneeId);
      const row = await tx.chore.create({
        data: {
          familyId: auth.familyId,
          assigneeId: assignee.id,
          title: body.title,
          emoji: body.emoji,
          rewardCents: body.rewardCents,
          recurring: body.recurring,
        },
      });
      return toChore(row);
    });
  },

  async updateChore({ db, auth, params, body, now }) {
    return gameScope(db, auth, now, async (tx) => {
      const chore = await tx.chore.findUnique({ where: { id: params.id ?? '' } });
      if (!chore || chore.familyId !== auth.familyId) throw notFound('Chore not found');
      if (body.assigneeId && body.assigneeId !== chore.assigneeId) {
        // the approval waiting for it belongs to the kid who did it
        if (chore.status === 'DONE') throw conflict('Approve or decline this chore before giving it to someone else', 'CHORE_WAITING');
        await resolveTargetUser(tx, auth, body.assigneeId);
      }
      return toChore(await tx.chore.update({ where: { id: chore.id }, data: body }));
    });
  },

  async deleteChore({ db, auth, params, now }) {
    return gameScope(db, auth, now, async (tx) => {
      const chore = await tx.chore.findUnique({ where: { id: params.id ?? '' } });
      if (!chore || chore.familyId !== auth.familyId) throw notFound('Chore not found');
      if (chore.status === 'DONE') throw conflict('This chore is waiting to be paid. Approve or decline it first.', 'CHORE_WAITING');
      await tx.chore.delete({ where: { id: chore.id } });
      return { ok: true as const };
    });
  },

  async completeChore({ db, auth, params, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const chore = await tx.chore.findUnique({ where: { id: params.id ?? '' } });
      if (!chore || chore.familyId !== auth.familyId) throw notFound('Chore not found');
      if (auth.role === 'CHILD' && chore.assigneeId !== auth.id) throw forbidden("That's not your chore", 'NOT_YOUR_DATA');
      if (chore.paused) throw conflict('This chore is paused', 'CHORE_PAUSED');
      if (chore.status !== 'OPEN') throw conflict('This chore is already done', 'ALREADY_DONE');
      const assignee = await loadMember(tx, chore.assigneeId);
      if (assignee.role === 'CHILD') requireFeature(memberConfig(assignee), 'chores');
      if (auth.role === 'PARENT') {
        // a parent marking it done is the approval
        await payChore(tx, chore, family.gameMonth, auth.id);
        await evaluateFor(tx, chore.assigneeId, family.gameMonth, now);
      } else {
        await tx.chore.update({ where: { id: chore.id }, data: { status: 'DONE', doneAt: new Date() } });
        await notifyApprovalNeeded(tx, family.id, auth.id, `Chore done: ${chore.emoji} ${chore.title} (${money(chore.rewardCents, family.currency)})`);
      }
      return toChore(await tx.chore.findUniqueOrThrow({ where: { id: chore.id } }));
    });
  },

  async listLoans({ db, auth, query, now }) {
    return gameScope(db, auth, now, async (tx) => {
      const user = await resolveTargetUser(tx, auth, query.userId);
      const rows = await tx.loan.findMany({ where: { borrowerId: user.id }, include: { payments: true }, orderBy: { createdAt: 'desc' } });
      return rows.map(toLoan);
    });
  },

  async requestLoan({ db, auth, body, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const cfg = memberConfig(await loadMember(tx, auth.id));
      requireFeature(cfg, 'borrow');
      const loan = await createLoan(tx, cfg, family.gameMonth, body);
      if (!cfg.rules?.loans) {
        await disburseLoan(tx, loan, family.gameMonth, null);
        await evaluateFor(tx, auth.id, family.gameMonth, now);
      } else {
        await notifyApprovalNeeded(
          tx,
          family.id,
          auth.id,
          `Borrow ${money(loan.principalCents, family.currency)} for ${loan.purpose} (${loan.termMonths} months at ${(loan.apr * 100).toFixed(1)}%)`,
        );
      }
      return toLoan(await tx.loan.findUniqueOrThrow({ where: { id: loan.id }, include: { payments: true } }));
    });
  },

  async payLoan({ db, auth, params, body, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const loan = await tx.loan.findUnique({ where: { id: params.id ?? '' }, include: { borrower: true } });
      if (!loan || loan.borrower.familyId !== auth.familyId) throw notFound('Loan not found');
      if (loan.borrowerId !== auth.id) throw forbidden('Only the borrower can pay this loan', 'NOT_YOUR_DATA');
      await payLoan(tx, loan.id, body.amountCents, family.gameMonth, auth.id);
      await evaluateFor(tx, auth.id, family.gameMonth, now);
      return toLoan(await tx.loan.findUniqueOrThrow({ where: { id: loan.id }, include: { payments: true } }));
    });
  },

  async funds({ db, auth, now }) {
    return gameScope(db, auth, now, async (_tx, family) =>
      FUND_IDS.map((fundId) => {
        const history = fundHistory(fundId, family.id, family.gameMonth);
        return { fundId, priceCents: history[history.length - 1] ?? 1000, history };
      }),
    );
  },

  async trade({ db, auth, body, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const cfg = memberConfig(await loadMember(tx, auth.id));
      requireFeature(cfg, 'invest');
      const t = await trade(tx, cfg, family.id, family.gameMonth, body);
      await evaluateFor(tx, auth.id, family.gameMonth, now);
      return toVirtualTxn(t);
    });
  },

  async getBudget({ db, auth, query, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const user = await resolveTargetUser(tx, auth, query.userId);
      const month = family.gameMonth;
      // the latest plan carries forward until the member changes it
      const plan = await tx.budgetPlan.findFirst({ where: { userId: user.id, gameMonth: { lte: month } }, orderBy: { gameMonth: 'desc' } });
      // actuals: SPEND by category, store rewards as "Store", GIVE spends as "Give", transfers into SAVE as "Save"
      const moves = await tx.virtualTxn.findMany({
        where: {
          userId: user.id,
          status: 'POSTED',
          gameMonth: month,
          OR: [{ type: { in: ['SPEND', 'GIVE', 'STORE'] } }, { type: 'TRANSFER', toBucket: 'SAVE' }],
        },
        select: { amountCents: true, category: true, type: true },
      });
      const actual = new Map<string, number>();
      for (const t of moves) {
        const cat = t.type === 'GIVE' ? 'Give' : t.type === 'TRANSFER' ? 'Save' : (t.category ?? 'Other');
        actual.set(cat, (actual.get(cat) ?? 0) + Math.abs(t.amountCents));
      }
      return {
        plan: { gameMonth: month, items: plan ? (JSON.parse(plan.items) as { category: string; plannedCents: number }[]) : [] },
        actual: [...actual].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
      };
    });
  },

  async putBudget({ db, auth, body, now }) {
    return gameScope(db, auth, now, async (tx, family) => {
      const cfg = memberConfig(await loadMember(tx, auth.id));
      requireFeature(cfg, 'budget');
      const items = JSON.stringify(body.items);
      await tx.budgetPlan.upsert({
        where: { userId_gameMonth: { userId: auth.id, gameMonth: family.gameMonth } },
        update: { items },
        create: { userId: auth.id, gameMonth: family.gameMonth, items },
      });
      await evaluateFor(tx, auth.id, family.gameMonth, now);
      return { gameMonth: family.gameMonth, items: body.items };
    });
  },

  async approvals({ db, auth, now }) {
    return gameScope(db, auth, now, async (tx, family) => listApprovals(tx, family.id, family.currency));
  },

  async decide({ db, auth, params, body, now }) {
    const kind = params.kind?.toUpperCase();
    if (kind !== 'TXN' && kind !== 'LOAN' && kind !== 'CHORE') throw notFound('Unknown approval kind');
    return gameScope(db, auth, now, async (tx, family) => {
      const userId = await decide(tx, family, auth.id, kind, params.id ?? '', body.decision);
      await tx.auditLog.create({
        data: { familyId: family.id, actorId: auth.id, action: `approval.${body.decision.toLowerCase()}`, payload: JSON.stringify({ kind, id: params.id }) },
      });
      await evaluateFor(tx, userId, family.gameMonth, now);
      return { ok: true as const };
    });
  },
} satisfies HandlerGroup<
  | 'gameOverview'
  | 'gameTxns'
  | 'transfer'
  | 'spend'
  | 'reward'
  | 'listChores'
  | 'createChore'
  | 'completeChore'
  | 'updateChore'
  | 'deleteChore'
  | 'listLoans'
  | 'requestLoan'
  | 'payLoan'
  | 'funds'
  | 'trade'
  | 'getBudget'
  | 'putBudget'
  | 'approvals'
  | 'decide'
>;
