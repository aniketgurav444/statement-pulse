import { describe, expect, it } from "vitest";
import { parseHdfc, parseIcici, parseSaraswat, parseSbi } from "./statementParser";
import { hdfcFixture, iciciFixture, saraswatMetadataOnlyFixture, saraswatTransactionsFixture, sbiFixture } from "../fixtures/statements";

describe("bank statement parsers", () => {
  it("parses shifted SBI columns and joins wrapped Details", () => {
    const result = parseSbi(sbiFixture);
    expect(result.transactions).toHaveLength(3);
    expect(result.transactions[1]).toMatchObject({ kind: "debit", amount: 5000, description: "UPI-SELF TRANSFER TO SAVINGS" });
    expect(result.transactions[0].date).toBe("2025-05-01");
  });
  it("parses the ICICI Value Date, withdrawals and deposits", () => {
    const result = parseIcici(iciciFixture);
    expect(result.transactions).toHaveLength(3);
    expect(result.transactions[2]).toMatchObject({ kind: "debit", amount: 12500, valueDate: "2025-05-05" });
    expect(result.transactions.map(item => item.description)).toContain("NPS CONTRIBUTION REFUND");
  });
  it("skips HDFC divider rows", () => {
    const result = parseHdfc(hdfcFixture);
    expect(result.transactions).toHaveLength(5);
    expect(result.transactions.map(item => item.description)).toEqual(expect.arrayContaining(["ACH LIFE INSURANCE MANDATE", "ELECTRICITY BILL", "SWIGGY FOOD", "AMAZON SHOPPING", "IRCTC TRAVEL"]));
  });
  it("dynamically locates Saraswat transaction headers", () => {
    const result = parseSaraswat(saraswatTransactionsFixture);
    expect(result.transactions).toHaveLength(1);
    expect(result.transactions[0]).toMatchObject({ bank: "SARASWAT", kind: "credit", amount: 5000 });
  });
  it("returns a safe warning for a Saraswat metadata-only export", () => {
    const result = parseSaraswat(saraswatMetadataOnlyFixture);
    expect(result.transactions).toHaveLength(0);
    expect(result.metadata.accountLabel).toBe("Synthetic User");
    expect(result.warnings[0]).toMatchObject({ code: "NO_TRANSACTIONS", message: "No transactions in export" });
  });
});
