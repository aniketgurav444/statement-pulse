import * as XLSX from "xlsx";
import { parseWorkbook } from "../parsers";
import type { Bank, NormalizedTransaction } from "../types/transaction";

export interface FileImportResult {
  fileName: string;
  transactions: NormalizedTransaction[];
  message: string;
  tone: "success" | "warning" | "error";
}

const bankFromBook = (book: XLSX.WorkBook): Exclude<Bank, "UNKNOWN"> | undefined => {
  if (book.SheetNames.includes("OpTransactionHistory")) return "ICICI";
  if (book.SheetNames.includes("Sheet 1")) return "HDFC";
  // Some SBI downloads name the tab "sheet1". Confirm its table signature,
  // so Saraswat's dynamic imports do not get misclassified.
  const sbiSheet = book.SheetNames.find(name => /^sheet\d*$/i.test(name));
  if (sbiSheet) {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[sbiSheet], { header: 1, defval: "" });
    const hasSbiHeader = rows.some(row => {
      const labels = row.map(value => String(value).toLowerCase().replace(/[^a-z0-9]/g, ""));
      return labels.includes("date") && labels.some(label => label.includes("details")) && labels.some(label => label.includes("debit")) && labels.some(label => label.includes("credit"));
    });
    if (hasSbiHeader) return "SBI";
  }
  return book.SheetNames.length ? "SARASWAT" : undefined;
};

/** FNV-1a provides a local source hash without sending the file anywhere. */
function sourceHash(bytes: ArrayBuffer) {
  let hash = 0x811c9dc5;
  for (const byte of new Uint8Array(bytes)) { hash ^= byte; hash = Math.imul(hash, 0x01000193); }
  return (hash >>> 0).toString(36);
}
const rowHash = (item: NormalizedTransaction) => [item.bank, item.date, item.kind, item.amount, item.description.trim().toLowerCase(), item.sourceRow].join("|");
/** In-memory identity for duplicate rows uploaded during the current session. */
export const sessionTransactionKey = (item: NormalizedTransaction) => [item.bank, item.date, item.reference?.trim().toLowerCase() || item.description.trim().toLowerCase(), item.kind, item.amount].join("|");

export async function importStatementFile(file: File): Promise<FileImportResult> {
  try {
    const bytes = await file.arrayBuffer();
    const book = XLSX.read(bytes, { type: "array", cellDates: true });
    const bank = bankFromBook(book);
    if (!bank) throw new Error("Could not identify the bank statement.");
    const result = parseWorkbook(bank, book);
    const hash = sourceHash(bytes);
    const transactions = result.transactions.map(item => ({ ...item, id: `${hash}:${rowHash(item)}` }));
    // Deliberately derive warning/tone locally for this file only. A warning in
    // one export must never colour the badge for another file in the same drop.
    const warning = result.warnings[0]?.message ?? (transactions.length === 0 ? "No transactions in export" : undefined);
    return { fileName: file.name, transactions, message: warning ?? `${transactions.length} rows imported`, tone: warning ? "warning" : "success" };
  } catch (error) {
    return { fileName: file.name, transactions: [], message: error instanceof Error ? error.message : "Could not import this statement.", tone: "error" };
  }
}
