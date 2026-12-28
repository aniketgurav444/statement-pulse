import { accountGroupKey } from "./accountBalances";
import type { Bank, NormalizedTransaction } from "../types/transaction";

export interface SessionAccountOption { value: string; label: string; }

/** Keep bank-wide filters distinct from the individual accounts they include. */
export function groupSessionAccountOptions(options: SessionAccountOption[]) {
  const unique = [...new Map(options.map(option => [option.value, option])).values()];
  return {
    all: unique.find(option => option.value === "ALL"),
    banks: unique.filter(option => option.value !== "ALL" && !option.value.startsWith("account:")),
    accounts: unique.filter(option => option.value.startsWith("account:")),
  };
}

const bankNames: Partial<Record<Bank, string>> = {
  SBI: "SBI", ICICI: "ICICI", HDFC: "HDFC", SARASWAT: "Saraswat",
  AXIS: "Axis Bank", KOTAK: "Kotak Mahindra Bank", PNB: "Punjab National Bank",
  BOB: "Bank of Baroda", CANARA: "Canara Bank", INDUSIND: "IndusInd Bank",
  YES: "Yes Bank", FEDERAL: "Federal Bank", IDFC: "IDFC FIRST Bank", IDBI: "IDBI Bank",
  CSB: "CSB Bank", SVC: "SVC Bank", UNKNOWN: "Other / mapped",
};

/** Build choices from imported rows only; duplicate files for an identified
 * account share one option. Labels never include account numbers or keys. */
export function sessionAccountOptions(rows: NormalizedTransaction[]): SessionAccountOption[] {
  const banks = new Map<Bank, SessionAccountOption>();
  const accounts = new Map<string, SessionAccountOption>();
  const counts = new Map<Bank, number>();
  for (const row of rows) {
    if (!banks.has(row.bank)) banks.set(row.bank, { value: row.bank, label: bankNames[row.bank] ?? row.bank });
    if (!row.sourceFileId) continue;
    const key = accountGroupKey(row);
    if (accounts.has(key)) continue;
    const number = (counts.get(row.bank) ?? 0) + 1;
    counts.set(row.bank, number);
    const name = row.sourceBankName || bankNames[row.bank] || row.bank;
    accounts.set(key, { value: `account:${key}`, label: `${name} · ${row.sourceAccountKey ? `account ${number}` : `statement ${number}`}` });
  }
  return [{ value: "ALL", label: "All Accounts" }, ...banks.values(), ...accounts.values()];
}

export function sessionAccountLabel(row: NormalizedTransaction, options: SessionAccountOption[]): string {
  const value = `account:${accountGroupKey(row)}`;
  return options.find(option => option.value === value)?.label ?? options.find(option => option.value === row.bank)?.label ?? (row.bank === "UNKNOWN" ? "Other / mapped" : row.bank);
}
