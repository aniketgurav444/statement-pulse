import defaults from "../config/rates.json";
import type { SavingType } from "./goals";

export type RateScenario = "conservative" | "base" | "stretch";
export type RateBucket = "fd" | "rd" | "debt_mf";
export interface RateConfig { version: 1; asOf: string; description: string; annualPercent: Record<RateBucket, Record<RateScenario, number>>; taxDragPercent: number; inflationPercent: number; }
export const rateStorageKey = "moneyupload-rate-assumptions-v1";
const legacyRateStorageKeys = ["moneytrace-rate-assumptions-v1", "statement-pulse-rate-assumptions-v1"];
export const defaultRates: RateConfig = defaults as RateConfig;
const buckets: RateBucket[] = ["fd", "rd", "debt_mf"];
const scenarios: RateScenario[] = ["conservative", "base", "stretch"];
const validPercent = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100;
export function validateRateConfig(input: unknown): RateConfig | undefined {
  if (!input || typeof input !== "object") return undefined;
  const data = input as Record<string, unknown>;
  if (data.version !== 1 || typeof data.asOf !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(data.asOf)) return undefined;
  const parsed = new Date(`${data.asOf}T00:00:00Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== data.asOf || typeof data.description !== "string" || data.description.length > 250 || !validPercent(data.taxDragPercent) || !validPercent(data.inflationPercent)) return undefined;
  if (!data.annualPercent || typeof data.annualPercent !== "object") return undefined;
  const values = data.annualPercent as Record<string, unknown>;
  const annualPercent = {} as RateConfig["annualPercent"];
  for (const bucket of buckets) {
    if (!values[bucket] || typeof values[bucket] !== "object") return undefined;
    const inputRates = values[bucket] as Record<string, unknown>;
    if (!scenarios.every(scenario => validPercent(inputRates[scenario]))) return undefined;
    annualPercent[bucket] = { conservative: inputRates.conservative as number, base: inputRates.base as number, stretch: inputRates.stretch as number };
  }
  // Whitelist fields so imported files cannot persist unrelated information.
  return { version: 1, asOf: data.asOf, description: data.description, annualPercent, taxDragPercent: data.taxDragPercent as number, inflationPercent: data.inflationPercent as number };
}
type RateStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export function loadRates(storage: RateStorage): RateConfig {
  try { const value = storage.getItem(rateStorageKey) ?? legacyRateStorageKeys.map(key => storage.getItem(key)).find(item => item !== null); return value ? validateRateConfig(JSON.parse(value)) ?? defaultRates : defaultRates; } catch { return defaultRates; }
}
export function saveRates(storage: RateStorage, value: unknown): RateConfig {
  const config = validateRateConfig(value); if (!config) throw new Error("Invalid rate configuration. Check version, dates and percentage values (0–100).");
  storage.setItem(rateStorageKey, JSON.stringify(config)); return config;
}
export function clearRates(storage: RateStorage): void { storage.removeItem(rateStorageKey); legacyRateStorageKeys.forEach(key => storage.removeItem(key)); }
export function rateFor(config: RateConfig, type: SavingType, scenario: RateScenario): number { return config.annualPercent[type === "fd" || type === "rd" ? type : "debt_mf"][scenario]; }

/** End-of-month contributions; nominal annual effective rates, optionally
 * reduced by a tax-on-returns assumption and converted to real terms. */
export function projectMonthlyGoal(input: { target: number; saved: number; months: number; annualPercent: number; taxDragPercent?: number; inflationPercent?: number; monthlyContribution?: number }) {
  const { target, saved, months, annualPercent } = input;
  if (![target, saved, months, annualPercent, input.taxDragPercent ?? 0, input.inflationPercent ?? 0].every(Number.isFinite) || target < 0 || saved < 0 || annualPercent < 0 || annualPercent > 100 || !Number.isInteger(months) || months <= 0 || months > 1200 || (input.taxDragPercent ?? 0) < 0 || (input.taxDragPercent ?? 0) > 100 || (input.inflationPercent ?? 0) < 0 || (input.inflationPercent ?? 0) > 100 || (input.monthlyContribution !== undefined && (!Number.isFinite(input.monthlyContribution) || input.monthlyContribution < 0))) return null;
  const nominal = annualPercent / 100 * (1 - (input.taxDragPercent ?? 0) / 100);
  const real = (1 + nominal) / (1 + (input.inflationPercent ?? 0) / 100) - 1;
  const monthlyRate = Math.pow(1 + real, 1 / 12) - 1;
  const growth = Math.pow(1 + monthlyRate, months);
  const annuityFactor = Math.abs(monthlyRate) < 1e-10 ? months : Math.expm1(months * Math.log1p(monthlyRate)) / monthlyRate;
  const requiredMonthly = Math.max(0, (target - saved * growth) / annuityFactor);
  const contribution = input.monthlyContribution ?? Math.max(0, target - saved) / months;
  const projectedCorpus = saved * growth + contribution * annuityFactor;
  if (![requiredMonthly, projectedCorpus].every(Number.isFinite)) return null;
  return { requiredMonthly, projectedCorpus, monthlyContribution: contribution, effectiveAnnualPercent: real * 100 };
}

/** Complete monthly intervals from the later of today and the goal start. */
export function monthsUntilGoal(start: string, end: string, now: string): number {
  const date = (value: string) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined; const parsed = new Date(`${value}T00:00:00Z`); return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value ? parsed : undefined; };
  const begin = date(start), finish = date(end), current = date(now);
  if (!begin || !finish || !current || finish < begin || finish <= current) return 0;
  const from = begin > current ? begin : current;
  const months = (finish.getUTCFullYear() - from.getUTCFullYear()) * 12 + finish.getUTCMonth() - from.getUTCMonth() - (finish.getUTCDate() < from.getUTCDate() ? 1 : 0);
  return Math.max(0, months);
}
