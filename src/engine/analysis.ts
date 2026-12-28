import type { Category, NormalizedTransaction, TaxTag } from "../types/transaction";
import { classifyTransaction } from "./classifier";
import { MerchantCandidateIndex, merchantCore, similarMerchantCores } from "./merchantSimilarity";
import { isInvestmentRow } from "./investments";
import { accountGroupKey, matchesAccount } from "./accountBalances";

const upper = (transaction: NormalizedTransaction) => transaction.description.toUpperCase();
const day = (iso: string) => Number(iso.slice(-2));
const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`);
const key = (iso: string, amount: number) => `${iso}|${amount.toFixed(2)}`;
const addDays = (iso: string, amount: number) => { const value = asDate(iso); value.setUTCDate(value.getUTCDate() + amount); return value.toISOString().slice(0, 10); };

export interface TransferMatch { debitId: string; creditId: string; amount: number; dateDeltaDays: number; }
export interface DeduplicationResult { matches: TransferMatch[]; excludedTransactionIds: Set<string>; }

/** Matches equal-and-opposite UPI/self-transfer hops in a ±1-day date bucket. */
export function deduplicateSelfTransfers(transactions: NormalizedTransaction[]): DeduplicationResult {
  const credits = new Map<string, NormalizedTransaction[]>();
  for (const item of transactions) if (item.kind === "credit" && !isInvestmentRow(item)) {
    const bucket = key(item.date, item.amount);
    const entries = credits.get(bucket) ?? [];
    entries.push(item); credits.set(bucket, entries);
  }
  const matches: TransferMatch[] = [];
  const excludedTransactionIds = new Set<string>();
  for (const debit of transactions) {
    if (debit.kind !== "debit" || excludedTransactionIds.has(debit.id) || isInvestmentRow(debit) || /\bATM\b|\bNFS\b|CASH\s*(?:WDL|WITHDRAWAL)/i.test(debit.description)) continue;
    const text = upper(debit);
    if (!/(UPI|TRANSFER|SELF|IMPS|NEFT)/.test(text)) continue;
    for (const delta of [0, -1, 1]) {
      const candidates = credits.get(key(addDays(debit.date, delta), debit.amount)) ?? [];
      const credit = candidates.find(candidate => !excludedTransactionIds.has(candidate.id) && candidate.bank !== debit.bank && /(UPI|TRANSFER|SELF|IMPS|NEFT)/.test(upper(candidate)));
      if (credit) { matches.push({ debitId: debit.id, creditId: credit.id, amount: debit.amount, dateDeltaDays: delta }); excludedTransactionIds.add(debit.id); excludedTransactionIds.add(credit.id); break; }
    }
  }
  return { matches, excludedTransactionIds };
}

export interface CategorizedTransaction { transaction: NormalizedTransaction; category: Category; isRefundOrReversal: boolean; reason: string; confidence: "high" | "low"; }
export function extractBillingMonth(description: string): string | undefined {
  const match = description.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i);
  if (!match) return undefined;
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return months.find(month => month.toLowerCase().startsWith(match[1].slice(0, 3).toLowerCase()));
}
export function categorize(transaction: NormalizedTransaction): CategorizedTransaction {
  const { category, reason, confidence } = classifyTransaction(transaction);
  return { transaction, category, reason, confidence, isRefundOrReversal: /(REFUND|REVERSAL|REVERSED|CHARGEBACK)/.test(upper(transaction)) };
}

export function detectEarlyMonthIncome(transactions: NormalizedTransaction[]): NormalizedTransaction[] {
  return transactions.filter(item => item.kind === "credit" && day(item.date) <= 5 && !/(LOAN|EMI|UPI|TRANSFER|IMPS|NEFT|REFUND|REVERSAL)/.test(upper(item)) && /(SALARY|PAYROLL|WAGE|CREDIT)/.test(upper(item)));
}

export interface RecurringMandate { description: string; amount: number; dayOfMonth: number; sourceIds: string[]; aliases?: string[]; accountScope?: string; }
export interface DueProjection { sourceIds: string[]; dueDate: string; amount: number; description?: string; aliases?: string[]; accountScope?: string; }
export interface CashBufferAlert { dueDate: string; amount: number; availableBalance: number; shortfall: number; }
export type BreakdownRange = "day" | "week" | "month" | "year" | "custom";
export interface CategoryBreakdownOptions { category: Category; range: BreakdownRange; now: string; start?: string; end?: string; bank?: string; }
const explicitMandate = /\b(?:NACH|ACH|ECS|MANDATE|AUTOPAY)\b|\bS[./ -]?I\b|STANDING INSTRUCTION/i;
export interface AliasOverrides { split: ReadonlySet<string>; pinned: ReadonlyMap<string, string>; }
const defaultAliases: AliasOverrides = { split: new Set(), pinned: new Map() };
const overrideCore = (description: string, overrides: AliasOverrides, scope: string) => overrides.pinned.get(`${scope}\0${description}`) ?? overrides.pinned.get(description) ?? merchantCore(description);
const allowAliasMerge = (a: string, b: string, overrides: AliasOverrides, scope: string) => a === b || (![a, b].some(alias => overrides.split.has(`${scope}\0${alias}`) || overrides.split.has(alias)));
/** Sorting recurring candidates gives stable O(R log R) mandate clustering. */
export function detectRecurringMandates(transactions: NormalizedTransaction[], mode: "obligations" | "savings" = "obligations", overrides: AliasOverrides = defaultAliases): RecurringMandate[] {
  const candidates = transactions
    .filter(item => item.kind === "debit" && Number.isFinite(item.amount) && item.amount > 0 && !/\bATM\b|\bNFS\b|CASH\s*(?:WDL|WITHDRAWAL)/i.test(item.description) && (mode === "savings" ? isInvestmentRow(item) : !isInvestmentRow(item)))
    .sort((a, b) => a.date.localeCompare(b.date));
  type Group = { core: string; scope: string; day: number; rows: NormalizedTransaction[] };
  const grouped: Group[] = []; const index = new MerchantCandidateIndex<Group>();
  for (const item of candidates) {
    const scope = accountGroupKey(item);
    const core = overrideCore(item.description, overrides, scope); if (core.length < 4) continue;
    const possible = new Set<Group>();
    for (let offset = -3; offset <= 3; offset++) for (const group of index.find(`${scope}|${day(item.date) + offset}`, core)) possible.add(group);
    const group = [...possible].find(candidate => {
      if (!allowAliasMerge(item.description, candidate.rows[0].description, overrides, scope) || !similarMerchantCores(core, candidate.core)) return false;
      const first = candidate.rows[0];
      const sameMonth = candidate.rows.some(row => row.date.slice(0, 7) === item.date.slice(0, 7));
      // Equal amounts identify duplicate records. Exact payees in different
      // months can still form a recurrence when their payment amounts change.
      return candidate.rows.some(row => row.amount === item.amount) || (!sameMonth && core === candidate.core && Math.max(first.amount, item.amount) / Math.min(first.amount, item.amount) <= 1.25);
    });
    if (group) group.rows.push(item);
    else { const created: Group = { core, scope, day: day(item.date), rows: [item] }; grouped.push(created); index.add(`${scope}|${created.day}`, core, created); }
  }
  const detected: RecurringMandate[] = [];
  for (const entry of grouped) {
    const group = entry.rows; const explicit = mode === "savings" || group.some(item => explicitMandate.test(item.description));
    // Duplicate entries in one calendar month count once, even with slightly different dates.
    const months = new Map<string, NormalizedTransaction>();
    for (const item of group) { const month = item.date.slice(0, 7); if (!months.has(month)) months.set(month, item); }
    const unique = [...months.values()];
    if (unique.length < (explicit ? 2 : 3)) continue;
    const consistent = unique.every((item, index) => index === 0 || (() => { const prev = unique[index - 1]; const delta = (Number(item.date.slice(0, 4)) - Number(prev.date.slice(0, 4))) * 12 + Number(item.date.slice(5, 7)) - Number(prev.date.slice(5, 7)); return delta === 1 && Math.abs(day(item.date) - day(prev.date)) <= 3; })());
    if (!consistent) continue;
    // Ordinary repeated spending is not itself an EMI; only identifiable loan or insurance obligations qualify.
    if (!explicit && !unique.some(item => /\bEMI\b|LOAN|INSUR|PREMIUM/i.test(item.description))) continue;
    const amounts = unique.map(item => item.amount).sort((a, b) => a - b);
    const middle = Math.floor(amounts.length / 2);
    const amount = amounts.length % 2 ? amounts[middle] : (amounts[middle - 1] + amounts[middle]) / 2;
    const description = unique[unique.length - 1].description;
    detected.push({ description, amount, dayOfMonth: day(unique[unique.length - 1].date), sourceIds: unique.map(item => item.id), aliases: [...new Set(group.map(item => item.description))], accountScope: entry.scope });
  }
  return detected;
}
export function projectMandates(mandates: RecurringMandate[], from: string, days = 90, availableBalance?: number, overrides: AliasOverrides = defaultAliases): { dues: DueProjection[]; alerts: CashBufferAlert[] } {
  const end = addDays(from, days); const dues: DueProjection[] = [];
  for (const mandate of mandates.filter(item => Number.isFinite(item.amount) && item.amount > 0)) for (let cursor = new Date(`${from.slice(0, 7)}-01T00:00:00Z`); cursor.toISOString().slice(0, 10) <= end; cursor.setUTCMonth(cursor.getUTCMonth() + 1)) {
    const lastDay = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0)).getUTCDate();
    const dueDate = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(mandate.dayOfMonth, lastDay)).padStart(2, "0")}`;
    if (dueDate > from && dueDate <= end && Number.isFinite(mandate.amount) && mandate.amount > 0) dues.push({ sourceIds: mandate.sourceIds, dueDate, amount: mandate.amount, description: mandate.description, aliases: mandate.aliases ?? [mandate.description], accountScope: mandate.accountScope });
  }
  const deduped: DueProjection[] = []; const index = new MerchantCandidateIndex<DueProjection>();
  for (const due of dues) {
    const scope = due.accountScope ?? "unspecified"; const core = overrideCore(due.description ?? "", overrides, scope); const dayNumber = Number(due.dueDate.slice(8)); const month = due.dueDate.slice(0, 7);
    const candidates = new Set<DueProjection>();
    if (core.length >= 4) for (let offset = -2; offset <= 2; offset++) for (const match of index.find(`${due.accountScope ?? "unspecified"}|${month}|${dayNumber + offset}|${due.amount}`, core)) candidates.add(match);
    const existing = [...candidates].find(item => allowAliasMerge(due.description ?? "", item.description ?? "", overrides, scope) && similarMerchantCores(core, overrideCore(item.description ?? "", overrides, scope)));
    if (!existing) { deduped.push(due); if (core.length >= 4) index.add(`${due.accountScope ?? "unspecified"}|${month}|${dayNumber}|${due.amount}`, core, due); }
    else {
      existing.sourceIds = [...new Set([...existing.sourceIds, ...due.sourceIds])];
      existing.aliases = [...new Set([...(existing.aliases ?? []), ...(due.aliases ?? [])])];
      if (merchantCore(due.description ?? "").length > merchantCore(existing.description ?? "").length) existing.description = due.description;
    }
  }
  const unique = deduped.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const alerts = availableBalance === undefined ? [] : unique.filter(due => due.amount > availableBalance).map(due => ({ ...due, availableBalance, shortfall: due.amount - availableBalance }));
  return { dues: unique, alerts };
}

/** Local date filtering used by the category drill-down; end bounds are inclusive. */
export function filterBreakdownRange(transactions: NormalizedTransaction[], options: Omit<CategoryBreakdownOptions, "category">): NormalizedTransaction[] {
  const now = asDate(options.now); const start = new Date(now); const end = options.range === "custom" ? options.end : options.now;
  if (options.range === "week") start.setUTCDate(start.getUTCDate() - 6);
  if (options.range === "month") start.setUTCMonth(start.getUTCMonth() - 1);
  if (options.range === "year") start.setUTCFullYear(start.getUTCFullYear() - 1);
  const from = options.range === "custom" ? options.start : start.toISOString().slice(0, 10);
  return transactions.filter(item => matchesAccount(item, options.bank ?? "ALL") && item.date >= (from ?? "") && item.date <= (end ?? options.now)).sort((a, b) => b.date.localeCompare(a.date));
}
export function filterCategoryBreakdown(transactions: NormalizedTransaction[], options: CategoryBreakdownOptions): NormalizedTransaction[] {
  return filterBreakdownRange(transactions, options).filter(item => item.kind === "debit" && categorize(item).category === options.category);
}

export function taxTags(transaction: NormalizedTransaction): TaxTag[] {
  const text = upper(transaction); const tags: TaxTag[] = [];
  if (/\bNPS\b/.test(text)) tags.push({ label: "NPS", status: "Verify with CA / Needs Proof" });
  if (/(ELSS|INSURANCE|LIC|PREMIUM)/.test(text)) tags.push({ label: "Insurance / ELSS", status: "Verify with CA / Needs Proof" });
  if (/(MEDICAL|HOSPITAL|HEALTH|CLAIM)/.test(text)) tags.push({ label: "Medical / Claim", status: "Verify with CA / Needs Proof" });
  if (/(EDUCATION|TUITION|STUDENT LOAN|EDU LOAN)/.test(text)) tags.push({ label: "Education / Loan", status: "Verify with CA / Needs Proof" });
  return tags;
}
