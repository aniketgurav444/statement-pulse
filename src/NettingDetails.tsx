import { investmentSummary } from "./engine/investments";
import { accountGroupKey } from "./engine/accountBalances";
import { sessionAccountLabel, sessionAccountOptions, type SessionAccountOption } from "./engine/accountOptions";
import type { NormalizedTransaction } from "./types/transaction";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 });
export function nettingBySource(rows: NormalizedTransaction[], options: SessionAccountOption[] = sessionAccountOptions(rows)) {
  const banks = new Map<string, NormalizedTransaction[]>(); const accounts = new Map<string, NormalizedTransaction[]>(); const sources = new Map<string, NormalizedTransaction[]>();
  for (const row of rows) {
    const bank = banks.get(row.bank) ?? []; bank.push(row); banks.set(row.bank, bank);
    const accountKey = accountGroupKey(row); const account = accounts.get(accountKey) ?? []; account.push(row); accounts.set(accountKey, account);
    const key = `${accountKey}|${row.sourceFileId ?? "unknown"}`; const source = sources.get(key) ?? []; source.push(row); sources.set(key, source);
  }
  return { banks: [...banks].map(([bank, entries]) => ({ bank, label: options.find(option => option.value === bank)?.label ?? (bank === "UNKNOWN" ? "Other / mapped" : bank), summary: investmentSummary(entries) })), accounts: [...accounts.values()].map(entries => ({ bank: entries[0].bank, identified: Boolean(entries[0].sourceAccountKey), label: sessionAccountLabel(entries[0], options), summary: investmentSummary(entries) })), files: [...sources.values()].map(entries => ({ name: entries[0].sourceFileName ?? "Imported statement", bank: entries[0].bank, accountLabel: sessionAccountLabel(entries[0], options), summary: investmentSummary(entries) })) };
}
export default function NettingDetails({ rows, accountOptions }: { rows: NormalizedTransaction[]; accountOptions?: SessionAccountOption[] }) {
  const data = nettingBySource(rows, accountOptions);
  return <details className="netting-details"><summary>Inspect netting by bank, account and file</summary><p>Totals are netted per bank in the selected view. Account and file excess credits and refunds are shown before cross-file pooling; they are not proof of individual matches.</p>{data.banks.map(({ bank, label, summary }) => <div key={bank}><b>{label}</b>: earlier-deposit delta {money.format(summary.priorPeriodCredits)} · NPS/PF contributions {money.format(summary.retirementDebits)} · refunds {money.format(summary.retirementCredits)} · net {money.format(Math.max(0, summary.retirementDebits - summary.retirementCredits))}</div>)}<ul>{data.accounts.map((account, index) => <li key={index}>{account.label}: excess credits {money.format(account.summary.priorPeriodCredits)} · NPS/PF contributions {money.format(account.summary.retirementDebits)} · refunds {money.format(account.summary.retirementCredits)}</li>)}</ul><ul>{data.files.map((file, index) => <li key={index}>{file.name} ({file.accountLabel}) · FD/RD debits {money.format(file.summary.fdPrincipalDebits)} · principal credits {money.format(file.summary.fdPrincipalCredits)} · excess credits {money.format(file.summary.priorPeriodCredits)} · NPS/PF {money.format(file.summary.retirementDebits)} · refunds {money.format(file.summary.retirementCredits)}</li>)}</ul></details>;
}
