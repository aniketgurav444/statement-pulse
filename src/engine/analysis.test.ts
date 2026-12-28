import { describe, expect, it } from "vitest";
import { categorize, deduplicateSelfTransfers, detectEarlyMonthIncome, detectRecurringMandates, extractBillingMonth, filterBreakdownRange, filterCategoryBreakdown, projectMandates, taxTags } from "./analysis";
import type { NormalizedTransaction } from "../types/transaction";

const tx = (id: string, bank: NormalizedTransaction["bank"], date: string, kind: NormalizedTransaction["kind"], amount: number, description: string, balance?: number): NormalizedTransaction => ({ id, bank, date, kind, amount, description, sourceRow: 1, balance });

describe("local analysis engine", () => {
  it("filters KPI rows by account and inclusive custom dates", () => {
    const rows = [tx("a", "SBI", "2026-12-10", "debit", 500, "ATM CASH WDL"), tx("b", "HDFC", "2026-12-11", "credit", 900, "SALARY"), tx("c", "SBI", "2026-12-12", "credit", 800, "SALARY")];
    expect(filterBreakdownRange(rows, { range: "custom", now: "2026-12-20", start: "2026-12-10", end: "2026-12-11", bank: "SBI" }).map(row => row.id)).toEqual(["a"]);
  });
  it("recognizes bill notes and preserves ATM withdrawals as outflow", () => {
    expect(extractBillingMonth("UPI to person dec wifi")).toBe("December");
    expect(categorize(tx("w", "SBI", "2026-12-01", "debit", 500, "UPI person dec wifi")).category).toBe("Bills");
    const atm = tx("a", "SBI", "2026-12-01", "debit", 500, "ATM CASH WDL UPI");
    expect(categorize(atm).category).toBe("ATM Cash Withdrawals");
    expect(deduplicateSelfTransfers([atm, tx("b", "ICICI", "2026-12-01", "credit", 500, "UPI TRANSFER")]).matches).toHaveLength(0);
  });
  it("deduplicates cross-bank UPI hops with date buckets", () => {
    const output = deduplicateSelfTransfers([tx("out", "SBI", "2025-05-02", "debit", 5000, "UPI SELF TRANSFER"), tx("in", "ICICI", "2025-05-03", "credit", 5000, "UPI/SELF/TRANSFER")]);
    expect(output.matches).toHaveLength(1); expect(output.excludedTransactionIds).toEqual(new Set(["out", "in"]));
  });
  it("classifies bills without treating EMI as a bill, and flags investment refunds", () => {
    expect(categorize(tx("b", "HDFC", "2025-05-02", "debit", 500, "ELECTRICITY BILL")).category).toBe("Bills");
    expect(categorize(tx("e", "HDFC", "2025-05-02", "debit", 500, "NACH EMI")).category).toBe("Fund Transfers & Withdrawals");
    expect(categorize(tx("r", "ICICI", "2025-05-03", "credit", 100, "NPS REFUND")).isRefundOrReversal).toBe(true);
  });
  it("detects early salary but excludes loan and UPI credits", () => {
    const values = [tx("s", "SBI", "2025-05-01", "credit", 80000, "SALARY ACME"), tx("l", "SBI", "2025-05-02", "credit", 80000, "LOAN CREDIT"), tx("u", "ICICI", "2025-05-03", "credit", 5000, "UPI TRANSFER")];
    expect(detectEarlyMonthIncome(values).map(item => item.id)).toEqual(["s"]);
  });
  it("clusters recurring NACH payments and projects the next 30/60/90-day dates", () => {
    const recurring = detectRecurringMandates([tx("m1", "SBI", "2025-04-05", "debit", 12000, "NACH EMI HOME LOAN"), tx("m2", "SBI", "2025-05-05", "debit", 12000, "NACH EMI HOME LOAN")]);
    const projected = projectMandates(recurring, "2025-05-06", 90, 10000);
    expect(projected.dues.map(item => item.dueDate)).toEqual(["2025-06-05", "2025-07-05"]);
    expect(projected.alerts).toHaveLength(2);
  });
  it("detects recurring finance and insurance mandates while excluding one-off noise", () => {
    const values = [
      tx("l1", "HDFC", "2026-10-03", "debit", 30000, "NACH L&T FINANCE HOME LOAN"),
      tx("l2", "HDFC", "2026-11-03", "debit", 30000, "NACH L&T FINANCE HOME LOAN"),
      tx("i1", "SBI", "2026-10-12", "debit", 1000, "CMP MANDATE ICICI PRUDENTIAL HIS"),
      tx("i2", "SBI", "2026-11-12", "debit", 1000, "CMP MANDATE ICICI PRUDENTIAL HIS"),
      tx("i3", "SBI", "2026-11-13", "debit", 1000, "CMP MANDATE ICICI PRUDENTIAL HIS"),
      tx("n1", "SBI", "2026-11-14", "debit", 50, "UPI SMALL SHOP"),
      tx("n2", "SBI", "2026-11-15", "debit", 59, "UPI OTHER SHOP"),
      tx("n3", "SBI", "2026-11-16", "debit", 590, "ONE OFF PAYMENT"),
    ];
    const result = detectRecurringMandates(values);
    expect(result.map(item => item.description)).toEqual(["NACH L&T FINANCE HOME LOAN", "CMP MANDATE ICICI PRUDENTIAL HIS"]);
    expect(result[1].sourceIds).toHaveLength(2);
    expect(projectMandates(result, "2026-11-20", 30).dues.map(due => due.amount)).toEqual([30000, 1000]);
  });
  it("limits an upcoming schedule to its 1-month projection window", () => {
    const mandates = [{ description: "EMI", amount: 1000, dayOfMonth: 14, sourceIds: ["e"] }];
    expect(projectMandates(mandates, "2027-01-15", 30).dues.map(due => due.dueDate)).toEqual(["2027-02-14"]);
  });
  it("separates recurring savings from obligations and keeps different accounts distinct", () => {
    const values = [
      { ...tx("a1", "HDFC", "2026-10-03", "debit", 5000, "FD THROUGH MOBILE"), sourceAccountKey: "one" },
      { ...tx("a2", "HDFC", "2026-11-03", "debit", 5000, "FD THROUGH MOBILE"), sourceAccountKey: "one" },
      { ...tx("b1", "HDFC", "2026-10-03", "debit", 5000, "FD THROUGH MOBILE"), sourceAccountKey: "two" },
      { ...tx("b2", "HDFC", "2026-11-03", "debit", 5000, "FD THROUGH MOBILE"), sourceAccountKey: "two" },
    ];
    expect(detectRecurringMandates(values)).toHaveLength(0);
    const savings = detectRecurringMandates(values, "savings");
    expect(savings).toHaveLength(2);
    expect(projectMandates(savings, "2026-11-20", 30).dues).toHaveLength(2);
  });
  it("filters category breakdowns by range and selected account", () => {
    const records = [tx("a", "SBI", "2026-12-18", "debit", 300, "SWIGGY FOOD"), tx("b", "HDFC", "2026-12-16", "debit", 400, "SWIGGY FOOD"), tx("c", "SBI", "2026-11-01", "debit", 500, "SWIGGY FOOD")];
    const output = filterCategoryBreakdown(records, { category: "Food & Dining", range: "week", now: "2026-12-20", bank: "SBI" });
    expect(output.map(item => item.id)).toEqual(["a"]);
    expect(filterCategoryBreakdown(records, { category: "Food & Dining", range: "custom", now: "2026-12-20", start: "2026-12-15", end: "2026-12-18", bank: "ALL" })).toHaveLength(2);
  });
  it("never renders ₹0 or NaN EMI projections and uses the median positive mandate amount", () => {
    const recurring = detectRecurringMandates([
      tx("a", "SBI", "2026-10-14", "debit", 0, "NACH EMI CAR LOAN"),
      tx("b", "SBI", "2026-11-14", "debit", 9000, "NACH EMI CAR LOAN"),
      tx("c", "SBI", "2026-12-14", "debit", 11000, "NACH EMI CAR LOAN"),
      tx("d", "SBI", "2026-12-14", "debit", Number.NaN, "NACH EMI CAR LOAN")
    ]);
    const projected = projectMandates([...recurring, { description: "broken", amount: 0, dayOfMonth: 14, sourceIds: [] }], "2026-12-15", 90);
    expect(recurring[0].amount).toBe(10000);
    expect(projected.dues).toHaveLength(3);
    expect(projected.dues.every(due => Number.isFinite(due.amount) && due.amount > 0)).toBe(true);
  });
  it("marks tax-relevant records as proof-required", () => {
    expect(taxTags(tx("n", "ICICI", "2025-05-04", "debit", 1000, "NPS CONTRIBUTION"))).toEqual([{ label: "NPS", status: "Verify with CA / Needs Proof" }]);
    expect(taxTags(tx("x", "HDFC", "2025-05-04", "debit", 1000, "HOSPITAL MEDICAL CLAIM"))).toHaveLength(1);
  });
});
