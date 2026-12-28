import * as XLSX from "xlsx";
import { extractBillingMonth } from "../engine/analysis";
import type { Bank, NormalizedTransaction, ParseResult, StatementMetadata, TransactionKind } from "../types/transaction";

type Cell = string | number | Date | null | undefined;
export type SheetRows = Cell[][];

const clean = (value: Cell) => String(value ?? "").replace(/\s+/g, " ").trim();
const header = (value: Cell) => clean(value).toLowerCase().replace(/[^a-z0-9]/g, "");
const number = (value: Cell): number | undefined => {
  if (typeof value === "number") return Number.isFinite(value) ? Math.abs(value) : undefined;
  const raw = clean(value);
  if (!raw || /^(?:-|--|n\/?a)$/i.test(raw)) return 0;
  const normalized = raw.replace(/^\((.*)\)$/, "-$1").replace(/[^0-9.+-]/g, "");
  if (!/[0-9]/.test(normalized)) return 0;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.abs(parsed) : undefined;
};
const balanceNumber = (value: Cell): number | undefined => {
  const raw = clean(value); if (!raw || /^[-–—]$/.test(raw)) return undefined;
  const parsed = number(value); if (parsed === undefined) return undefined;
  return /^(?:-|\()|\bDR\.?$/i.test(raw) ? -parsed : parsed;
};
const date = (value: Cell): string | undefined => {
  if (value instanceof Date && !Number.isNaN(value.valueOf())) return value.toISOString().slice(0, 10);
  if (typeof value === "number") {
    const parsed = XLSX.SSF.parse_date_code(value);
    return parsed ? `${parsed.y}-${String(parsed.m).padStart(2, "0")}-${String(parsed.d).padStart(2, "0")}` : undefined;
  }
  const raw = clean(value);
  if (!raw) return undefined;
  const parts = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (parts) {
    const year = parts[3].length === 2 ? 2000 + Number(parts[3]) : Number(parts[3]);
    return `${year}-${parts[2].padStart(2, "0")}-${parts[1].padStart(2, "0")}`;
  }
  const parsedDate = new Date(raw);
  return Number.isNaN(parsedDate.valueOf()) ? undefined : parsedDate.toISOString().slice(0, 10);
};

function findHeader(rows: SheetRows, required: string[], preferred?: number): number | undefined {
  const candidates = rows.map((row, index) => ({ index, values: row.map(header) }))
    .filter(({ values }) => required.every(key => values.some(value => value.includes(key))));
  if (!candidates.length) return undefined;
  return candidates.sort((a, b) => Math.abs(a.index - (preferred ?? 0)) - Math.abs(b.index - (preferred ?? 0)))[0].index;
}
function column(headers: Cell[], ...names: string[]) {
  return headers.findIndex(cell => names.some(name => header(cell).includes(name)));
}
function transaction(bank: Bank, sourceRow: number, row: Cell[], columns: { date: number; description: number; debit: number; credit: number; balance: number; reference: number; valueDate?: number }): NormalizedTransaction | undefined {
  const when = date(row[columns.date]);
  const description = clean(row[columns.description]);
  const debit = columns.debit >= 0 ? number(row[columns.debit]) : undefined;
  const credit = columns.credit >= 0 ? number(row[columns.credit]) : undefined;
  const withdrawal = debit ?? 0;
  const deposit = credit ?? 0;
  if (!when || !description || (withdrawal <= 0 && deposit <= 0)) return undefined;
  // Amount is always selected from the directional columns—not the balance.
  const kind: TransactionKind = withdrawal > 0 ? "debit" : "credit";
  const amount = withdrawal > 0 ? withdrawal : deposit;
  return { id: `${bank}-${when}-${sourceRow}-${amount}`, bank, date: when, valueDate: columns.valueDate === undefined ? undefined : date(row[columns.valueDate]), description, billingMonth: extractBillingMonth(description), amount, kind, balance: columns.balance >= 0 ? balanceNumber(row[columns.balance]) : undefined, reference: columns.reference >= 0 ? clean(row[columns.reference]) || undefined : undefined, sourceRow };
}
function parseRows(bank: Bank, rows: SheetRows, headerIndex: number, metadata: StatementMetadata, config: { date: string[]; description: string[]; debit: string[]; credit: string[]; balance: string[]; valueDate?: string[]; skip?: (row: Cell[]) => boolean }): ParseResult {
  const headings = rows[headerIndex];
  const cols = { date: column(headings, ...config.date), description: column(headings, ...config.description), debit: column(headings, ...config.debit), credit: column(headings, ...config.credit), balance: column(headings, ...config.balance), reference: column(headings, "ref", "cheque"), valueDate: config.valueDate ? column(headings, ...config.valueDate) : undefined };
  // Some SBI exports wrap long Details values onto following blank-date rows.
  // Fold those continuations before the single O(N) normalization pass.
  const dataRows = rows.slice(headerIndex + 1).map(row => [...row]);
  for (let index = 1; index < dataRows.length; index++) {
    const current = dataRows[index];
    if (!config.skip?.(current) && !date(current[cols.date]) && clean(current[cols.description]) && !number(current[cols.debit]) && !number(current[cols.credit])) {
      const previous = dataRows[index - 1];
      previous[cols.description] = `${clean(previous[cols.description])} ${clean(current[cols.description])}`.trim();
      current[cols.description] = "";
    }
  }
  const transactions = dataRows.flatMap((row, offset) => config.skip?.(row) ? [] : [transaction(bank, headerIndex + 2 + offset, row, cols)]).filter((item): item is NormalizedTransaction => item !== undefined);
  return { metadata: { ...metadata, rowCount: transactions.length }, transactions, warnings: [] };
}

export function parseSbi(rows: SheetRows): ParseResult {
  // SBI templates move the table after account metadata; identify the actual
  // transaction header rather than relying on its historical row number.
  const head = rows.findIndex(row => {
    const labels = row.map(header);
    const hasDate = labels.some(label => ["date", "txndate", "transactiondate"].includes(label));
    const hasDetails = labels.some(label => /details|description|narration/.test(label));
    return hasDate && hasDetails && labels.some(label => label.includes("debit")) && labels.some(label => label.includes("credit"));
  });
  const metadata = baseMetadata("SBI", "sheet");
  if (head < 0) return noTransactions(metadata, "Statement headers were not found.", "HEADER_NOT_FOUND");
  return parseRows("SBI", rows, head, metadata, { date: ["txn date", "transactiondate", "date"], description: ["details", "description", "narration"], debit: ["debit", "withdrawal"], credit: ["credit", "deposit"], balance: ["balance"] });
}
export function parseIcici(rows: SheetRows): ParseResult {
  const head = rows.findIndex(row => {
    const labels = row.map(header);
    return labels.some(label => label.includes("date"))
      && labels.some(label => /remarks|narration|description|details/.test(label))
      && labels.some(label => /withdrawal|debit/.test(label))
      && labels.some(label => /deposit|credit/.test(label));
  });
  const metadata = baseMetadata("ICICI", "OpTransactionHistory");
  if (head < 0) return noTransactions(metadata, "Statement headers were not found.", "HEADER_NOT_FOUND");
  return parseRows("ICICI", rows, head, metadata, { date: ["transactiondate", "date"], valueDate: ["valuedate"], description: ["remarks", "narration", "description", "details"], debit: ["withdrawal", "debit"], credit: ["deposit", "credit"], balance: ["balance"] });
}
export function parseHdfc(rows: SheetRows): ParseResult {
  const head = findHeader(rows, ["date", "narration"], 20);
  const metadata = baseMetadata("HDFC", "Sheet 1");
  if (head === undefined) return noTransactions(metadata, "Statement headers were not found.", "HEADER_NOT_FOUND");
  return parseRows("HDFC", rows, head, metadata, { date: ["date"], description: ["narration", "description"], debit: ["withdrawal", "debit"], credit: ["deposit", "credit"], balance: ["balance"], skip: row => row.some(value => clean(value).startsWith("***")) });
}
export function parseSaraswat(rows: SheetRows): ParseResult {
  const head = findSaraswatHeader(rows);
  const metadata = baseMetadata("SARASWAT", "dynamic");
  const accountRow = rows.find(row => /account\s*(holder|name|number)/i.test(clean(row[0])));
  if (accountRow) metadata.accountLabel = clean(accountRow[1]);
  if (head === undefined) return noTransactions(metadata, "No transactions in export", "NO_TRANSACTIONS");
  const result = parseRows("SARASWAT", rows, head, metadata, { date: ["transactiondate", "trandate", "valuedate", "date"], description: ["narration", "particular", "remarks", "description", "details"], debit: ["withdrawal", "debit", "dr"], credit: ["deposit", "credit", "cr"], balance: ["balance"] });
  return result.transactions.length ? result : noTransactions(metadata, "No transactions in export", "NO_TRANSACTIONS");
}
function findSaraswatHeader(rows: SheetRows): number | undefined {
  const isOneOf = (value: string, terms: string[]) => terms.some(term => value === term || value.includes(term));
  const index = rows.findIndex(row => {
    const labels = row.map(header);
    const hasDate = labels.some(label => isOneOf(label, ["date", "trandate", "transactiondate", "valuedate"]));
    const hasDescription = labels.some(label => isOneOf(label, ["particular", "narration", "remarks", "description", "details"]));
    const hasDebit = labels.some(label => isOneOf(label, ["debit", "withdrawal", "dr"]));
    const hasCredit = labels.some(label => isOneOf(label, ["credit", "deposit", "cr"]));
    return hasDate && hasDescription && hasDebit && hasCredit;
  });
  return index < 0 ? undefined : index;
}
function baseMetadata(bank: Bank, sourceSheet: string): StatementMetadata { return { bank, sourceSheet, importedAt: new Date(0).toISOString(), rowCount: 0 }; }
function noTransactions(metadata: StatementMetadata, message: string, code: "NO_TRANSACTIONS" | "HEADER_NOT_FOUND"): ParseResult { return { metadata, transactions: [], warnings: [{ code, message }] }; }

export function worksheetRows(workbook: XLSX.WorkBook, sheetName: string): SheetRows {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) throw new Error(`Expected worksheet '${sheetName}' was not found.`);
  return XLSX.utils.sheet_to_json<Cell[]>(sheet, { header: 1, defval: "", raw: true });
}
export function parseWorkbook(bank: "SBI" | "ICICI" | "HDFC" | "SARASWAT", workbook: XLSX.WorkBook): ParseResult {
  if (bank === "SARASWAT") return parseSaraswatWorkbook(workbook);
  const sheets: Record<"SBI" | "ICICI" | "HDFC" | "SARASWAT", string> = {
    SBI: workbook.SheetNames.find(name => /^sheet\d*$/i.test(name)) ?? "sheet",
    ICICI: "OpTransactionHistory", HDFC: "Sheet 1", SARASWAT: workbook.SheetNames[0] ?? ""
  };
  const rows = worksheetRows(workbook, sheets[bank]);
  return ({ SBI: parseSbi, ICICI: parseIcici, HDFC: parseHdfc, SARASWAT: parseSaraswat }[bank])(rows);
}

/** Searches every Saraswat worksheet so summary tabs never hide an operative ledger. */
function parseSaraswatWorkbook(workbook: XLSX.WorkBook): ParseResult {
  const results = workbook.SheetNames.map(name => ({ name, result: parseSaraswat(worksheetRows(workbook, name)) }));
  const transactionSheets = results.filter(entry => entry.result.transactions.length > 0);
  const metadata = baseMetadata("SARASWAT", transactionSheets.map(entry => entry.name).join(", ") || workbook.SheetNames.join(", "));
  const label = results.map(entry => entry.result.metadata.accountLabel).find(Boolean);
  if (label) metadata.accountLabel = label;
  const transactions = transactionSheets.flatMap(entry => entry.result.transactions);
  return transactions.length ? { metadata: { ...metadata, rowCount: transactions.length }, transactions, warnings: [] } : noTransactions(metadata, "No transactions in export", "NO_TRANSACTIONS");
}
