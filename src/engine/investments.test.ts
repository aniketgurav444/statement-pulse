import { expect, it } from 'vitest';
import { investmentSummary } from './investments';
import type { NormalizedTransaction } from '../types/transaction';

it('separates a matched FD principal and interest from active investment spending', () => {
  const base = { bank: 'SBI', sourceRow: 1 } as const;
  const rows: NormalizedTransaction[] = [
    { ...base, id: 'a', date: '2025-01-01', description: 'FD THROUGH MOBILE', kind: 'debit', amount: 10000 },
    { ...base, id: 'b', date: '2026-01-01', description: 'FD MATURITY', kind: 'credit', amount: 11000 },
  ];
  const result = investmentSummary(rows);
  expect(result).toMatchObject({ gross: 10000, active: 0, completed: 10000, interest: 1000 });
  expect(result.active + result.completed).toBe(result.gross);
});
