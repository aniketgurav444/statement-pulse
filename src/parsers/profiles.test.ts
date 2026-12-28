import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { bankProfiles, balanceContinuityWarning, detectColumnMapping, detectProfile, maskedLayoutSummary, parseMappedRows, parseStatementDate } from "./profiles";
import { finishMappedImport, importStatementFile } from "../importing/statements";
import type { NormalizedTransaction } from "../types/transaction";
import { cleanedCsv } from "../engine/reporting";

const header = ["Date", "Narration", "Withdrawal", "Deposit", "Balance"];
const bookWith = (rows: unknown[][], sheet = "Ledger") => { const workbook = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), sheet); return workbook; };

describe("profile detection and mapping", () => {
  it.each(bankProfiles)("detects $label using IFSC metadata and a header", profile => {
    const workbook = bookWith([["IFSC", `${profile.ifsc[0]}0123456`], header, ["01/02/2026", "Synthetic", 20, "", 980]]);
    expect(detectProfile(workbook)?.bank).toBe(profile.bank);
  });
  it("does not infer a bank from a counterparty in a transaction", () => {
    expect(detectProfile(bookWith([header, ["01/02/2026", "UPI AXIS BANK", 20, "", 980]]))).toBeUndefined();
  });
  it("uses explicit date orders and rejects invalid dates", () => {
    expect(parseStatementDate("02/03/2026", "DMY")).toBe("2026-03-02");
    expect(parseStatementDate("02/03/2026", "MDY")).toBe("2026-02-03");
    expect(parseStatementDate("31/02/2026", "DMY")).toBeUndefined();
  });
  it("maps signed values and detects balance mismatch without exposing cells", () => {
    const rows = [["Name: SYNTHETIC PRIVATE"], ["Date", "Details", "Amount", "Balance"], ["01/02/2026", "Example A", -50, 950], ["02/02/2026", "Example B", 100, 999]];
    const mapping = detectColumnMapping(rows, "Account 123456")!;
    const parsed = parseMappedRows(rows, mapping, "AXIS");
    expect(parsed.transactions.map(t => [t.kind, t.amount])).toEqual([["debit", 50], ["credit", 100]]);
    expect(parsed.warnings.some(w => w.code === "BALANCE_MISMATCH")).toBe(true);
    const summary = maskedLayoutSummary(rows, mapping);
    expect(summary).not.toMatch(/PRIVATE|123456|Example/);
  });
  it("maps amount plus DR/CR and skips ambiguous direction", () => {
    const rows = [["Date", "Details", "Amount", "DR/CR", "Balance"], ["01-01-2026", "A", "1,000", "DR", "9,000"], ["02-01-2026", "B", 500, "CR", "9,500"], ["03-01-2026", "C", 50, "?", "9,450"]];
    const parsed = parseMappedRows(rows, detectColumnMapping(rows, "Ledger")!, "KOTAK");
    expect(parsed.transactions.map(t => [t.kind, t.amount])).toEqual([["debit", 1000], ["credit", 500]]);
    expect(parsed.warnings.some(w => w.code === "MALFORMED_ROW")).toBe(true);
  });
  it("offers a generic mapper and imports only after a mapping is confirmed", async () => {
    const workbook = bookWith([["posted", "payee", "net"], ["12/02/2026", "Cafe", -125]]);
    const bytes = XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const file = { name: "synthetic.xlsx", arrayBuffer: async () => bytes } as File;
    const initial = await importStatementFile(file);
    expect(initial.pending).toBeDefined(); expect(initial.transactions).toHaveLength(0);
    const result = finishMappedImport(file.name, initial.pending!, { sheet: "Ledger", headerRow: 0, date: 0, narration: 1, amount: 2, dateOrder: "DMY" });
    expect(result.transactions[0]).toMatchObject({ bank: "UNKNOWN", date: "2026-02-12", kind: "debit", amount: 125 });
    expect(result.layout).not.toContain("Cafe");
  });
  it("preserves ambiguous CSV date strings for the chosen order", async () => {
    const bytes = new TextEncoder().encode("posted,payee,net\n02/03/2026,Cafe,-125\n");
    const file = { name: "synthetic.csv", arrayBuffer: async () => bytes.buffer } as File;
    const initial = await importStatementFile(file);
    const result = finishMappedImport(file.name, initial.pending!, { sheet: initial.pending!.workbook.SheetNames[0], headerRow: 0, date: 0, narration: 1, amount: 2, dateOrder: "DMY" });
    expect(result.transactions[0].date).toBe("2026-03-02");
  });
  it("checks reverse-ordered statements using the newer transaction", () => {
    const base = { bank: "PNB", sourceRow: 1, description: "test" } as const;
    const rows: NormalizedTransaction[] = [{ ...base, id: "2", date: "2026-01-02", kind: "debit", amount: 100, balance: 900 }, { ...base, id: "1", date: "2026-01-01", kind: "credit", amount: 50, balance: 1000 }];
    expect(balanceContinuityWarning(rows)).toBeUndefined();
    expect(balanceContinuityWarning([{ ...rows[0], balance: 800 }, rows[1]])?.code).toBe("BALANCE_MISMATCH");
  });
  it.each([
    ["Kotak Mahindra Bank", "synthetic.csv", "KOTAK"],
    ["Bank of Baroda", "synthetic.xls", "BOB"],
    ["IDBI Bank", "synthetic.xls", "IDBI"],
    ["SVC Bank", "synthetic.xls", "SVC"],
    ["HDFC Bank", "hdfc-statement.txt", "HDFC"],
  ])("imports a secondary %s layout with an unverified badge", async (bankName, fileName, expectedBank) => {
    const rows = [[bankName], header, ["01/02/2026", "Synthetic A", 20, "", 980], ["02/02/2026", "Synthetic B", "", 50, 1030]];
    let bytes: ArrayBuffer;
    if (fileName.endsWith(".txt") || fileName.endsWith(".csv")) bytes = new TextEncoder().encode(rows.map(row => row.join(fileName.endsWith(".txt") ? "\t" : ",")).join("\n")).buffer;
    else bytes = XLSX.write(bookWith(rows), { type: "array", bookType: "biff8" }) as ArrayBuffer;
    const result = await importStatementFile({ name: fileName, arrayBuffer: async () => bytes } as File);
    expect(result.pending).toBeUndefined();
    expect(result.transactions.map(t => [t.bank, t.kind, t.amount])).toEqual([[expectedBank, "debit", 20], [expectedBank, "credit", 50]]);
    expect(result.tone).toBe("warning"); expect(result.message).toMatch(/unverified secondary layout/i);
  });
  it("shows the balance delta warning in the per-file diagnostic", async () => {
    const rows = [["IDBI Bank"], header, ["01/02/2026", "Synthetic A", 20, "", 980], ["02/02/2026", "Synthetic B", "", 50, 900]];
    const bytes = XLSX.write(bookWith(rows), { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const result = await importStatementFile({ name: "synthetic.xlsx", arrayBuffer: async () => bytes } as File);
    expect(result.transactions).toHaveLength(2);
    expect(result.message).toMatch(/running balance differs/i);
  });
  it("uses the same opaque session account key across overlapping imports", async () => {
    const makeFile = (name: string, date: string) => {
      const rows = [["IDBI Bank"], ["Account Number", "987654321098"], header, [date, "Synthetic", 20, "", 980]];
      const bytes = XLSX.write(bookWith(rows), { type: "array", bookType: "xlsx" }) as ArrayBuffer;
      return { name, arrayBuffer: async () => bytes } as File;
    };
    const a = await importStatementFile(makeFile("first.xlsx", "01/02/2026"));
    const b = await importStatementFile(makeFile("second.xlsx", "02/02/2026"));
    expect(a.transactions[0].sourceAccountKey).toBeTruthy();
    expect(a.transactions[0].sourceAccountKey).toBe(b.transactions[0].sourceAccountKey);
    expect(a.transactions[0].sourceAccountKey).not.toContain("987654321098");
    expect(a.transactions[0].sourceAccountSuffix).toBe("1098");
    expect(a.profileStatus).toBe("Header drift");
  });
  it("retains only the last four digits from a masked account preamble", async () => {
    const rows = [["IDBI Bank"], ["Account Number", "XXXX6809"], header, ["01/02/2026", "Synthetic", 20, "", 980]];
    const bytes = XLSX.write(bookWith(rows), { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const result = await importStatementFile({ name: "masked.xlsx", arrayBuffer: async () => bytes } as File);
    expect(result.transactions[0].sourceAccountSuffix).toBe("6809");
    expect(result.transactions[0].sourceAccountKey).toBeUndefined();
  });
  it("preserves preamble bank and IFSC in mapped CSV exports", async () => {
    const rows = [["Indian Bank"], ["IFSC", "IDIB000S010"], ["Posted", "Payee", "Amount", "Balance"], ["01/02/2026", "Synthetic Shop", -20, "980.000CR"]];
    const bytes = XLSX.write(bookWith(rows), { type: "array", bookType: "xlsx" }) as ArrayBuffer;
    const initial = await importStatementFile({ name: "synthetic.xlsx", arrayBuffer: async () => bytes } as File);
    expect(initial.pending).toBeDefined();
    const result = finishMappedImport("synthetic.xlsx", initial.pending!, { sheet: "Ledger", headerRow: 2, date: 0, narration: 1, amount: 2, balance: 3, dateOrder: "DMY" });
    expect(result.transactions[0]).toMatchObject({ sourceBankName: "Indian Bank", sourceIfsc: "IDIB000S010", balance: 980 });
    expect(cleanedCsv(result.transactions, new Set())).toContain("Indian Bank (IDIB000S010)");
  });
  it("skips dated totals and legend footers and parses CR-suffixed 3-decimal balances", () => {
    const rows = [["Date", "Narration", "Debit", "Credit", "Balance"], ["01/02/2026", "Shop", 100, "", "900.125CR"], ["02/02/2026", "TOTAL", "", 500, "1400.125CR"], ["", "Legend: CR means credit", "", "", ""]];
    const parsed = parseMappedRows(rows, detectColumnMapping(rows, "Ledger")!);
    expect(parsed.transactions).toHaveLength(1);
    expect(parsed.transactions[0].balance).toBe(900.125);
    expect(parsed.warnings.some(warning => warning.code === "MALFORMED_ROW")).toBe(true);
  });
});
