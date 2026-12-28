import { describe, expect, it } from "vitest";
import { classifyTransaction } from "./classifier";
import { enrichTransaction, fallbackPayee, validatePatternRules } from "./patternRules";
import type { NormalizedTransaction } from "../types/transaction";

const row: NormalizedTransaction = { id: "1", bank: "SBI", date: "2026-01-01", description: "UPI/DR/123456789012/KETTO ONLINE VENTURE/xxxx@payu", kind: "debit", amount: 100, sourceRow: 1 };
describe("session pattern rules and fallback tags", () => {
  it("tags an unrecognized payee without adding reference or masked VPA", () => {
    expect(fallbackPayee(row.description)).toBe("ketto online venture");
    const enriched = enrichTransaction(row, []);
    expect(enriched.tags).toEqual(["payee:ketto online venture"]);
    expect(enriched.description).toBe(row.description);
    expect(row.tags).toBeUndefined();
    expect(fallbackPayee("UPI/DR/123456789012/***ketto@payu")).toBe("ketto");
  });
  it("uses pattern rules before built-ins and preserves explicit row overrides", () => {
    const result = validatePatternRules([{ pattern: "BLINKIT", category: "Bills" }, { pattern: "", category: "bogus" }]);
    expect(result.errors).toHaveLength(1);
    const merchant = { ...row, description: "UPI BLINKIT" };
    expect(classifyTransaction(enrichTransaction(merchant, result.rules))).toMatchObject({ category: "Bills", reason: "Pattern rule: BLINKIT" });
    expect(classifyTransaction(enrichTransaction({ ...merchant, category: "Food & Dining" }, result.rules)).category).toBe("Food & Dining");
    expect(classifyTransaction(enrichTransaction(merchant, [])).category).toBe("Food & Groceries");
  });
});
