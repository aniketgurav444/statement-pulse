import { categories, classifyTransaction, redactForLocalClassifier, type TransactionClassifier } from "./classifier";
import type { Category, NormalizedTransaction } from "../types/transaction";

declare global { interface Window { moneyUploadLocalClassifier?: TransactionClassifier; moneyTraceLocalClassifier?: TransactionClassifier; statementPulseLocalClassifier?: TransactionClassifier; } }

/** Optional host-provided, browser-local adapter. No model, fetch, or endpoint is
 * bundled. An adapter receives only allowlisted redacted terms, never the row. */
export async function checkLocalTags(rows: NormalizedTransaction[], classifier: TransactionClassifier | undefined = window.moneyUploadLocalClassifier ?? window.moneyTraceLocalClassifier ?? window.statementPulseLocalClassifier): Promise<Map<string, { category: Category; reason?: string }>> {
  if (!classifier) throw new Error("No browser-local classifier adapter is installed. The deterministic rules remain active.");
  const suggestions = new Map<string, { category: Category; reason?: string }>();
  for (const row of rows) {
    if (row.category || classifyTransaction(row).confidence !== "low") continue;
    const redacted = redactForLocalClassifier(row.description);
    if (!redacted) continue;
    const suggestion = await classifier.classify(redacted);
    if (suggestion && categories.includes(suggestion.category)) suggestions.set(row.id, { category: suggestion.category });
  }
  return suggestions;
}

/** Only remove cache entries reserved for this optional adapter, never app data. */
export async function clearLocalModelCache(): Promise<number> {
  if (!("caches" in window)) return 0;
  const names = (await caches.keys()).filter(name => name.startsWith("moneyupload-local-ai-") || name.startsWith("moneytrace-local-ai-") || name.startsWith("statement-pulse-local-ai-"));
  const results = await Promise.all(names.map(name => caches.delete(name)));
  return results.filter(Boolean).length;
}
