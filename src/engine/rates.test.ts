import { describe, expect, it } from "vitest";
import { defaultDashboardFilters, timeframeOptions } from "../dashboardDefaults";
import { clearRates, defaultRates, loadRates, monthsUntilGoal, projectMonthlyGoal, rateFor, rateStorageKey, saveRates, validateRateConfig } from "./rates";

describe("dashboard and goal rate assumptions", () => {
  it("initializes dashboard filters to all accounts and all time", () => {
    expect(defaultDashboardFilters).toEqual({ account: "ALL", timeframe: "all" });
    expect(timeframeOptions.map(option => option.value)).toEqual(["30", "month", "all"]);
  });
  it("computes zero-return monthly contributions and projected corpus", () => {
    const projection = projectMonthlyGoal({ target: 12000, saved: 0, months: 12, annualPercent: 0 });
    expect(projection?.requiredMonthly).toBeCloseTo(1000);
    expect(projection?.projectedCorpus).toBeCloseTo(12000);
    expect(projectMonthlyGoal({ target: 12000, saved: 0, months: 0, annualPercent: 6 })).toBeNull();
  });
  it("applies return, tax drag and inflation without inventing negative deposits", () => {
    const input = { target: 12000, saved: 1000, months: 12, annualPercent: 12 };
    const nominal = projectMonthlyGoal(input)!;
    const adjusted = projectMonthlyGoal({ ...input, taxDragPercent: 10, inflationPercent: 5 })!;
    expect(nominal.requiredMonthly).toBeLessThan((input.target - input.saved) / 12);
    expect(adjusted.requiredMonthly).toBeGreaterThan(nominal.requiredMonthly);
    expect(projectMonthlyGoal({ ...input, saved: 20000 })?.requiredMonthly).toBe(0);
    expect(monthsUntilGoal("2026-01-01", "2027-01-01", "2026-01-01")).toBe(12);
    expect(monthsUntilGoal("2026-01-01", "2026-01-01", "2026-01-02")).toBe(0);
    expect(rateFor(defaultRates, "mf", "base")).toBe(defaultRates.annualPercent.debt_mf.base);
  });
  it("persists only validated assumptions, reloads them, and restores defaults", () => {
    const storage = new Map<string, string>();
    const adapter = { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); }, removeItem: (key: string) => { storage.delete(key); } };
    const override = { ...defaultRates, asOf: "2026-12-28", privateTransaction: "not saved", annualPercent: { ...defaultRates.annualPercent, fd: { ...defaultRates.annualPercent.fd, base: 8 } } };
    saveRates(adapter, override);
    expect(loadRates(adapter).annualPercent.fd.base).toBe(8);
    expect(storage.get(rateStorageKey)).not.toContain("privateTransaction");
    expect(validateRateConfig({ ...override, taxDragPercent: 200 })).toBeUndefined();
    expect(() => saveRates(adapter, { ...override, version: 2 })).toThrow();
    clearRates(adapter);
    expect(loadRates(adapter)).toEqual(defaultRates);
  });
  it("preserves former saved assumptions and clears them when reset", () => {
    const storage = new Map<string, string>([["statement-pulse-rate-assumptions-v1", JSON.stringify({ ...defaultRates, asOf: "2026-12-28" })]]);
    const adapter = { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); }, removeItem: (key: string) => { storage.delete(key); } };
    expect(loadRates(adapter).asOf).toBe("2026-12-28");
    saveRates(adapter, { ...defaultRates, asOf: "2027-01-01" });
    expect(loadRates(adapter).asOf).toBe("2027-01-01");
    clearRates(adapter);
    expect(loadRates(adapter)).toEqual(defaultRates);
  });
  it("loads and clears MoneyTrace rate assumptions after the rename", () => {
    const storage = new Map<string, string>([["moneytrace-rate-assumptions-v1", JSON.stringify({ ...defaultRates, asOf: "2026-12-28" })]]);
    const adapter = { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { storage.set(key, value); }, removeItem: (key: string) => { storage.delete(key); } };
    expect(loadRates(adapter).asOf).toBe("2026-12-28");
    clearRates(adapter);
    expect(loadRates(adapter)).toEqual(defaultRates);
  });
});
