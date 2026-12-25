import { describe, expect, it } from "vitest";
import * as XLSX from "xlsx";
import { goalColumns, goalProgress, matchedGoalTransactions, parseGoalWorkbook, validateGoal } from "./goals";
import type { NormalizedTransaction } from "../types/transaction";

const values = ["Emergency fund", "2026-01-01", "2026-04-01", 12000, "fd", "monthly", "", 2000, "GOAL-123"];
const workbookBytes = (type: "csv" | "xlsx") => { const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([[...goalColumns], values, ["Bad row", "bad", "2026-04-01", -1, "fd", "monthly", "", 0, ""]]), "Goals"); return XLSX.write(book, { type: "array", bookType: type }) as Uint8Array; };
describe("goal planner", () => {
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
