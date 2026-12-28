import type { FileImportResult } from "../importing/statements";

/** Deliberate whitelist: never serialize filenames, account keys, balances,
 * raw messages, metadata, or transaction values. */
export function redactedImportDiagnostics(statuses: FileImportResult[]) {
  const safeLayout = /^Sheet (?:selected|unknown); header row \d+; \d+ columns; date (?:[A-Z]+|not mapped), narration (?:[A-Z]+|not mapped), debit (?:[A-Z]+|not mapped), credit (?:[A-Z]+|not mapped), amount (?:[A-Z]+|not mapped), direction (?:[A-Z]+|not mapped), balance (?:[A-Z]+|not mapped)\.$/;
  return statuses.map(status => ({ profile: status.profileStatus ?? "unknown", state: status.tone, transactions: status.transactions.length, mappingPending: Boolean(status.pending), balanceWarning: /running balance differs/i.test(status.message), skippedRows: Number(status.message.match(/(\d+) non-transaction or invalid rows skipped/i)?.[1] ?? 0), maskedLayout: status.layout && safeLayout.test(status.layout) ? status.layout : null }));
}
