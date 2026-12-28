import type { Bank } from "./types/transaction";
export const defaultDashboardFilters: { account: "ALL" | Bank; timeframe: "30" | "month" | "all" } = { account: "ALL", timeframe: "all" };
