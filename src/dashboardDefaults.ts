import type { Bank } from "./types/transaction";
import type { NormalizedTransaction } from "./types/transaction";
import { matchesAccount } from "./engine/accountBalances";
export const defaultDashboardFilters: { account: "ALL" | Bank; timeframe: "30" | "month" | "all" } = { account: "ALL", timeframe: "all" };
export const timeframeOptions = [{ value: "30", label: "Last 30 Days" }, { value: "month", label: "This Month" }, { value: "all", label: "All Time" }] as const;
export function selectDashboardTransactions(rows: NormalizedTransaction[], account: string, timeframe: string, today: string): NormalizedTransaction[] {
  const previous = new Date(`${today}T00:00:00Z`); previous.setUTCDate(previous.getUTCDate() - 30);
  const cutoff = previous.toISOString().slice(0, 10);
  return rows.filter(item => matchesAccount(item, account) && (timeframe === "all" || timeframe === "30" && item.date >= cutoff || timeframe === "month" && item.date.slice(0, 7) === today.slice(0, 7)));
}
