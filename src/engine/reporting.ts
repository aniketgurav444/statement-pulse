import { categorize } from "./analysis";
import type { NormalizedTransaction } from "../types/transaction";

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
  return cleaned.replace(/\b\w/g, letter => letter.toUpperCase()).slice(0, 48) || "Unspecified merchant";
}

export const escapeCsvCell = (value: string | number | boolean) => `"${String(value).replace(/"/g, '""')}"`;
export function cleanedCsv(rows: NormalizedTransaction[], selfTransferIds: Set<string>): string {
  const header = ["Bank", "Date", "Normalized Merchant", "Category", "Amount", "Self-Transfer"];
  const body = rows.map(row => [row.bank, row.date, normalizeMerchant(row.description), categorize(row).category, row.amount, selfTransferIds.has(row.id)].map(escapeCsvCell).join(","));
  return [header.map(escapeCsvCell).join(","), ...body].join("\r\n");
}
