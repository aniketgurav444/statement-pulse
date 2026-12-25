import { expect, it } from 'vitest';
import { investmentBreakdown, investmentSummary, isInvestmentRow } from './investments';
import { categorize, deduplicateSelfTransfers, filterBreakdownRange } from './analysis';
import type { NormalizedTransaction } from '../types/transaction';

const row = (id: string, description: string, kind: 'debit' | 'credit', amount: number): NormalizedTransaction => ({ id, description, kind, amount, date: '2025-01-01', bank: 'HDFC', sourceRow: 1 });

it('nets pooled FD bookings and redemption principal while separating interest', () => {
  const result = investmentSummary([
    row('1', 'FD THROUGH MOBILE', 'debit', 10000),
    row('2', 'FD THROUGH MOBILE', 'debit', 5000),
    row('3', 'PRIN AND INT AUTO_REDEEM', 'credit', 6000),
    row('4', 'IB FD PREMAT PRINCIPAL', 'credit', 4000),
    row('5', 'IB FD PREMAT INT PAID', 'credit', 350),
    row('6', 'INTEREST CREDIT', 'credit', 150),
    row('7', 'NPS CONTRIBUTION', 'debit', 1000),
    row('8', 'NPS REFUND', 'credit', 400),
  ]);
  expect(result).toMatchObject({ fdPrincipalDebits: 15000, fdPrincipalCredits: 10000, completed: 10000, interest: 500, active: 5600, priorPeriodCredits: 0 });
});

it('surfaces principal credits in excess of current window bookings', () => {
  const result = investmentSummary([row('1', 'FIRDFTFRREF', 'credit', 12000), row('2', 'FD THROUGH MOBILE', 'debit', 2000)]);
  expect(result).toMatchObject({ active: 0, completed: 12000, priorPeriodCredits: 10000 });
});

it('keeps ATM cash in outflow and cashflow and excludes it from both investment drawers', () => {
  const atm = row('atm', 'ATM WDL ATM CASH FD', 'debit', 500);
  const income = row('income', 'SALARY', 'credit', 2000);
  const rows = [atm, income];
  expect(categorize(atm).category).toBe('ATM Cash Withdrawals');
  expect(deduplicateSelfTransfers(rows).excludedTransactionIds.has(atm.id)).toBe(false);
  const scoped = filterBreakdownRange(rows, { range: 'year', now: '2025-06-01', bank: 'HDFC' });
  const outflow = scoped.filter(t => t.kind === 'debit').reduce((sum, t) => sum + t.amount, 0);
  const cashflow = scoped.reduce((sum, t) => sum + (t.kind === 'credit' ? t.amount : -t.amount), 0);
  expect({ outflow, cashflow }).toEqual({ outflow: 500, cashflow: 1500 });
  expect(isInvestmentRow(atm)).toBe(false);
  const details = investmentBreakdown(scoped);
  expect(details.active).toEqual([]);
  expect(details.completed).toEqual([]);
});

it('shows only outstanding bookings, allocating partial redemptions and refunds', () => {
  const details = investmentBreakdown([
    row('fd', 'FD THROUGH MOBILE', 'debit', 10000),
    row('closed', 'FD MATURITY', 'credit', 6000),
    row('nps', 'NPS CONTRIBUTION', 'debit', 1000),
    row('refund', 'NPS REFUND', 'credit', 1000),
  ]);
  expect(details.active.map(entry => [entry.transaction.id, entry.remaining])).toEqual([['fd', 4000]]);
  expect(details.completed.map(entry => entry.id)).toEqual(['closed']);
  expect(details.summary.active).toBe(4000);
});
