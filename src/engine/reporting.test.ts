import { describe, expect, it } from "vitest";
import { cleanedCsv, escapeCsvCell, normalizeMerchant } from "./reporting";
import type { NormalizedTransaction } from "../types/transaction";

describe("local reporting helpers", () => {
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
