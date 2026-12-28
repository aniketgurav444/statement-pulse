import type { NormalizedTransaction } from "../types/transaction";

/** Identified accounts can span files. Unidentified files remain separate and
 * must not be silently assumed to represent distinct bank accounts. */
export function accountGroupKey(row: NormalizedTransaction): string {
  const bank = row.bank === "UNKNOWN" ? `${row.bank}:${row.sourceBankName ?? "unidentified bank"}` : row.bank;
  return `${bank}|${row.sourceAccountKey ? `account:${row.sourceAccountKey}` : `file:${row.sourceFileId ?? "unidentified"}`}`;
}
export function matchesAccount(row: NormalizedTransaction, selection: string): boolean {
  return selection === "ALL" || (selection.startsWith("account:") ? accountGroupKey(row) === selection.slice(8) : row.bank === selection);
}
export interface AccountBalanceResult { total: number | null; partial: boolean; ambiguous: boolean; missingBalanceFiles: string[]; historical: boolean; groups: number; }
export function currentBalance(allRows: NormalizedTransaction[], selectedRows: NormalizedTransaction[]): AccountBalanceResult {
  const groups = new Map<string, NormalizedTransaction[]>(); const missing = new Set<string>();
  const latestByGroup = new Map<string, string>();
  const fileBounds = new Map<string, { first: NormalizedTransaction; last: NormalizedTransaction }>();
  for (const row of allRows) {
    const key = accountGroupKey(row), fileKey = `${key}\0${row.sourceFileId ?? ""}`;
    const bounds = fileBounds.get(fileKey); if (!bounds) fileBounds.set(fileKey, { first: row, last: row }); else { if (row.sourceRow < bounds.first.sourceRow) bounds.first = row; if (row.sourceRow > bounds.last.sourceRow) bounds.last = row; }
    if (row.balance !== undefined && Number.isFinite(row.balance) && row.date > (latestByGroup.get(key) ?? "")) latestByGroup.set(key, row.date);
  }
  for (const row of selectedRows) {
    const key = accountGroupKey(row); const group = groups.get(key) ?? []; group.push(row); groups.set(key, group);
    if (row.sourceHasBalance === false) missing.add(row.sourceFileName ?? "An imported statement");
  }
  const unknownByBank = new Map<string, Set<string>>(); const knownByBank = new Set<string>();
  for (const [key, rows] of groups) {
    const bank = rows[0].bank === "UNKNOWN" ? `${rows[0].bank}:${rows[0].sourceBankName ?? "unidentified bank"}` : rows[0].bank;
    if (rows[0].sourceAccountKey) knownByBank.add(bank);
    else { const values = unknownByBank.get(bank) ?? new Set<string>(); values.add(key); unknownByBank.set(bank, values); }
  }
  const ambiguous = [...unknownByBank].some(([bank, files]) => files.size > 1 || (files.size > 0 && knownByBank.has(bank)));
  let total = 0; let found = 0; let historical = false;
  for (const [key, rows] of groups) {
    const balances = rows.filter(row => row.balance !== undefined && Number.isFinite(row.balance));
    const latestDate = balances.reduce((max, row) => row.date > max ? row.date : max, "");
    const candidates = balances.filter(row => row.date === latestDate);
    if (!candidates.length) { missing.add(rows[0].sourceFileName ?? "An imported statement"); continue; }
    const sameDayValues = new Map<string, number>(); let unorderedSameDay = false;
    for (const row of candidates) { const file = row.sourceFileId ?? ""; const bounds = fileBounds.get(`${key}\0${file}`); const previous = sameDayValues.get(file); if (bounds && bounds.first.date === bounds.last.date && previous !== undefined && previous !== row.balance) unorderedSameDay = true; sameDayValues.set(file, row.balance!); }
    if (unorderedSameDay) { missing.add("Same-day balance order cannot be determined"); continue; }
    // Infer each export's row direction from dates; sourceRow breaks same-day ties.
    const candidate = candidates.reduce((best, row) => {
      if (row.sourceFileId !== best.sourceFileId) return best;
      const bounds = fileBounds.get(`${key}\0${row.sourceFileId ?? ""}`);
      const reverse = Boolean(bounds && bounds.first.date > bounds.last.date);
      return reverse ? row.sourceRow < best.sourceRow ? row : best : row.sourceRow > best.sourceRow ? row : best;
    });
    if (candidates.some(row => row.sourceFileId !== candidate.sourceFileId && row.balance !== candidate.balance)) { missing.add("Conflicting same-day balances"); continue; }
    total += candidate.balance!; found++;
    if ((latestByGroup.get(key) ?? "") > latestDate) historical = true;
  }
  return { total: found && !ambiguous ? total : null, partial: found < groups.size || missing.size > 0, ambiguous, missingBalanceFiles: [...missing], historical, groups: groups.size };
}
export function possibleOverlap(existing: NormalizedTransaction[], incoming: NormalizedTransaction[]): boolean {
  if (!incoming.length || !existing.length) return false;
  const groups = new Map<string, { min: string; max: string }>();
  const bankKey = (row: NormalizedTransaction) => row.bank === "UNKNOWN" ? `${row.bank}|${row.sourceBankName ?? "unknown"}` : row.bank;
  const key = (row: NormalizedTransaction) => `${bankKey(row)}|${row.sourceAccountKey ?? "unknown"}`;
  const anyBank = new Map<string, { min: string; max: string }>();
  const update = (map: Map<string, { min: string; max: string }>, id: string, date: string) => { const range = map.get(id); if (!range) map.set(id, { min: date, max: date }); else { if (date < range.min) range.min = date; if (date > range.max) range.max = date; } };
  for (const row of existing) { update(groups, key(row), row.date); update(anyBank, bankKey(row), row.date); }
  const incomingGroups = new Map<string, { min: string; max: string; bank: string; identified: boolean }>();
  for (const row of incoming) { const id = key(row), range = incomingGroups.get(id); if (!range) incomingGroups.set(id, { min: row.date, max: row.date, bank: bankKey(row), identified: Boolean(row.sourceAccountKey) }); else { if (row.date < range.min) range.min = row.date; if (row.date > range.max) range.max = row.date; } }
  const overlaps = (a: { min: string; max: string }, b?: { min: string; max: string }) => b !== undefined && a.min <= b.max && a.max >= b.min;
  return [...incomingGroups].some(([id, range]) => overlaps(range, groups.get(id)) || (range.identified ? overlaps(range, groups.get(`${range.bank}|unknown`)) : overlaps(range, anyBank.get(range.bank))));
}
