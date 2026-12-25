import { expect, it } from 'vitest';
import { investmentSummary } from './investments';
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
