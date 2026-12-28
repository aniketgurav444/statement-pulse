import * as XLSX from "xlsx";
import type { NormalizedTransaction } from "../types/transaction";

export const goalColumns = ["name", "start_date", "end_date", "total_goal_amount", "saving_type", "debit_type", "custom_interval_days", "current_saved_amount", "statement_ref_notes"] as const;
export type SavingType = "fd" | "rd" | "mf" | "fund" | "custom";
export type DebitType = "daily" | "weekly" | "monthly" | "quarterly" | "yearly" | "onetime" | "custom";
export interface Goal { id: string; name: string; start_date: string; end_date: string; total_goal_amount: number; saving_type: SavingType; debit_type: DebitType; custom_interval_days?: number; current_saved_amount: number; statement_ref_notes: string; }
export interface GoalImportError { row: number; message: string; }
const savingTypes = ["fd", "rd", "mf", "fund", "custom"];
const debitTypes = ["daily", "weekly", "monthly", "quarterly", "yearly", "onetime", "custom"];
const validDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
function isoDate(value: unknown): string {
  if (typeof value === "number") { const date = XLSX.SSF.parse_date_code(value); return date ? `${date.y}-${String(date.m).padStart(2, "0")}-${String(date.d).padStart(2, "0")}` : ""; }
  return String(value ?? "").trim();
}
export function validateGoal(input: Record<string, unknown>, id: string): { goal?: Goal; errors: string[] } {
  const name = String(input.name ?? "").trim(); const start_date = isoDate(input.start_date); const end_date = isoDate(input.end_date);
  const saving_type = String(input.saving_type ?? "").trim().toLowerCase() as SavingType;
  const debit_type = String(input.debit_type ?? "").trim().toLowerCase() as DebitType;
  const total = String(input.total_goal_amount ?? "").trim(); const saved = String(input.current_saved_amount ?? "").trim(); const interval = String(input.custom_interval_days ?? "").trim();
  const total_goal_amount = Number(total); const current_saved_amount = saved ? Number(saved) : 0; const custom_interval_days = interval ? Number(interval) : undefined;
  const errors: string[] = [];
  if (!name) errors.push("Name is required");
  if (!validDate(start_date) || !validDate(end_date)) errors.push("Dates must be valid YYYY-MM-DD dates");
  else if (end_date < start_date) errors.push("End date must be on or after start date");
  if (!total || !Number.isFinite(total_goal_amount) || total_goal_amount <= 0) errors.push("Goal amount must be positive");
  if (!Number.isFinite(current_saved_amount) || current_saved_amount < 0) errors.push("Saved amount must be non-negative");
  if (!savingTypes.includes(saving_type)) errors.push("Invalid saving type");
  if (!debitTypes.includes(debit_type)) errors.push("Invalid debit type");
  if (debit_type === "custom" && (!Number.isInteger(custom_interval_days) || custom_interval_days! <= 0)) errors.push("Custom interval must be a positive whole number of days");
  return errors.length ? { errors } : { errors, goal: { id, name, start_date, end_date, total_goal_amount, saving_type, debit_type, custom_interval_days, current_saved_amount, statement_ref_notes: String(input.statement_ref_notes ?? "").trim() } };
}
export function parseGoalWorkbook(bytes: ArrayBuffer | Uint8Array): { goals: Goal[]; errors: GoalImportError[] } {
  const book = XLSX.read(bytes, { type: "array" });
  const isComment = (row: unknown[]) => String(row.find(value => String(value ?? "").trim() !== "") ?? "").trim().startsWith("#");
  const isBlank = (row: unknown[]) => row.every(value => String(value ?? "").trim() === "");
  const sheets = book.SheetNames.filter(name => !/guide/i.test(name));
  const candidates = sheets.map(name => {
    const rows = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[name], { header: 1, defval: "", raw: true, blankrows: true });
    const headerIndex = rows.findIndex(row => !isBlank(row) && !isComment(row));
    const headers = (rows[headerIndex] ?? []).map(value => String(value).replace(/^\uFEFF/, "").trim().toLowerCase());
    return { name, rows, headerIndex, headers };
  });
  const match = (candidate: typeof candidates[number]) => goalColumns.every(column => candidate.headers.includes(column));
  const selected = candidates.find(candidate => candidate.name.toLowerCase() === "goals" && match(candidate)) ?? candidates.find(match) ?? candidates.find(candidate => candidate.name.toLowerCase() === "goals") ?? candidates[0];
  if (!selected) return { goals: [], errors: [{ row: 1, message: "No goals sheet found" }] };
  const { rows, headerIndex, headers } = selected;
  const missing = goalColumns.filter(column => !headers.includes(column));
  if (missing.length) return { goals: [], errors: [{ row: Math.max(1, headerIndex + 1), message: `Missing columns: ${missing.join(", ")}` }] };
  const goals: Goal[] = []; const errors: GoalImportError[] = [];
  rows.slice(headerIndex + 1).forEach((row, index) => {
    if (isBlank(row) || isComment(row)) return;
    const values = Object.fromEntries(goalColumns.map(column => [column, row[headers.indexOf(column)]]));
    const result = validateGoal(values, `import-${Date.now()}-${index}`);
    if (result.goal) goals.push(result.goal); else errors.push({ row: headerIndex + index + 2, message: result.errors.join("; ") });
  });
  return { goals, errors };
}
export function goalTemplate(format: "csv" | "xlsx", goals: Goal[] = []): Blob {
  // Text beginning with a formula marker is escaped for safe opening in spreadsheet apps.
  const safe = (value: unknown) => typeof value === "string" && /^[\s]*[=+@\-]/.test(value) ? `'${value}` : value ?? "";
  const examples = format === "xlsx" && goals.length === 0 ? [
    ["# SAMPLE — replace this name to import", "2027-01-01", "2027-12-31", 120000, "FD", "monthly", "", 10000, "HOME-FUND"],
    ["# SAMPLE — replace this name to import", "2027-01-01", "2027-06-30", 30000, "CUSTOM", "custom", 14, 0, "SAVINGS-123"],
  ] : [];
  const rows = [[...goalColumns], ...examples, ...goals.map(goal => goalColumns.map(column => safe(goal[column])))];
  const workbook = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Goals");
  if (format === "csv") return new Blob([XLSX.utils.sheet_to_csv(workbook.Sheets.Goals)], { type: "text/csv;charset=utf-8" });
  const guide = [
    ["Column", "Required?", "Allowed values / instructions"],
    ["name", "Required", "Goal name. Rows starting with # are ignored; replace sample names to import them."],
    ["start_date", "Required", "ISO date YYYY-MM-DD (e.g. 2027-01-01)."],
    ["end_date", "Required", "ISO date YYYY-MM-DD; on or after start_date."],
    ["total_goal_amount", "Required", "Positive number; no currency symbol or thousands separators."],
    ["saving_type", "Required", "FD, RD, MF, FUND, CUSTOM (case-insensitive)."],
    ["debit_type", "Required", "daily, weekly, monthly, quarterly, yearly, onetime, custom (case-insensitive)."],
    ["custom_interval_days", "Required for custom cadence", "Positive whole number of days when debit_type is custom; otherwise leave blank."],
    ["current_saved_amount", "Optional", "Non-negative number; blank means zero."],
    ["statement_ref_notes", "Optional", "Case-insensitive substring to match statement narrations or references, e.g. HOME-FUND or RD-123."],
  ];
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(guide), "Guide_Allowed_Values");
  return new Blob([XLSX.write(workbook, { type: "array", bookType: "xlsx" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
export function matchedGoalTransactions(goal: Goal, transactions: NormalizedTransaction[]): NormalizedTransaction[] {
  const needle = goal.statement_ref_notes.trim().toLowerCase();
  if (!needle) return [];
  return transactions.filter(t => t.kind === "debit" && t.date >= goal.start_date && t.date <= goal.end_date && `${t.description} ${t.reference ?? ""}`.toLowerCase().includes(needle));
}
export function goalProgress(goal: Goal, transactions: NormalizedTransaction[], now: string) {
  const matches = matchedGoalTransactions(goal, transactions); const matched = matches.reduce((sum, item) => sum + item.amount, 0);
  // Manual saved amount is a total-to-date, not an additional contribution.
  const saved = Math.max(goal.current_saved_amount, matched); const remaining = Math.max(0, goal.total_goal_amount - saved);
  if (!validDate(now) || !validDate(goal.start_date) || !validDate(goal.end_date) || goal.end_date < goal.start_date || now > goal.end_date) return { matches, matched, saved, remaining, periods: 0, contribution: null };
  const start = new Date(`${goal.start_date}T00:00:00Z`); const end = new Date(`${goal.end_date}T00:00:00Z`); const from = Math.max(start.getTime(), Date.parse(`${now}T00:00:00Z`));
  let periods = 0;
  if (goal.debit_type === "onetime") periods = end.getTime() >= from ? 1 : 0;
  else if (["daily", "weekly", "custom"].includes(goal.debit_type)) {
    const step = (goal.debit_type === "daily" ? 1 : goal.debit_type === "weekly" ? 7 : goal.custom_interval_days ?? 0) * 86400000;
    if (step > 0) { const first = Math.max(0, Math.ceil((from - start.getTime()) / step)); const last = Math.floor((end.getTime() - start.getTime()) / step); periods = Math.max(0, last - first + 1); }
  } else {
    const step = goal.debit_type === "monthly" ? 1 : goal.debit_type === "quarterly" ? 3 : 12;
    const firstMonth = (new Date(from).getUTCFullYear() - start.getUTCFullYear()) * 12 + new Date(from).getUTCMonth() - start.getUTCMonth();
    let index = Math.max(0, Math.floor(firstMonth / step));
    for (;; index++) { const month = start.getUTCMonth() + index * step; const first = new Date(Date.UTC(start.getUTCFullYear(), month, 1)); const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate(); const date = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(start.getUTCDate(), lastDay)); if (date > end.getTime()) break; if (date >= from) periods++; }
  }
  return { matches, matched, saved, remaining, periods, contribution: periods ? remaining / periods : null };
}
