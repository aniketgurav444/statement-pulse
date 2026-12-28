import { describe, expect, it } from "vitest";
import { groupSessionAccountOptions, sessionAccountLabel, sessionAccountOptions } from "./accountOptions";
import { accountGroupKey, matchesAccount } from "./accountBalances";
import { nettingBySource } from "../NettingDetails";
import type { Bank, NormalizedTransaction } from "../types/transaction";
import * as XLSX from "xlsx";
import { hdfcFixture, iciciFixture, saraswatTransactionsFixture, sbiFixture } from "../fixtures/statements";
import { finishMappedImport, importStatementFile } from "../importing/statements";

const importedRow = (bank: Bank, sourceFileId: string, sourceBankName?: string, sourceAccountKey?: string): NormalizedTransaction => ({
  id: sourceFileId, bank, sourceFileId, sourceFileName: `${sourceFileId}.xlsx`, sourceBankName, sourceAccountKey,
  date: "2026-12-01", description: "FD SYNTHETIC", kind: "debit", amount: 1000, sourceRow: 2,
});

describe("account choices for the current session", () => {
  it("shows only banks and accounts represented by five imported statements", () => {
    const rows = [importedRow("HDFC", "hdfc"), importedRow("ICICI", "icici"), importedRow("SBI", "sbi"), importedRow("SARASWAT", "saraswat"), importedRow("UNKNOWN", "indian", "Indian Bank")];
    const options = sessionAccountOptions(rows);
    expect(options[0]).toEqual({ value: "ALL", label: "All Accounts" });
    expect(options).toHaveLength(6);
    expect(options.slice(1).every(option => option.value.startsWith("account:"))).toBe(true);
    expect(options.some(option => /axis|kotak|canara|indusind/i.test(option.label))).toBe(false);
    const indian = options.find(option => option.label.startsWith("Indian Bank ·"));
    expect(indian).toBeDefined();
    expect(matchesAccount(rows[4], indian!.value)).toBe(true);
    expect(groupSessionAccountOptions(options).groups.map(group => group.label)).toContain("Other / mapped");
    expect(groupSessionAccountOptions(sessionAccountOptions(rows.slice(0, 4))).groups.some(group => group.label === "Other / mapped")).toBe(false);
  });
  it("deduplicates identified accounts and uses identical labels in netting, even when filtered", () => {
    const first = importedRow("UNKNOWN", "first", "Indian Bank", "opaque-key");
    const second = importedRow("UNKNOWN", "second", "Indian Bank", "opaque-key");
    const options = sessionAccountOptions([first, second]);
    expect(options.filter(option => option.value.startsWith("account:"))).toHaveLength(1);
    const label = sessionAccountLabel(second, options);
    const data = nettingBySource([second], options);
    expect(label).toBe("Indian Bank · account 1");
    expect(data.accounts[0].label).toBe(label);
    expect(data.files[0].accountLabel).toBe(label);
    expect(data.banks[0].label).toBe("Other / mapped");
  });
  it("starts with only All Accounts when the session is empty", () => {
    expect(sessionAccountOptions([])).toEqual([{ value: "ALL", label: "All Accounts" }]);
  });
  it("groups individual accounts by bank without duplicate shortcuts", () => {
    const first = importedRow("HDFC", "first", "HDFC Bank", "account-key");
    const second = importedRow("HDFC", "second", "HDFC Bank", "account-key");
    const third = importedRow("ICICI", "third");
    const options = sessionAccountOptions([first, second, third]);
    const groups = groupSessionAccountOptions([...options, options[1]]);
    expect(groups.all?.label).toBe("All Accounts");
    expect(groups.groups.map(group => group.label)).toEqual(["HDFC", "ICICI"]);
    expect(groups.groups.flatMap(group => group.options.map(option => option.label))).toEqual(["HDFC Bank · account 1", "ICICI · statement 1"]);
  });
  it("prefers masked suffixes and disambiguates accounts with the same suffix", () => {
    const first = { ...importedRow("HDFC", "first", undefined, "key-1"), sourceAccountSuffix: "6809" };
    const second = { ...importedRow("HDFC", "second", undefined, "key-2"), sourceAccountSuffix: "8771" };
    expect(sessionAccountOptions([first, second]).slice(1).map(option => option.label)).toEqual(["HDFC · ••6809", "HDFC · ••8771"]);
    expect(sessionAccountOptions([first, { ...second, sourceAccountSuffix: "6809" }]).slice(1).map(option => option.label)).toEqual(["HDFC · ••6809 (account 1)", "HDFC · ••6809 (account 2)"]);
  });
  it("uses the same concise unidentified statement label in options and netting", () => {
    const row = importedRow("HDFC", "example");
    const options = sessionAccountOptions([row]);
    expect(sessionAccountLabel(row, options)).toBe("HDFC · statement 1");
    expect(nettingBySource([row], options).accounts[0].label).toBe("HDFC · statement 1");
  });
  it("builds options from five synthetic statement imports rather than the bank registry", async () => {
    const sbi = sbiFixture.map(row => [...row]); sbi[0] = ["State Bank of India"];
    const inputs = [
      { sheet: "sheet", rows: sbi }, { sheet: "OpTransactionHistory", rows: iciciFixture },
      { sheet: "Sheet 1", rows: hdfcFixture }, { sheet: "Ledger", rows: [["Saraswat Bank"], ...saraswatTransactionsFixture] },
      { sheet: "Statement", rows: [["Indian Bank"], ["Posted", "Payee", "Amount"], ["01/12/2026", "Synthetic FD", -1000]] },
    ];
    const allRows: NormalizedTransaction[] = [];
    for (let index = 0; index < inputs.length; index++) {
      const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(inputs[index].rows), inputs[index].sheet);
      const bytes = XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
      const initial = await importStatementFile({ name: `synthetic-${index}.xlsx`, arrayBuffer: async () => bytes } as File);
      const result = initial.pending ? finishMappedImport(initial.fileName, initial.pending, { sheet: inputs[index].sheet, headerRow: 1, date: 0, narration: 1, amount: 2, dateOrder: "DMY" }) : initial;
      expect(result.transactions.length).toBeGreaterThan(0);
      allRows.push(...result.transactions);
    }
    const options = sessionAccountOptions(allRows);
    expect(options).toHaveLength(6);
    expect(new Set(options.map(option => option.value)).size).toBe(6);
    expect(new Set(options.map(option => option.label)).size).toBe(6);
    expect(groupSessionAccountOptions(options).groups.map(group => group.label)).toEqual(expect.arrayContaining(["HDFC", "ICICI", "SBI", "Saraswat", "Other / mapped"]));
    for (const row of allRows) expect(options.some(option => option.value === `account:${accountGroupKey(row)}` && matchesAccount(row, option.value))).toBe(true);
    expect(options.some(option => /axis|kotak|canara|indusind/i.test(option.label))).toBe(false);
    expect(options.some(option => option.label.startsWith("Indian Bank ·"))).toBe(true);
  });
});
