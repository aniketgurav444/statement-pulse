import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { goalColumns, goalProgress, goalTemplate, matchedGoalTransactions, parseGoalWorkbook, validateGoal } from "./goals";
import type { NormalizedTransaction } from "../types/transaction";

const values = ["Emergency fund", "2026-01-01", "2026-04-01", 12000, "fd", "monthly", "", 2000, "GOAL-123"];
const workbookBytes = (type: "csv" | "xlsx") => { const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([[...goalColumns], values, ["Bad row", "bad", "2026-04-01", -1, "fd", "monthly", "", 0, ""]]), "Goals"); return XLSX.write(book, { type: "array", bookType: type }) as Uint8Array; };
describe("goal planner", () => {
  it("exports a two-sheet XLSX with ignored sample rows and imports the Goals sheet", async () => {
    const bytes = await goalTemplate("xlsx").arrayBuffer();
    const workbook = XLSX.read(bytes, { type: "array" });
    expect(workbook.SheetNames).toEqual(["Goals", "Guide_Allowed_Values"]);
    const rows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets.Goals, { header: 1 });
    expect(rows[0]).toEqual([...goalColumns]);
    expect(String(rows[1][0])).toMatch(/^# SAMPLE/);
    expect(parseGoalWorkbook(bytes)).toEqual({ goals: [], errors: [] });
    XLSX.utils.sheet_add_aoa(workbook.Sheets.Goals, [values], { origin: -1 });
    workbook.SheetNames.reverse();
    const imported = parseGoalWorkbook(XLSX.write(workbook, { type: "array", bookType: "xlsx" }) as Uint8Array);
    expect(imported.goals).toHaveLength(1);
    expect(imported.errors).toEqual([]);
  });
  it("skips CSV comments and blank rows while preserving row numbers for invalid enums", () => {
    const csv = `# Allowed saving types: FD,RD\n\n${goalColumns.join(",")}\n# example ignored\n\nEmergency,2026-01-01,2026-04-01,12000,FD,monthly,,0,GOAL-123\nInvalid,2026-01-01,2026-04-01,1000,bonds,fortnightly,,0,\n`;
    const result = parseGoalWorkbook(new TextEncoder().encode(csv));
    expect(result.goals).toHaveLength(1);
    expect(result.goals[0].saving_type).toBe("fd");
    expect(result.errors).toEqual([{ row: 7, message: "Invalid saving type; Invalid debit type" }]);
  });
  it("finds a matching goals sheet after a guide or unrelated worksheet", () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["Column", "Description"]]), "Guide_Allowed_Values");
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([["other"]]), "Summary");
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([[...goalColumns], values]), "My Goals");
    expect(parseGoalWorkbook(XLSX.write(book, { type: "array", bookType: "xlsx" }) as Uint8Array).goals).toHaveLength(1);
  });
  it.each(["csv", "xlsx"] as const)("imports %s and reports invalid rows without losing valid goals", type => {
    const result = parseGoalWorkbook(workbookBytes(type)); expect(result.goals).toHaveLength(1); expect(result.errors).toHaveLength(1); expect(result.errors[0].row).toBe(3);
  });
  it("computes monthly, one-time, and custom contributions and guards past dates", () => {
    const goal = validateGoal(Object.fromEntries(goalColumns.map((key, i) => [key, values[i]])), "g").goal!;
    expect(goalProgress(goal, [], "2026-02-01")).toMatchObject({ periods: 3, remaining: 10000 });
    expect(goalProgress({ ...goal, debit_type: "onetime" }, [], "2026-02-01").periods).toBe(1);
    expect(goalProgress({ ...goal, debit_type: "custom", custom_interval_days: 10 }, [], "2026-01-01").periods).toBe(10);
    expect(goalProgress(goal, [], "2027-01-01").contribution).toBeNull();
  });
  it("matches debits by reference without adding the manual total twice", () => {
    const goal = validateGoal(Object.fromEntries(goalColumns.map((key, i) => [key, values[i]])), "g").goal!;
    const item: NormalizedTransaction = { id: "a", bank: "SBI", date: "2026-02-01", description: "Saving GOAL-123", kind: "debit", amount: 1500, sourceRow: 1 };
    expect(matchedGoalTransactions(goal, [item])).toEqual([item]);
    expect(goalProgress(goal, [item], "2026-02-01").saved).toBe(2000);
  });
});
