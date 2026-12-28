import { describe, expect, it } from "vitest";
import { currentBalance, matchesAccount, possibleOverlap } from "./accountBalances";
import { selectDashboardTransactions } from "../dashboardDefaults";
import type { NormalizedTransaction } from "../types/transaction";

const row = (id: string, bank: NormalizedTransaction["bank"], account: string | undefined, file: string, date: string, balance?: number, sourceRow = 1): NormalizedTransaction => ({ id, bank, sourceAccountKey: account, sourceFileId: file, sourceFileName: file, sourceHasBalance: balance !== undefined, date, balance, sourceRow, description: "Synthetic", kind: "credit", amount: 100 });

describe("account balances and overlap checks", () => {
  it("takes one latest balance per identified account across overlapping files", () => {
    const rows = [row("a", "SBI", "a", "one", "2026-01-01", 100), row("b", "SBI", "a", "two", "2026-02-01", 250), row("c", "HDFC", "b", "three", "2026-02-02", 300)];
    expect(currentBalance(rows, rows)).toMatchObject({ total: 550, groups: 2, ambiguous: false });
    expect(matchesAccount(rows[0], "account:SBI|account:a")).toBe(true);
    expect(matchesAccount(rows[2], "account:SBI|account:a")).toBe(false);
  });
  it("shows historical and missing-balance notices without inventing zero balances", () => {
    const rows = [row("a", "SBI", "a", "one", "2026-01-01", 100), row("b", "SBI", "a", "one", "2026-02-01", 250), row("c", "HDFC", "b", "missing", "2026-01-02")];
    const filtered = selectDashboardTransactions(rows, "ALL", "month", "2026-01-15");
    expect(currentBalance(rows, filtered)).toMatchObject({ total: 100, partial: true, historical: true, missingBalanceFiles: ["missing"] });
  });
  it("does not sum same-bank files when account identities are unknown", () => {
    const rows = [row("a", "SBI", undefined, "one", "2026-01-01", 100), row("b", "SBI", undefined, "two", "2026-01-02", 250)];
    expect(currentBalance(rows, rows)).toMatchObject({ total: null, ambiguous: true });
  });
  it("does not guess between conflicting same-day balances when ordering is unknown", () => {
    const rows = [row("a", "SBI", "a", "one", "2026-01-01", 100, 1), row("b", "SBI", "a", "one", "2026-01-01", 200, 2)];
    expect(currentBalance(rows, rows)).toMatchObject({ total: null, partial: true, missingBalanceFiles: ["Same-day balance order cannot be determined"] });
  });
  it("warns about overlapping ranges for an account while keeping distinct identified accounts separate", () => {
    const current = [row("a", "SBI", "a", "one", "2026-01-01"), row("b", "SBI", "a", "one", "2026-01-31")];
    expect(possibleOverlap(current, [row("c", "SBI", "a", "two", "2026-01-15")])).toBe(true);
    expect(possibleOverlap(current, [row("c", "SBI", "b", "two", "2026-01-15")])).toBe(false);
    expect(possibleOverlap(current, [row("c", "SBI", undefined, "two", "2026-01-15")])).toBe(true);
  });
});
