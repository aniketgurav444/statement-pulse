import { describe, expect, it } from "vitest";
import { cleanedCsv, escapeCsvCell, formatSpendPercentage, normalizeMerchant, spendCategories } from "./reporting";
import { investmentSummary } from "./investments";
import type { NormalizedTransaction } from "../types/transaction";

describe("local reporting helpers", () => {
  it("never rounds a positive category to zero percent", () => {
    expect(formatSpendPercentage(3, 1000)).toBe("0.3%");
    expect(formatSpendPercentage(1, 10000)).toBe("<0.1%");
    expect(formatSpendPercentage(0, 100)).toBe("0%");
  });
  it("uses active investment principal as the slice and totals the displayed basis", () => {
    const base = { bank: "HDFC", sourceRow: 1, date: "2026-12-01" } as const;
    const rows: NormalizedTransaction[] = [
      { ...base, id: "fd", description: "FD THROUGH MOBILE", kind: "debit", amount: 105502 },
      { ...base, id: "maturity", description: "IB FD PREMAT PRINCIPAL", kind: "credit", amount: 200000 },
      { ...base, id: "bill", description: "WIFI BILL", kind: "debit", amount: 300 },
    ];
    const categories = spendCategories(rows);
    expect(investmentSummary(rows).active).toBe(0);
    expect(categories.find(row => row.name === "Investments")).toBeUndefined();
    expect(categories.reduce((sum, row) => sum + row.value, 0)).toBe(300);
    const partial = spendCategories(rows.filter(row => row.id !== "maturity"));
    expect(partial.find(row => row.name === "Investments")?.value).toBe(investmentSummary(rows.filter(row => row.id !== "maturity")).active);
    expect(partial.reduce((sum, row) => sum + row.value, 0)).toBe(105802);
  });
  it("normalizes UPI/narration merchant names for aggregation", () => {
    expect(normalizeMerchant("UPI/DR/1002/SWIGGY/Food & Dining")).toBe("Swiggy");
    expect(normalizeMerchant("UPI/DR/9988/AMAZON PAY")).toBe("Amazon");
  });
  it("escapes commas, quotes, and line breaks in cleaned CSV exports", () => {
    const row: NormalizedTransaction = { id: "row", bank: "SBI", date: "2026-12-01", kind: "debit", amount: 100, description: "Cafe \"A\", Mumbai\nUPI", sourceRow: 1 };
    const csv = cleanedCsv([row], new Set(["row"]));
    expect(escapeCsvCell('Cafe "A", Mumbai\nUPI')).toBe('"Cafe ""A"", Mumbai\nUPI"');
    expect(csv).toContain('"CAFE ""A"" MUMBAI"');
    expect(csv).toContain('"true"');
  });
});
