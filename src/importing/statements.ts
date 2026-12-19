import * as XLSX from "xlsx";
import { parseWorkbook } from "../parsers";
import type { Bank, NormalizedTransaction } from "../types/transaction";

export interface FileImportResult {
  fileName: string;
  transactions: NormalizedTransaction[];
  message: string;
  tone: "success" | "warning" | "error";
}

const bankFromBook = (book: XLSX.WorkBook): Exclude<Bank, "UNKNOWN"> | undefined =>
  book.SheetNames.includes("OpTransactionHistory") ? "ICICI" :
  book.SheetNames.includes("Sheet 1") ? "HDFC" :
  book.SheetNames.some(name => name.toLowerCase() === "sheet") ? "SBI" :
  book.SheetNames.length ? "SARASWAT" : undefined;

/** FNV-1a provides a local source hash without sending the file anywhere. */
function sourceHash(bytes: ArrayBuffer) {
  let hash = 0x811c9dc5;
  for (const byte of new Uint8Array(bytes)) { hash ^= byte; hash = Math.imul(hash, 0x01000193); }
  return (hash >>> 0).toString(36);
}
const rowHash = (item: NormalizedTransaction) => [item.bank, item.date, item.kind, item.amount, item.description.trim().toLowerCase(), item.sourceRow].join("|");

export async function importStatementFile(file: File): Promise<FileImportResult> {
  try {
    const bytes = await file.arrayBuffer();
    const book = XLSX.read(bytes, { type: "array", cellDates: true });
    const bank = bankFromBook(book);
    if (!bank) throw new Error("Could not identify the bank statement.");
    const result = parseWorkbook(bank, book);
    const hash = sourceHash(bytes);
    const transactions = result.transactions.map(item => ({ ...item, id: `${hash}:${rowHash(item)}` }));
    const warning = result.warnings[0]?.message;
    return { fileName: file.name, transactions, message: warning ?? `${transactions.length} rows imported`, tone: warning ? "warning" : "success" };
  } catch (error) {
    return { fileName: file.name, transactions: [], message: error instanceof Error ? error.message : "Could not import this statement.", tone: "error" };
  }
}
