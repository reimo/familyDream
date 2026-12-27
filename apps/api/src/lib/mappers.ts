import type * as S from '@familydream/schemas';
import { nextMonthAt } from '../game/calendar';
import { ageBand } from '@familydream/game';
import type * as P from '../generated/prisma/client';

/** DB row → contract shapes. Enum-like strings are narrowed here (DB stores them as text for portability). */

export function safeAgeBand(role: S.Role, birthYear: number | null): S.AgeBand {
  try {
    return ageBand(role, birthYear, new Date().getFullYear());
  } catch {
    // fallback while @familydream/game is being implemented
    if (role === 'PARENT') return 'adult';
    if (birthYear == null) return '10-13';
    const age = new Date().getFullYear() - birthYear;
    return age < 10 ? '6-9' : age < 14 ? '10-13' : '14+';
  }
}

export function toUser(u: P.User): S.User {
  const role = u.role as S.Role;
  return {
    id: u.id,
    familyId: u.familyId,
    role,
    displayName: u.displayName,
    avatar: u.avatar,
    birthYear: u.birthYear,
    ageBand: safeAgeBand(role, u.birthYear),
    email: u.email,
  };
}

export function toFamily(f: P.Family): S.Family {
  return {
    id: f.id,
    name: f.name,
    currency: f.currency,
    joinCode: f.joinCode,
    gameClockMode: f.gameClockMode as S.GameClockMode,
    gameMonth: f.gameMonth,
    lastCheckInAt: f.lastCheckInAt?.toISOString() ?? null,
    allowanceDay: f.allowanceDay,
    nextMonthAt: nextMonthAt(f)?.toISOString() ?? null,
  };
}

export function toSettings(s: P.ChildSettings): S.ChildSettings {
  return {
    userId: s.userId,
    visibleFeatures: JSON.parse(s.visibleFeatures) as S.Feature[],
    approvalRules: JSON.parse(s.approvalRules) as S.ApprovalRules,
    allowanceCents: s.allowanceCents,
    allowanceSavePercent: s.allowanceSavePercent,
    savingsApr: s.savingsApr,
    savingsCapCents: s.savingsCapCents,
    loanLimitCents: s.loanLimitCents,
    loanApr: s.loanApr,
    autopay: s.autopay,
    matchPercent: s.matchPercent,
    matchCapCents: s.matchCapCents,
    cashOut: s.cashOut,
  };
}

export function toMember(u: P.User & { settings: P.ChildSettings | null }): S.Member {
  return { ...toUser(u), settings: u.settings ? toSettings(u.settings) : null };
}

export function toAccount(a: P.FinancialAccount): S.FinancialAccount {
  return {
    id: a.id,
    type: a.type as S.AccountType,
    name: a.name,
    institution: a.institution,
    balanceCents: a.balanceCents,
    apr: a.apr,
    minPaymentCents: a.minPaymentCents,
    creditLimitCents: a.creditLimitCents,
    source: a.source as 'MANUAL' | 'LINKED',
    updatedAt: a.updatedAt.toISOString(),
  };
}

export function toTransaction(t: P.Transaction, transferAccountId: string | null = null): S.Transaction {
  return {
    id: t.id,
    accountId: t.accountId,
    date: t.date,
    amountCents: t.amountCents,
    category: t.category as S.TxnCategory,
    description: t.description,
    source: t.source as 'MANUAL' | 'LINKED',
    transferId: t.transferId,
    transferAccountId,
  };
}

export function toGoal(g: P.SavingsGoal, linked: { balanceCents: number; goalsCents: number } | null = null): S.SavingsGoal {
  return {
    id: g.id,
    name: g.name,
    emoji: g.emoji,
    targetCents: g.targetCents,
    savedCents: g.savedCents,
    targetDate: g.targetDate,
    linkedAccountId: g.linkedAccountId,
    linkedBalanceCents: linked?.balanceCents ?? null,
    linkedGoalsCents: linked?.goalsCents ?? null,
  };
}

export function toVirtualTxn(t: P.VirtualTxn): S.VirtualTxn {
  return {
    id: t.id,
    userId: t.userId,
    type: t.type as S.VirtualTxnType,
    bucket: t.bucket as S.Bucket,
    toBucket: (t.toBucket as S.Bucket | null) ?? null,
    amountCents: t.amountCents,
    category: t.category,
    memo: t.memo,
    status: t.status as S.TxnStatus,
    gameMonth: t.gameMonth,
    createdAt: t.createdAt.toISOString(),
  };
}

export function toChore(c: P.Chore): S.Chore {
  return {
    id: c.id,
    assigneeId: c.assigneeId,
    title: c.title,
    emoji: c.emoji,
    rewardCents: c.rewardCents,
    recurring: c.recurring,
    status: c.status as S.Chore['status'],
    paused: c.paused,
  };
}

export function toLoan(l: P.Loan & { payments: P.LoanPayment[] }): S.Loan {
  return {
    id: l.id,
    borrowerId: l.borrowerId,
    purpose: l.purpose,
    principalCents: l.principalCents,
    apr: l.apr,
    termMonths: l.termMonths,
    monthlyPaymentCents: l.monthlyPaymentCents,
    balanceCents: l.balanceCents,
    status: l.status as S.Loan['status'],
    createdMonth: l.createdMonth,
    payments: [...l.payments]
      .sort((a, b) => a.dueMonth - b.dueMonth)
      .map((p) => ({
        dueMonth: p.dueMonth,
        amountDueCents: p.amountDueCents,
        paidCents: p.paidCents,
        status: p.status as S.Loan['payments'][number]['status'],
      })),
  };
}
