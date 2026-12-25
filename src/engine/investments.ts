import type { NormalizedTransaction } from '../types/transaction';

const fdBooking = /\b(?:FD|RD)\b|FIXED\s+DEPOSIT|RECURRING\s+DEPOSIT|DEPOSIT\s+BOOKING/i;
const fdRedemption = /PRIN\s+AND\s+INT\s+AUTO[_\s-]*REDEEM|IB\s+FD\s+PREMAT\s+PRINCIPAL|FIRDFTFRREF|(?:\b(?:FD|RD)\b|FIXED\s+DEPOSIT|RECURRING\s+DEPOSIT).*(?:MATUR|CLOS|REDEEM|PREMAT)|(?:MATUR|CLOS|REDEEM).*(?:\bFD\b|\bRD\b|DEPOSIT)/i;
const interestCredit = /INTEREST\s+(?:CREDIT|PAID)|\bINT\s+PAID\b/i;
const retirement = /\bNPS\b|\bPF\b|PROVIDENT\s+FUND/i;
const reversal = /REFUND|REVERSAL|REVERSED|WITHDRAWAL/i;
export function isInvestmentRow(t: NormalizedTransaction): boolean {
  return (t.kind === 'debit' && (fdBooking.test(t.description) || retirement.test(t.description))) ||
    (t.kind === 'credit' && (fdRedemption.test(t.description) || interestCredit.test(t.description) || (retirement.test(t.description) && reversal.test(t.description))));
}

/** Totals for the supplied account and date window. Combined principal/interest
 * credits remain principal unless separately identified; no interest is invented. */
export function investmentSummary(rows: NormalizedTransaction[]) {
  let fdPrincipalDebits = 0, fdPrincipalCredits = 0, interest = 0;
  let retirementDebits = 0, retirementCredits = 0;
  for (const t of rows) {
    if (!Number.isFinite(t.amount) || t.amount <= 0) continue;
    const text = t.description;
    if (t.kind === 'credit' && interestCredit.test(text) && !/PRIN\s+AND\s+INT/i.test(text)) interest += t.amount;
    else if (t.kind === 'debit' && fdBooking.test(text)) fdPrincipalDebits += t.amount;
    else if (t.kind === 'credit' && fdRedemption.test(text)) fdPrincipalCredits += t.amount;
    else if (retirement.test(text)) {
      if (t.kind === 'debit') retirementDebits += t.amount;
      else if (reversal.test(text)) retirementCredits += t.amount;
    }
  }
  const priorPeriodCredits = Math.max(0, fdPrincipalCredits - fdPrincipalDebits);
  const active = Math.max(0, fdPrincipalDebits - fdPrincipalCredits) + Math.max(0, retirementDebits - retirementCredits);
  return { fdPrincipalDebits, fdPrincipalCredits, retirementDebits, retirementCredits, priorPeriodCredits, active, completed: fdPrincipalCredits, interest };
}
