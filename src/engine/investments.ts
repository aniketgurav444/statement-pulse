import type { NormalizedTransaction } from '../types/transaction';

const fdBooking = /\b(?:FD|RD)\b|FIXED\s+DEPOSIT|RECURRING\s+DEPOSIT|DEPOSIT\s+BOOKING/i;
const fdRedemption = /PRIN\s+AND\s+INT\s+AUTO[_\s-]*REDEEM|IB\s+FD\s+PREMAT\s+PRINCIPAL|FIRDFTFRREF|(?:\b(?:FD|RD)\b|FIXED\s+DEPOSIT|RECURRING\s+DEPOSIT).*(?:MATUR|CLOS|REDEEM|PREMAT)|(?:MATUR|CLOS|REDEEM).*(?:\bFD\b|\bRD\b|DEPOSIT)/i;
const interestCredit = /INTEREST\s+(?:CREDIT|PAID)|\bINT\s+PAID\b/i;
const retirement = /\bNPS\b|\bPF\b|PROVIDENT\s+FUND/i;
const reversal = /REFUND|REVERSAL|REVERSED|WITHDRAWAL/i;
const cashWithdrawal = /\bATM\b|\bNFS\b|CASH\s*(?:WDL|WITHDRAWAL)/i;
export function isInvestmentRow(t: NormalizedTransaction): boolean {
  if (cashWithdrawal.test(t.description)) return false;
  return (t.kind === 'debit' && (fdBooking.test(t.description) || retirement.test(t.description))) ||
    (t.kind === 'credit' && (fdRedemption.test(t.description) || interestCredit.test(t.description) || (retirement.test(t.description) && reversal.test(t.description))));
}

/** Totals for the supplied account and date window. Combined principal/interest
 * credits remain principal unless separately identified; no interest is invented. */
export function investmentSummary(rows: NormalizedTransaction[]) {
  const pools = new Map<NormalizedTransaction['bank'], { fdPrincipalDebits: number; fdPrincipalCredits: number; interest: number; retirementDebits: number; retirementCredits: number }>();
  for (const t of rows) {
    if (!Number.isFinite(t.amount) || t.amount <= 0 || cashWithdrawal.test(t.description)) continue;
    const pool = pools.get(t.bank) ?? { fdPrincipalDebits: 0, fdPrincipalCredits: 0, interest: 0, retirementDebits: 0, retirementCredits: 0 };
    pools.set(t.bank, pool);
    const text = t.description;
    if (t.kind === 'credit' && interestCredit.test(text) && !/PRIN\s+AND\s+INT/i.test(text)) pool.interest += t.amount;
    else if (t.kind === 'debit' && fdBooking.test(text)) pool.fdPrincipalDebits += t.amount;
    else if (t.kind === 'credit' && fdRedemption.test(text)) pool.fdPrincipalCredits += t.amount;
    else if (retirement.test(text)) {
      if (t.kind === 'debit') pool.retirementDebits += t.amount;
      else if (reversal.test(text)) pool.retirementCredits += t.amount;
    }
  }
  const total = { fdPrincipalDebits: 0, fdPrincipalCredits: 0, retirementDebits: 0, retirementCredits: 0, priorPeriodCredits: 0, active: 0, completed: 0, interest: 0 };
  for (const pool of pools.values()) {
    total.fdPrincipalDebits += pool.fdPrincipalDebits; total.fdPrincipalCredits += pool.fdPrincipalCredits;
    total.retirementDebits += pool.retirementDebits; total.retirementCredits += pool.retirementCredits;
    total.priorPeriodCredits += Math.max(0, pool.fdPrincipalCredits - pool.fdPrincipalDebits);
    total.active += Math.max(0, pool.fdPrincipalDebits - pool.fdPrincipalCredits) + Math.max(0, pool.retirementDebits - pool.retirementCredits);
    total.completed += pool.fdPrincipalCredits; total.interest += pool.interest;
  }
  return total;
}

/** Allocate pooled credits against oldest bookings. Partial rows retain their
 * original transaction alongside the remaining amount; this is an estimate,
 * not a claim that a particular booking was redeemed. */
export function investmentBreakdown(rows: NormalizedTransaction[]) {
  const summary = investmentSummary(rows);
  const pools = new Map<NormalizedTransaction['bank'], { fd: number; retirement: number }>();
  for (const transaction of rows) {
    if (!isInvestmentRow(transaction) || transaction.kind !== 'credit' || !Number.isFinite(transaction.amount) || transaction.amount <= 0) continue;
    const pool = pools.get(transaction.bank) ?? { fd: 0, retirement: 0 };
    if (fdRedemption.test(transaction.description) && (!interestCredit.test(transaction.description) || /PRIN\s+AND\s+INT/i.test(transaction.description))) pool.fd += transaction.amount;
    else if (!interestCredit.test(transaction.description) && retirement.test(transaction.description) && reversal.test(transaction.description)) pool.retirement += transaction.amount;
    pools.set(transaction.bank, pool);
  }
  const active: { transaction: NormalizedTransaction; remaining: number }[] = [];
  const bookings = rows.filter(t => isInvestmentRow(t) && t.kind === 'debit' && Number.isFinite(t.amount) && t.amount > 0)
    .slice().sort((a, b) => a.date.localeCompare(b.date) || a.sourceRow - b.sourceRow);
  for (const transaction of bookings) {
    const isFd = fdBooking.test(transaction.description);
    const pool = pools.get(transaction.bank) ?? { fd: 0, retirement: 0 };
    const credits = isFd ? pool.fd : pool.retirement;
    const applied = Math.min(credits, transaction.amount);
    if (isFd) pool.fd -= applied; else pool.retirement -= applied;
    pools.set(transaction.bank, pool);
    const remaining = transaction.amount - applied;
    if (remaining > 0) active.push({ transaction, remaining });
  }
  const completed = rows.filter(t => t.kind === 'credit' && isInvestmentRow(t) && (fdRedemption.test(t.description) || interestCredit.test(t.description)));
  return { summary, active, completed };
}
