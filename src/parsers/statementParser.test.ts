import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { readFileSync } from "node:fs";
import { parseHdfc, parseIcici, parseSaraswat, parseSbi, parseWorkbook } from "./statementParser";
import { hdfcFixture, iciciAmountLayoutFixture, iciciFixture, saraswatMetadataOnlyFixture, saraswatOperativeLayoutFixture, saraswatTransactionsFixture, sbiFixture } from "../fixtures/statements";

describe("bank statement parsers", () => {
  it("parses shifted SBI columns and joins wrapped Details", () => {
    const result = parseSbi(sbiFixture);
    expect(result.transactions).toHaveLength(3);
    expect(result.transactions[1]).toMatchObject({ kind: "debit", amount: 5000, description: "UPI-SELF TRANSFER TO SAVINGS" });
    expect(result.transactions[0].date).toBe("2025-05-01");
  });
  it("imports DUMMY_SBI_AccountStatement.xlsx from its dynamic sheet1 header", () => {
    const workbook = XLSX.read(readFileSync("src/fixtures/DUMMY_SBI_AccountStatement.xlsx"), { type: "buffer", cellDates: true });
    const result = parseWorkbook("SBI", workbook);
    expect(result.warnings).toHaveLength(0);
    expect(result.transactions).toHaveLength(13);
    expect(result.transactions[0]).toMatchObject({ kind: "credit", amount: 65000, description: "DEP TFR SALARY CREDIT OCTOBER 2026 ACME TECH PVT LTD" });
  });
  it("parses the ICICI Value Date, withdrawals and deposits", () => {
    const result = parseIcici(iciciFixture);
    expect(result.transactions).toHaveLength(3);
    expect(result.transactions[2]).toMatchObject({ kind: "debit", amount: 12500, valueDate: "2025-05-05" });
    expect(result.transactions.map(item => item.description)).toContain("NPS CONTRIBUTION REFUND");
  });
  it("maps ICICI withdrawal/deposit columns to non-zero amounts, never the balance", () => {
    const result = parseIcici(iciciAmountLayoutFixture);
    expect(result.transactions).toHaveLength(2);
    expect(result.transactions[0]).toMatchObject({ kind: "debit", amount: 1234.5, balance: 99999 });
    expect(result.transactions[1]).toMatchObject({ kind: "credit", amount: 2500, balance: 102499 });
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
  it("searches all Saraswat sheets and parses shifted operative headers", () => {
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(saraswatMetadataOnlyFixture), "Summary");
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(saraswatOperativeLayoutFixture), "Operative Ledger");
    const result = parseWorkbook("SARASWAT", workbook);
    expect(result.warnings).toHaveLength(0);
    expect(result.transactions).toHaveLength(2);
    expect(result.transactions.map(item => item.kind)).toEqual(["debit", "credit"]);
    expect(result.transactions[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(result.transactions[1]).toMatchObject({ date: "2026-10-14", amount: 50000 });
  });
  it("returns a safe warning for a Saraswat metadata-only export", () => {
    const result = parseSaraswat(saraswatMetadataOnlyFixture);
    expect(result.transactions).toHaveLength(0);
    expect(result.metadata.accountLabel).toBe("Synthetic User");
    expect(result.warnings[0]).toMatchObject({ code: "NO_TRANSACTIONS", message: "No transactions in export" });
  });
});
