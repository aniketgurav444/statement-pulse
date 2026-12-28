import { describe, expect, it, vi } from "vitest";
import { canonicalMerchant, classifyTransaction, extractNarrationFields, redactForLocalClassifier } from "./classifier";
import { checkLocalTags } from "./localTagChecker";
import { projectMandates } from "./analysis";
import type { NormalizedTransaction } from "../types/transaction";

const row = (description: string): NormalizedTransaction => ({ id: description, bank: "SBI", date: "2026-12-01", description, kind: "debit", amount: 100, sourceRow: 1 });
describe("transaction classification", () => {
  it("uses merchant rules before rails and isolates ATM withdrawals", () => {
    expect(classifyTransaction(row("UPI/DR/123456/BLINKIT/GPAY")).category).toBe("Food & Groceries");
    expect(classifyTransaction(row("GPAY UPI ZEPTO")).category).toBe("Food & Groceries");
    expect(classifyTransaction(row("PHONEPE UPI AMAZON")).category).toBe("Shopping (Online & Offline)");
    expect(classifyTransaction(row("ATM WDL CASH UPI BLINKIT")).category).toBe("ATM Cash Withdrawals");
    expect(classifyTransaction(row("UPI GPAY UNKNOWN")).category).toBe("Fund Transfers & Withdrawals");
    expect(classifyTransaction(row("HDFC BANK CLEARING")).category).toBe("Fund Transfers & Withdrawals");
    expect(classifyTransaction(row("UNRECOGNIZED PURCHASE")).category).toBe("Misc");
    expect(extractNarrationFields("UPI/DR/123456/BLINKIT/GPAY user@okbank").vpa).toBe("user@okbank");
    expect(classifyTransaction({ ...row("UPI BLINKIT"), category: "Bills" }).reason).toBe("Manual override");
  });
  it("deduplicates Ketto projection variants by merchant, amount and date", () => {
    expect(canonicalMerchant("UPI AUTOPAY KETTO2.PAYU RRN 123456789012")).toBe("ketto");
    const dues = projectMandates([
      { description: "KETTO ONLINE VENTURE", dayOfMonth: 5, amount: 1000, sourceIds: ["a"] },
      { description: "KETTO2.PAYU", dayOfMonth: 5, amount: 1000, sourceIds: ["b"] },
      { description: "KETTO2.PAYU", dayOfMonth: 5, amount: 500, sourceIds: ["c"] },
    ], "2026-12-01", 30).dues;
    expect(dues).toHaveLength(2);
    expect(dues.find(due => due.amount === 1000)?.sourceIds).toEqual(["a", "b"]);
    expect(dues.find(due => due.amount === 1000)?.aliases).toEqual(["KETTO ONLINE VENTURE", "KETTO2.PAYU"]);
  });
  it("passes only allowlisted redacted text to the opt-in local adapter", async () => {
    const narration = "UPI/DR/123456789012/JOHN DOE/john123@okbank RRN 123456789012 PAN ABCDE1234F account 12345678901";
    const redacted = redactForLocalClassifier(narration);
    expect(redacted).not.toMatch(/JOHN|123|ABCDE|@|ACCOUNT/i);
    const classify = vi.fn().mockResolvedValue({ category: "Bills" });
    const suggestions = await checkLocalTags([row(narration), { ...row("UPI UNKNOWN"), category: "Misc" }, row("BLINKIT UPI")], { classify });
    expect(classify).toHaveBeenCalledTimes(1);
    expect(classify).toHaveBeenCalledWith(redacted);
    expect(suggestions.get(narration)?.category).toBe("Bills");
  });
});
