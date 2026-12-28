import * as XLSX from "xlsx";
import { extractBillingMonth } from "../engine/analysis";
import type { Bank, NormalizedTransaction, ParseResult } from "../types/transaction";
import { worksheetRows, type SheetRows } from "./statementParser";

export type DateOrder = "DMY" | "MDY" | "YMD";
export interface BankProfile { bank: Bank; label: string; ifsc: string[]; names: RegExp; dateOrder: DateOrder; }
export const bankProfiles: BankProfile[] = [
  { bank: "AXIS", label: "Axis Bank", ifsc: ["UTIB"], names: /\bAXIS\s+BANK\b/i, dateOrder: "DMY" },
  { bank: "KOTAK", label: "Kotak Mahindra Bank", ifsc: ["KKBK"], names: /\bKOTAK(?:\s+MAHINDRA)?\s+BANK\b/i, dateOrder: "DMY" },
  { bank: "PNB", label: "Punjab National Bank", ifsc: ["PUNB"], names: /\bPUNJAB\s+NATIONAL\s+BANK\b/i, dateOrder: "DMY" },
  { bank: "BOB", label: "Bank of Baroda", ifsc: ["BARB"], names: /\bBANK\s+OF\s+BARODA\b/i, dateOrder: "DMY" },
  { bank: "CANARA", label: "Canara Bank", ifsc: ["CNRB"], names: /\bCANARA\s+BANK\b/i, dateOrder: "DMY" },
  { bank: "INDUSIND", label: "IndusInd Bank", ifsc: ["INDB"], names: /\bINDUSIND\s+BANK\b/i, dateOrder: "DMY" },
  { bank: "YES", label: "Yes Bank", ifsc: ["YESB"], names: /\bYES\s+BANK\b/i, dateOrder: "DMY" },
  { bank: "FEDERAL", label: "Federal Bank", ifsc: ["FDRL"], names: /\b(?:THE\s+)?FEDERAL\s+BANK\b/i, dateOrder: "DMY" },
  { bank: "IDFC", label: "IDFC FIRST Bank", ifsc: ["IDFB"], names: /\bIDFC\s*(?:FIRST)?\s+BANK\b/i, dateOrder: "DMY" },
  { bank: "CSB", label: "CSB Bank", ifsc: ["CSBK"], names: /\b(?:CSB|CATHOLIC\s+SYRIAN)\s+BANK\b/i, dateOrder: "DMY" },
  { bank: "SVC", label: "SVC Bank", ifsc: ["SVCB"], names: /\b(?:SVC|SHAMRAO\s+VITHAL)\s+(?:CO.?OPERATIVE\s+)?BANK\b/i, dateOrder: "DMY" },
];
/** Secondary, unverified layouts. They never supersede the four established parsers. */
export const secondaryBankProfiles: BankProfile[] = [
  ...bankProfiles,
  { bank: "IDBI", label: "IDBI Bank", ifsc: ["IBKL"], names: /\bIDBI\s+BANK\b/i, dateOrder: "DMY" },
  { bank: "HDFC", label: "HDFC delimited text", ifsc: ["HDFC"], names: /\bHDFC\s+BANK\b/i, dateOrder: "DMY" },
];
export interface ColumnMapping { sheet: string; headerRow: number; date: number; narration: number; debit?: number; credit?: number; amount?: number; direction?: number; balance?: number; reference?: number; dateOrder: DateOrder; }
export interface BankIdentity { sourceBankName?: string; sourceIfsc?: string; }
/** Read only the statement preamble, never transaction rows or account numbers. */
export function extractBankIdentity(rows: SheetRows, headerRow: number): BankIdentity {
  const names = [...secondaryBankProfiles, { bank: "UNKNOWN" as Bank, label: "Indian Bank", ifsc: ["IDIB"], names: /\bINDIAN\s+BANK\b/i, dateOrder: "DMY" as DateOrder },
    { bank: "SBI" as Bank, label: "State Bank of India", ifsc: ["SBIN"], names: /\bSTATE\s+BANK\s+OF\s+INDIA\b/i, dateOrder: "DMY" as DateOrder },
    { bank: "ICICI" as Bank, label: "ICICI Bank", ifsc: ["ICIC"], names: /\bICICI\s+BANK\b/i, dateOrder: "DMY" as DateOrder },
    { bank: "SARASWAT" as Bank, label: "Saraswat Bank", ifsc: ["SRCB"], names: /\bSARASWAT\s+(?:CO.?OPERATIVE\s+)?BANK\b/i, dateOrder: "DMY" as DateOrder }];
  const bankNames = new Set<string>(), ifscCodes = new Set<string>();
  for (const row of rows.slice(0, Math.max(0, headerRow))) for (const cell of row) {
    const text = String(cell ?? "");
    for (const profile of names) if (profile.names.test(text)) bankNames.add(profile.label === "HDFC delimited text" ? "HDFC Bank" : profile.label);
    for (const match of text.matchAll(/\b[A-Z]{4}0[A-Z0-9]{6}\b/gi)) ifscCodes.add(match[0].toUpperCase());
  }
  const sourceIfsc = ifscCodes.size === 1 ? [...ifscCodes][0] : undefined;
  if (!bankNames.size && sourceIfsc) { const profile = names.find(item => item.ifsc.includes(sourceIfsc.slice(0, 4))); if (profile) bankNames.add(profile.label === "HDFC delimited text" ? "HDFC Bank" : profile.label); }
  return { sourceBankName: bankNames.size === 1 ? [...bankNames][0] : undefined, sourceIfsc };
}
const normalized = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
function column(row: unknown[], patterns: RegExp[]): number | undefined { const index = row.findIndex(value => patterns.some(pattern => pattern.test(normalized(value)))); return index < 0 ? undefined : index; }
export function detectColumnMapping(rows: SheetRows, sheet: string): ColumnMapping | undefined {
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    const date = column(row, [/^(?:transaction|txn|tran|value|posting)?date$/]);
    const narration = column(row, [/^(?:transaction)?(?:narration|description|details|particulars?|remarks?)$/]);
    const debit = column(row, [/^(?:withdrawal|withdrawalamount|withdrawalamt|debit|debitamount|debitamt|dr)(?:inr|rs)?$/]);
    const credit = column(row, [/^(?:deposit|depositamount|depositamt|credit|creditamount|creditamt|cr)(?:inr|rs)?$/]);
    const amount = column(row, [/^(?:transaction|txn)?amount(?:inr|rs)?$/]);
    if (date === undefined || narration === undefined || !((debit !== undefined && credit !== undefined) || amount !== undefined)) continue;
    return { sheet, headerRow: index, date, narration, debit, credit, amount, direction: column(row, [/^(?:drcr|crdr|type|transactiontype|debitcredit|direction)$/]), balance: column(row, [/^(?:closing|running|available)?balance(?:inr|rs)?$/]), reference: column(row, [/^(?:reference|ref|refno|referenceno|chequeno|chqrefno)$/]), dateOrder: "DMY" };
  }
  return undefined;
}
export function detectProfile(workbook: XLSX.WorkBook, profiles: BankProfile[] = bankProfiles): BankProfile | undefined {
  const found = new Set<Bank>();
  for (const name of workbook.SheetNames) {
    const rows = worksheetRows(workbook, name); const head = detectColumnMapping(rows, name)?.headerRow ?? rows.length;
    // Inspect metadata only; transaction counterparties are not bank identifiers.
    for (const row of rows.slice(0, head)) for (const cell of row) {
      const text = String(cell ?? ""); const ifsc = /\b([A-Z]{4})0[A-Z0-9]{6}\b/gi; let match: RegExpExecArray | null;
      while ((match = ifsc.exec(text))) for (const profile of profiles) if (profile.ifsc.includes(match[1].toUpperCase())) found.add(profile.bank);
      for (const profile of profiles) if (profile.names.test(text)) found.add(profile.bank);
    }
  }
  return found.size === 1 ? profiles.find(profile => profile.bank === [...found][0]) : undefined;
}
export function parseStatementDate(value: unknown, order: DateOrder): string | undefined {
  if (value instanceof Date && !Number.isNaN(value.valueOf())) return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  if (typeof value === "number") { const p = XLSX.SSF.parse_date_code(value); return p && p.y > 1900 && p.m > 0 && p.d > 0 ? `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}` : undefined; }
  const text = String(value ?? "").trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s.*)?$/.exec(text);
  const parts = /^(\d{1,4})[\/.\-](\d{1,2})[\/.\-](\d{1,4})(?:\s.*)?$/.exec(text);
  if (!iso && !parts) return undefined;
  const p = (iso ?? parts)!; let year: number; let month: number; let day: number;
  if (iso || order === "YMD") [year, month, day] = [Number(p[1]), Number(p[2]), Number(p[3])];
  else if (order === "DMY") [day, month, year] = [Number(p[1]), Number(p[2]), Number(p[3])];
  else [month, day, year] = [Number(p[1]), Number(p[2]), Number(p[3])];
  if (year < 100) year += 2000;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}` : undefined;
}
function amount(value: unknown): number | undefined {
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  let text = String(value ?? "").trim(); if (!text || /^[-–—]$/.test(text)) return undefined;
  const negative = /^\(.*\)$/.test(text) || /DR\.?$/i.test(text); text = text.replace(/[(),₹\s]/g, "").replace(/(?:INR|RS\.?|CR|DR)$/i, "");
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(text)) return undefined;
  const parsed = Number(text); return Number.isFinite(parsed) ? (negative ? -Math.abs(parsed) : parsed) : undefined;
}
export function parseMappedRows(rows: SheetRows, mapping: ColumnMapping, bank: Bank = "UNKNOWN"): ParseResult {
  const transactions: NormalizedTransaction[] = []; let skipped = 0;
  for (let index = mapping.headerRow + 1; index < rows.length; index++) {
    const row = rows[index]; if (!row || row.every(cell => !String(cell ?? "").trim())) continue;
    const date = parseStatementDate(row[mapping.date], mapping.dateOrder); const description = String(row[mapping.narration] ?? "").replace(/\s+/g, " ").trim();
    if (!date || !description || /^(?:total(?:\s+(?:debit|credit|withdrawal|deposit|transactions?))?|glossary|legend|summary|opening balance|closing balance)\s*[:.-]?\s*$/i.test(description)) { skipped++; continue; }
    const debit = mapping.debit === undefined ? undefined : amount(row[mapping.debit]); const credit = mapping.credit === undefined ? undefined : amount(row[mapping.credit]);
    const signed = mapping.amount === undefined ? undefined : amount(row[mapping.amount]);
    const direction = mapping.direction === undefined ? "" : String(row[mapping.direction] ?? "").trim().toUpperCase().replace(/[^A-Z]/g, "");
    let kind: "debit" | "credit"; let value: number;
    if ((debit ?? 0) !== 0 && (credit ?? 0) !== 0) { skipped++; continue; }
    if (debit) { kind = "debit"; value = Math.abs(debit); }
    else if (credit) { kind = "credit"; value = Math.abs(credit); }
    else if (signed) {
      if (mapping.direction !== undefined && !/^(DR|DEBIT|D|CR|CREDIT|C)$/.test(direction)) { skipped++; continue; }
      kind = mapping.direction !== undefined ? (/^(DR|DEBIT|D)$/.test(direction) ? "debit" : "credit") : signed < 0 ? "debit" : "credit"; value = Math.abs(signed);
    } else { skipped++; continue; }
    transactions.push({ id: `${bank}-${mapping.sheet}-${index + 1}`, bank, date, description, billingMonth: extractBillingMonth(description), amount: value, kind, balance: mapping.balance === undefined ? undefined : amount(row[mapping.balance]), reference: mapping.reference === undefined ? undefined : String(row[mapping.reference] ?? "").trim() || undefined, sourceRow: index + 1 });
  }
  const identity = extractBankIdentity(rows, mapping.headerRow);
  for (const item of transactions) Object.assign(item, identity);
  const warnings: ParseResult["warnings"] = [];
  if (!transactions.length) warnings.push({ code: "NO_TRANSACTIONS", message: "No valid transactions found for this mapping." });
  if (skipped) warnings.push({ code: "MALFORMED_ROW", message: `${skipped} non-transaction or invalid rows skipped.` });
  const continuity = balanceContinuityWarning(transactions); if (continuity) warnings.push(continuity);
  return { transactions, warnings, metadata: { bank, sourceSheet: mapping.sheet, importedAt: new Date().toISOString(), rowCount: transactions.length } };
}
/** Compare only adjacent rows when the export's chronological direction is clear. */
export function balanceContinuityWarning(transactions: NormalizedTransaction[]): ParseResult["warnings"][number] | undefined {
  let order = 0;
  for (let i = 1; i < transactions.length; i++) { const cmp = transactions[i].date.localeCompare(transactions[i - 1].date); if (cmp) { if (order && Math.sign(cmp) !== order) return undefined; order = Math.sign(cmp); } }
  if (!order) return undefined;
  let mismatches = 0;
  for (let i = 1; i < transactions.length; i++) {
    const older = order > 0 ? transactions[i - 1] : transactions[i]; const newer = order > 0 ? transactions[i] : transactions[i - 1];
    if (older.balance === undefined || newer.balance === undefined || !Number.isFinite(older.balance) || !Number.isFinite(newer.balance)) continue;
    const expected = older.balance + (newer.kind === "credit" ? newer.amount : -newer.amount);
    if (Math.abs(expected - newer.balance) > 0.02) mismatches++;
  }
  return mismatches ? { code: "BALANCE_MISMATCH", message: `Running balance differs on ${mismatches} adjacent row pair(s); check ordering, mapping and missing rows.` } : undefined;
}
/** Safe for diagnostics: column letters/counts only; never include cell contents. */
export function maskedLayoutSummary(rows: SheetRows, mapping: ColumnMapping): string {
  const col = (value?: number) => value === undefined ? "not mapped" : XLSX.utils.encode_col(value);
  const width = rows.reduce((max, row) => Math.max(max, row.length), 0);
  return `Sheet ${mapping.sheet ? "selected" : "unknown"}; header row ${mapping.headerRow + 1}; ${width} columns; date ${col(mapping.date)}, narration ${col(mapping.narration)}, debit ${col(mapping.debit)}, credit ${col(mapping.credit)}, amount ${col(mapping.amount)}, direction ${col(mapping.direction)}, balance ${col(mapping.balance)}.`;
}
