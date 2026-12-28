import { categorize } from "./analysis";
import { investmentSummary } from "./investments";
import type { Category, NormalizedTransaction } from "../types/transaction";

/** Category weights for the chart: investment bookings are replaced by the
 * same net amount used by the Active Investments KPI. */
export function spendCategories(rows: NormalizedTransaction[]): { name: Category; value: number }[] {
  const totals = new Map<Category, number>();
  for (const row of rows) {
    if (row.kind !== "debit" || !Number.isFinite(row.amount) || row.amount <= 0) continue;
    const category = categorize(row).category;
    if (category !== "Investments") totals.set(category, (totals.get(category) ?? 0) + row.amount);
  }
  const active = investmentSummary(rows).active;
  if (active > 0) totals.set("Investments", active);
  return Array.from(totals, ([name, value]) => ({ name, value }));
}

export function formatSpendPercentage(amount: number, total: number): string {
  if (!(amount > 0)) return "0%";
  if (!(total > 0)) return "—";
  const percentage = amount / total * 100;
  if (percentage < 0.05) return "<0.1%";
  if (percentage < 1) return `${percentage.toFixed(1)}%`;
  return `${Math.round(percentage)}%`;
}

export function formatNettingBanner(summary: ReturnType<typeof investmentSummary>, formatAmount: (value: number) => string): string {
  const totals = [
    `FD/RD bookings: ${formatAmount(summary.fdPrincipalDebits)}`,
    `principal credits: ${formatAmount(summary.fdPrincipalCredits)}`,
    `NPS/PF contributions: ${formatAmount(summary.retirementDebits)}`,
    `refunds: ${formatAmount(summary.retirementCredits)}`,
  ].join("; ");
  const prior = summary.priorPeriodCredits > 0 ? ` Principal credits exceed bookings in this window by ${formatAmount(summary.priorPeriodCredits)}; these may relate to earlier deposits.` : "";
  return `${totals}. Active amounts are netted per bank within the selected window; multiple accounts at the same bank may still be pooled.${prior} Combined principal-and-interest credits are included in principal unless interest is separately identified.`;
}

const knownMerchants: Array<[RegExp, string]> = [
  [/SWIGGY/, "Swiggy"], [/ZOMATO/, "Zomato"], [/AMAZON/, "Amazon"], [/FLIPKART/, "Flipkart"],
  [/IRCTC/, "IRCTC"], [/UBER/, "Uber"], [/OLA\b/, "Ola"], [/ELECTRIC|BESCOM/, "Electricity"],
  [/NPS/, "NPS"], [/LIFE INS|\bLIC\b/, "Life Insurance"]
];

/** Removes payment rails, reference numbers, and repeated whitespace for grouping. */
export function normalizeMerchant(description: string): string {
  const source = description.toUpperCase();
  for (const [pattern, name] of knownMerchants) if (pattern.test(source)) return name;
  const cleaned = source
    .replace(/\b(UPI|IMPS|NEFT|RTGS|NACH|ACH|CMP|DEBIT|CREDIT|WDL|DEP|TFR|MANDATE)\b/g, " ")
    .replace(/\b[A-Z]*\d{3,}[A-Z\d/-]*\b/g, " ")
    .replace(/[\/|,;:_-]+/g, " ").replace(/\s+/g, " ").trim();
  return cleaned.replace(/^(?:\s*\d+\s*\.\s*)+/, "").replace(/\b\w/g, letter => letter.toUpperCase()).slice(0, 48).replace(/\s+/g, " ").trim() || "Unspecified merchant";
}

/** Round displayed inflow and outflow to paise first, then subtract those
 * same displayed values so their arithmetic always agrees with cashflow. */
export function displayedCashflow(rows: NormalizedTransaction[]) {
  let inflow = 0, outflow = 0;
  for (const row of rows) { if (row.kind === "credit") inflow += row.amount; else outflow += row.amount; }
  const paise = (value: number) => Math.round(value * 100 + Number.EPSILON * Math.max(1, Math.abs(value * 100)));
  const inflowPaise = paise(inflow), outflowPaise = paise(outflow);
  return { inflow: inflowPaise / 100, outflow: outflowPaise / 100, cashflow: (inflowPaise - outflowPaise) / 100 };
}

export const escapeCsvCell = (value: string | number | boolean) => `"${String(value).replace(/"/g, '""')}"`;
export function cleanedCsv(rows: NormalizedTransaction[], selfTransferIds: Set<string>): string {
  const header = ["Bank", "Date", "Normalized Merchant", "Category", "Amount", "Self-Transfer"];
  const body = rows.map(row => [row.sourceBankName ? `${row.sourceBankName}${row.sourceIfsc ? ` (${row.sourceIfsc})` : ""}` : row.sourceIfsc ? `${row.bank} (${row.sourceIfsc})` : row.bank, row.date, normalizeMerchant(row.description), categorize(row).category, row.amount, selfTransferIds.has(row.id)].map(escapeCsvCell).join(","));
  return [header.map(escapeCsvCell).join(","), ...body].join("\r\n");
}
