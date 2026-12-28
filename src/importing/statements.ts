import * as XLSX from "xlsx";
import { balanceContinuityWarning, detectColumnMapping, detectProfile, extractBankIdentity, maskedLayoutSummary, parseMappedRows, parseWorkbook, secondaryBankProfiles, worksheetRows, type ColumnMapping } from "../parsers";
import type { Bank, NormalizedTransaction, ParseResult } from "../types/transaction";

export interface PendingMapping { workbook: XLSX.WorkBook; sourceHash: string; bank: Bank; suggested?: ColumnMapping; secondary?: boolean; }
export interface FileImportResult { fileName: string; transactions: NormalizedTransaction[]; message: string; tone: "success" | "warning" | "error"; layout?: string; pending?: PendingMapping; }
type LegacyBank = "SBI" | "ICICI" | "HDFC" | "SARASWAT";

function legacyBank(book: XLSX.WorkBook): LegacyBank | undefined {
  if (book.SheetNames.includes("OpTransactionHistory")) return "ICICI";
  for (const sheet of book.SheetNames) {
    const rows = worksheetRows(book, sheet);
    const mapping = detectColumnMapping(rows, sheet);
    const metadata = rows.slice(0, mapping?.headerRow ?? rows.length).flat().map(cell => String(cell ?? "")).join(" ");
    if (/\bSARASWAT\b/i.test(metadata)) return "SARASWAT";
    if (/\bHDFC\b/i.test(metadata) && book.SheetNames.includes("Sheet 1")) return "HDFC";
    if (/\b(?:STATE BANK OF INDIA|SBI)\b/i.test(metadata) && book.SheetNames.some(name => /^sheet\d*$/i.test(name))) return "SBI";
    // HDFC's distinct header includes a cheque/reference and closing balance.
    if (sheet === "Sheet 1" && mapping) { const labels = rows[mapping.headerRow].map(cell => String(cell ?? "").toLowerCase()); if (labels.some(label => /chq\.?\s*\/?\s*ref/i.test(label)) && labels.some(label => /closing balance/i.test(label))) return "HDFC"; }
  }
  return undefined;
}

/** FNV-1a is a local source fingerprint, not a security hash. */
function sourceHash(bytes: ArrayBuffer) { let hash = 0x811c9dc5; for (const byte of new Uint8Array(bytes)) { hash ^= byte; hash = Math.imul(hash, 0x01000193); } return (hash >>> 0).toString(36); }
const rowHash = (item: NormalizedTransaction) => [item.bank, item.date, item.kind, item.amount, item.description.trim().toLowerCase(), item.sourceRow].join("|");
export const sessionTransactionKey = (item: NormalizedTransaction) => [item.bank, item.date, item.reference?.trim().toLowerCase() || item.description.trim().toLowerCase(), item.kind, item.amount].join("|");

function finish(fileName: string, result: ParseResult, hash: string, layout?: string): FileImportResult {
  const transactions = result.transactions.map(item => ({ ...item, id: `${hash}:${rowHash(item)}` }));
  const continuity = balanceContinuityWarning(transactions);
  const warnings = [...result.warnings];
  if (continuity && !warnings.some(warning => warning.code === "BALANCE_MISMATCH")) warnings.push(continuity);
  const message = warnings.map(warning => warning.message).join(" ") || (transactions.length ? `${transactions.length} rows imported` : "No transactions in export");
  return { fileName, transactions, message, tone: warnings.length || !transactions.length ? "warning" : "success", layout };
}
export function finishMappedImport(fileName: string, pending: PendingMapping, mapping: ColumnMapping): FileImportResult {
  const sheet = pending.workbook.Sheets[mapping.sheet];
  if (!sheet) return { fileName, transactions: [], message: "Selected sheet is unavailable.", tone: "error" };
  const rows = worksheetRows(pending.workbook, mapping.sheet);
  const result = finish(fileName, parseMappedRows(rows, mapping, pending.bank), pending.sourceHash, maskedLayoutSummary(rows, mapping));
  return pending.secondary ? { ...result, tone: "warning", message: `Unverified secondary layout: review dates, columns and totals. ${result.message}` } : result;
}
export async function importStatementFile(file: File): Promise<FileImportResult> {
  try {
    // Preserve CSV date strings so the chosen DMY/MDY order is applied by our parser.
    const bytes = await file.arrayBuffer(); const book = XLSX.read(bytes, { type: "array", raw: true });
    const hash = sourceHash(bytes);
    const suggested = book.SheetNames.map(name => detectColumnMapping(worksheetRows(book, name), name)).find(Boolean);
    const isText = /\.txt$/i.test(file.name);
    const legacy = isText ? undefined : legacyBank(book);
    if (legacy) {
      const parsed = parseWorkbook(legacy, book);
      if (parsed.transactions.length || legacy === "SARASWAT") {
        const sheetName = book.Sheets[parsed.metadata.sourceSheet ?? ""] ? parsed.metadata.sourceSheet! : book.SheetNames.find(name => /^sheet\d*$/i.test(name)) ?? book.SheetNames[0];
        if (sheetName) {
          const rows = worksheetRows(book, sheetName); const header = detectColumnMapping(rows, sheetName)?.headerRow ?? Math.max(0, (parsed.transactions[0]?.sourceRow ?? 1) - 2);
          const identity = extractBankIdentity(rows, header);
          parsed.transactions = parsed.transactions.map(item => ({ ...item, ...identity }));
        }
        return finish(file.name, parsed, hash);
      }
    }
    const profile = detectProfile(book, secondaryBankProfiles.filter(candidate => candidate.bank !== "HDFC" || isText)) ??
      (isText && /\bhdfc\b/i.test(file.name.replace(/[_-]/g, " ")) ? secondaryBankProfiles.find(candidate => candidate.bank === "HDFC") : undefined);
    if (profile && suggested) return finishMappedImport(file.name, { workbook: book, sourceHash: hash, bank: profile.bank, secondary: true }, { ...suggested, dateOrder: profile.dateOrder });
    if (!book.SheetNames.length) return { fileName: file.name, transactions: [], message: "No worksheets found.", tone: "error" };
    return { fileName: file.name, transactions: [], message: profile ? "Unverified secondary layout: select columns and date order to import this file." : "Select columns and date order to import this file.", tone: "warning", pending: { workbook: book, sourceHash: hash, bank: profile?.bank ?? "UNKNOWN", suggested, secondary: Boolean(profile) } };
  } catch { return { fileName: file.name, transactions: [], message: "Could not read this statement. Check its format or password.", tone: "error" }; }
}
