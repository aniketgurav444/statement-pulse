import { accountGroupKey } from "./accountBalances";
import type { Bank, NormalizedTransaction } from "../types/transaction";

export interface SessionAccountOption { value: string; label: string; group?: string; }

const bankNames: Partial<Record<Bank, string>> = {
  SBI: "SBI", ICICI: "ICICI", HDFC: "HDFC", SARASWAT: "Saraswat",
  AXIS: "Axis Bank", KOTAK: "Kotak Mahindra Bank", PNB: "Punjab National Bank",
  BOB: "Bank of Baroda", CANARA: "Canara Bank", INDUSIND: "IndusInd Bank",
  YES: "Yes Bank", FEDERAL: "Federal Bank", IDFC: "IDFC FIRST Bank", IDBI: "IDBI Bank",
  CSB: "CSB Bank", SVC: "SVC Bank", UNKNOWN: "Other / mapped",
};

/** One choice per identified account or unidentified statement, including
 * rows without file metadata (such as the synthetic demo). */
export function sessionAccountOptions(rows: NormalizedTransaction[]): SessionAccountOption[] {
  const registry = new Map<string, NormalizedTransaction>();
  for (const row of rows) {
    const key = accountGroupKey(row);
    const previous = registry.get(key);
    if (!previous || (!previous.sourceAccountSuffix && row.sourceAccountSuffix)) registry.set(key, row);
  }
  const suffixCounts = new Map<string, number>();
  for (const row of registry.values()) {
    if (/^\d{4}$/.test(row.sourceAccountSuffix ?? "")) {
      const id = `${row.bank}|${row.sourceAccountSuffix}`;
      suffixCounts.set(id, (suffixCounts.get(id) ?? 0) + 1);
    }
  }
  const counts = new Map<Bank, number>();
  const options: SessionAccountOption[] = [{ value: "ALL", label: "All Accounts" }];
  for (const [key, row] of registry) {
    const number = (counts.get(row.bank) ?? 0) + 1;
    counts.set(row.bank, number);
    const group = bankNames[row.bank] ?? row.bank;
    const name = row.sourceBankName || group;
    const suffix = /^\d{4}$/.test(row.sourceAccountSuffix ?? "") ? row.sourceAccountSuffix : undefined;
    const fallback = `${row.sourceAccountKey ? "account" : "statement"} ${number}`;
    const detail = suffix ? `••${suffix}${(suffixCounts.get(`${row.bank}|${suffix}`) ?? 0) > 1 ? ` (${fallback})` : ""}` : fallback;
    options.push({ value: `account:${key}`, label: `${name} · ${detail}`, group });
  }
  return options;
}

export function groupSessionAccountOptions(options: SessionAccountOption[]) {
  const groups = new Map<string, SessionAccountOption[]>();
  const seen = new Set<string>();
  let all: SessionAccountOption | undefined;
  for (const option of options) {
    if (seen.has(option.value)) continue;
    seen.add(option.value);
    if (option.value === "ALL") { all = option; continue; }
    const group = option.group ?? "Other / mapped";
    const entries = groups.get(group) ?? [];
    entries.push(option);
    groups.set(group, entries);
  }
  return { all, groups: [...groups].map(([label, entries]) => ({ label, options: entries })) };
}

export function sessionAccountLabel(row: NormalizedTransaction, options: SessionAccountOption[]): string {
  const value = `account:${accountGroupKey(row)}`;
  return options.find(option => option.value === value)?.label ?? (bankNames[row.bank] ?? row.bank);
}
