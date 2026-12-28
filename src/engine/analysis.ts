import type { Category, NormalizedTransaction, TaxTag } from "../types/transaction";
import { canonicalMerchant, classifyTransaction } from "./classifier";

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
  for (const item of transactions) if (item.kind === "credit") {
    const bucket = key(item.date, item.amount);
    const entries = credits.get(bucket) ?? [];
    entries.push(item); credits.set(bucket, entries);
  }
  const matches: TransferMatch[] = [];
  const excludedTransactionIds = new Set<string>();
  for (const debit of transactions) {
    if (debit.kind !== "debit" || excludedTransactionIds.has(debit.id) || /\bATM\b|\bNFS\b|CASH\s*(?:WDL|WITHDRAWAL)/i.test(debit.description)) continue;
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

export interface RecurringMandate { description: string; amount: number; dayOfMonth: number; sourceIds: string[]; }
export interface DueProjection { sourceIds: string[]; dueDate: string; amount: number; description?: string; }
export interface CashBufferAlert { dueDate: string; amount: number; availableBalance: number; shortfall: number; }
export type BreakdownRange = "day" | "week" | "month" | "year" | "custom";
export interface CategoryBreakdownOptions { category: Category; range: BreakdownRange; now: string; start?: string; end?: string; bank?: NormalizedTransaction["bank"] | "ALL"; }
const explicitMandate = /\b(?:NACH|ACH|ECS|MANDATE)\b|\bS[./ -]?I\b|STANDING INSTRUCTION/i;
function mandateFingerprint(item: NormalizedTransaction): string {
  const text = upper(item);
  if (canonicalMerchant(text) === "ketto") return "KETTO";
  if (/L\s*(?:&|AND)\s*T.*FINANCE|L\s*AND\s*T.*FINANCE/.test(text)) return "LT FINANCE";
  if (/ICICI\s*(?:PRU|PRUDENTIAL)|\bHIS\b/.test(text) && /INSUR|PRU|HIS/i.test(text)) return "ICICI PRUDENTIAL HIS";
  return text.replace(/\b(?:NACH|ACH|ECS|MANDATE|DEBIT|DR|EMI|SI|BULK)\b/g, " ").replace(/\b\d{5,}\b/g, " ").replace(/[^A-Z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Sorting recurring candidates gives stable O(R log R) mandate clustering. */
export function detectRecurringMandates(transactions: NormalizedTransaction[]): RecurringMandate[] {
  const candidates = transactions
    .filter(item => item.kind === "debit" && Number.isFinite(item.amount) && item.amount > 0 && !/\bATM\b|\bNFS\b|CASH\s*(?:WDL|WITHDRAWAL)/i.test(item.description))
    .sort((a, b) => a.date.localeCompare(b.date));
  const grouped = new Map<string, NormalizedTransaction[]>();
  for (const item of candidates) {
    const fingerprint = mandateFingerprint(item); if (fingerprint.length < 4) continue;
    // Keep banks distinct; similar payee names on different accounts are not proof of one mandate.
    const groupKey = `${item.bank}|${fingerprint}`; const group = grouped.get(groupKey) ?? []; group.push(item); grouped.set(groupKey, group);
  }
  const detected: RecurringMandate[] = [];
  for (const group of grouped.values()) {
    const explicit = group.some(item => explicitMandate.test(item.description));
    // Duplicate entries in one calendar month count once, even with slightly different dates.
    const months = new Map<string, NormalizedTransaction>();
    for (const item of group) { const month = item.date.slice(0, 7); if (!months.has(month)) months.set(month, item); }
    const unique = [...months.values()];
    if (unique.length < (explicit ? 2 : 3)) continue;
    const consistent = unique.every((item, index) => index === 0 || (() => { const prev = unique[index - 1]; const delta = (Number(item.date.slice(0, 4)) - Number(prev.date.slice(0, 4))) * 12 + Number(item.date.slice(5, 7)) - Number(prev.date.slice(5, 7)); return delta === 1 && Math.abs(day(item.date) - day(prev.date)) <= 3; })());
    if (!consistent) continue;
    // Ordinary repeated spending is not itself an EMI; only identifiable loan or insurance obligations qualify.
    if (!explicit && !unique.some(item => /\bEMI\b|LOAN|INSUR|PREMIUM|ICICI\s*PRU|\bHIS\b|L\s*(?:&|AND)\s*T.*FINANCE/i.test(item.description))) continue;
    const amounts = unique.map(item => item.amount).sort((a, b) => a - b);
    const middle = Math.floor(amounts.length / 2);
    const amount = amounts.length % 2 ? amounts[middle] : (amounts[middle - 1] + amounts[middle]) / 2;
    const fingerprint = mandateFingerprint(unique[0]);
    const description = fingerprint === "LT FINANCE" ? "L&T Finance home loan EMI" : fingerprint === "ICICI PRUDENTIAL HIS" ? "ICICI Prudential / HIS insurance premium" : unique[unique.length - 1].description;
    detected.push({ description, amount, dayOfMonth: day(unique[unique.length - 1].date), sourceIds: unique.map(item => item.id) });
  }
  return detected.sort((a, b) => Number(!/L&T FINANCE|ICICI PRUDENTIAL/i.test(a.description)) - Number(!/L&T FINANCE|ICICI PRUDENTIAL/i.test(b.description)));
}
export function projectMandates(mandates: RecurringMandate[], from: string, days = 90, availableBalance?: number): { dues: DueProjection[]; alerts: CashBufferAlert[] } {
  const end = addDays(from, days); const dues: DueProjection[] = [];
  for (const mandate of mandates.filter(item => Number.isFinite(item.amount) && item.amount > 0)) for (let cursor = new Date(`${from.slice(0, 7)}-01T00:00:00Z`); cursor.toISOString().slice(0, 10) <= end; cursor.setUTCMonth(cursor.getUTCMonth() + 1)) {
    const lastDay = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0)).getUTCDate();
    const dueDate = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(mandate.dayOfMonth, lastDay)).padStart(2, "0")}`;
    if (dueDate > from && dueDate <= end && Number.isFinite(mandate.amount) && mandate.amount > 0) dues.push({ sourceIds: mandate.sourceIds, dueDate, amount: mandate.amount, description: mandate.description });
  }
  const deduped = new Map<string, DueProjection>();
  const labelConfidence = (description = "") => (/(?:ONLINE VENTURE|PRUDENTIAL|FINANCE)/i.test(description) ? 2 : 0) + (explicitMandate.test(description) ? 1 : 0);
  for (const due of dues) {
    const merchant = canonicalMerchant(due.description ?? "");
    const id = merchant ? `${merchant}|${due.dueDate}|${due.amount}` : `${due.sourceIds.join("|")}|${due.dueDate}|${due.amount}`;
    const existing = deduped.get(id);
    if (!existing) deduped.set(id, due);
    else { const better = labelConfidence(due.description) > labelConfidence(existing.description) ? due : existing; deduped.set(id, { ...better, sourceIds: [...new Set([...existing.sourceIds, ...due.sourceIds])] }); }
  }
  const unique = [...deduped.values()].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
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
  return transactions.filter(item => (options.bank === undefined || options.bank === "ALL" || item.bank === options.bank) && item.date >= (from ?? "") && item.date <= (end ?? options.now)).sort((a, b) => b.date.localeCompare(a.date));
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
