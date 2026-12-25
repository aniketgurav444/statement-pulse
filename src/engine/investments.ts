import { categorize } from './analysis';
import type { NormalizedTransaction } from '../types/transaction';

export interface InvestmentPair { debit: NormalizedTransaction; credit: NormalizedTransaction; principal: number; interest: number; }
const deposit = (t: NormalizedTransaction) => /\b(?:FD|RD)\b|FIXED DEPOSIT|RECURRING DEPOSIT|FIRDFTFRREF/i.test(t.description);
const maturity = (t: NormalizedTransaction) => t.kind === 'credit' && deposit(t) && /MATUR|CLOS|REDEEM|FIRDFTFRREF/i.test(t.description);
/** Conservative matching: same bank, chronological, amount covers principal; ambiguous candidates remain unmatched. */
export function investmentSummary(rows: NormalizedTransaction[]) {
  const debits = rows.filter(t => t.kind === 'debit' && categorize(t).category === 'Investments');
  const available = debits.filter(deposit);
  const used = new Set<string>(); const pairs: InvestmentPair[] = [];
  for (const credit of rows.filter(maturity).sort((a,b) => a.date.localeCompare(b.date))) {
    const candidates = available.filter(d => !used.has(d.id) && d.bank === credit.bank && d.date <= credit.date && credit.amount >= d.amount && credit.amount <= d.amount * 1.5);
    const reference = credit.reference && candidates.filter(d => d.reference === credit.reference);
    const match = reference && reference.length === 1 ? reference[0] : candidates.length === 1 ? candidates[0] : undefined;
    if (match) { used.add(match.id); pairs.push({ debit: match, credit, principal: match.amount, interest: Math.max(0, credit.amount - match.amount) }); }
  }
  const gross = debits.reduce((sum,t) => sum+t.amount,0);
  const completed = pairs.reduce((sum,p) => sum+p.principal,0);
  return { gross, active: Math.max(0, gross-completed), completed, interest: pairs.reduce((sum,p) => sum+p.interest,0), pairs, debits };
}
