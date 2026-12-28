import { expect, it } from 'vitest';
import { investmentBreakdown, investmentSummary, isInvestmentRow } from './investments';
import { categorize, deduplicateSelfTransfers, filterBreakdownRange } from './analysis';
import type { NormalizedTransaction } from '../types/transaction';
import { selectDashboardTransactions } from '../dashboardDefaults';
import { parseMappedRows } from '../parsers/profiles';
import { spendCategories } from './reporting';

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

it('includes a mapped unknown-bank FD in All Accounts and Other / mapped identically', () => {
  const mapped = parseMappedRows([
    ['Date', 'Narration', 'Debit', 'Credit'],
    ['28/12/2026', 'FD SYNTHETIC HOLDER', 75000, ''],
  ], { sheet: 'Sheet1', headerRow: 0, date: 0, narration: 1, debit: 2, credit: 3, dateOrder: 'DMY' }).transactions;
  const unrelated = { ...row('other', 'FD MATURITY', 'credit', 100000), bank: 'HDFC' as const, date: '2026-12-28' };
  const allRows = [...mapped, unrelated];
  const deduped = deduplicateSelfTransfers(allRows).excludedTransactionIds;
  const forAccount = (account: 'ALL' | 'UNKNOWN') => selectDashboardTransactions(allRows, account, 'all', '2026-12-28').filter(item => !deduped.has(item.id));
  const all = forAccount('ALL'); const other = forAccount('UNKNOWN');
  expect(investmentSummary(all).active).toBe(75000);
  expect(investmentSummary(other).active).toBe(75000);
  expect(investmentSummary(all).fdPrincipalDebits).toBe(investmentSummary(other).fdPrincipalDebits);
  expect(spendCategories(all).find(item => item.name === 'Investments')?.value).toBe(75000);
  expect(spendCategories(other).find(item => item.name === 'Investments')?.value).toBe(75000);
  expect(investmentBreakdown(all).active.map(item => item.remaining)).toEqual([75000]);
});

it('does not treat investment rows as self-transfer candidates based only on matching amount and date', () => {
  const fd = { ...row('fd', 'UPI FD SYNTHETIC', 'debit', 75000), bank: 'UNKNOWN' as const };
  const transfer = { ...row('transfer', 'UPI TRANSFER', 'credit', 75000), bank: 'SBI' as const };
  expect(deduplicateSelfTransfers([fd, transfer]).excludedTransactionIds.size).toBe(0);
});
