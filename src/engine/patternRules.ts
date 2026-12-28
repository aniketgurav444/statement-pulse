import { categories, classifyTransaction, extractNarrationFields } from "./classifier";
import type { Category, NormalizedTransaction } from "../types/transaction";

/** Patterns are literal, case-insensitive substrings, never executable regex. */
export interface PatternRule { pattern: string; category: Category; }
export function validatePatternRules(value: unknown): { rules: PatternRule[]; errors: string[] } {
  if (!Array.isArray(value)) return { rules: [], errors: ["Expected a JSON array of rules."] };
  const rules: PatternRule[] = []; const errors: string[] = [];
  value.forEach((item: unknown, index) => {
    if (!item || typeof item !== "object") { errors.push(`Rule ${index + 1}: expected an object.`); return; }
    const { pattern, category } = item as Record<string, unknown>;
    if (typeof pattern !== "string" || !pattern.trim() || pattern.trim().length > 120 || typeof category !== "string" || !categories.includes(category as Category)) { errors.push(`Rule ${index + 1}: provide a non-empty pattern and an allowed category.`); return; }
    rules.push({ pattern: pattern.trim(), category: category as Category });
  });
  return { rules, errors };
}
export function fallbackPayee(description: string): string | undefined {
  const fields = extractNarrationFields(description);
  const segments = description.replace(/\b\d{12}\b/g, " ").split(/[\/|]/).map(segment => segment.trim());
  const maskedVpaPayee = description.match(/(?:\*{2,}|x{2,})([a-z][a-z0-9._-]{2,})@[a-z0-9.-]+/i)?.[1];
  const candidate = fields.merchant ?? segments.find(segment => /[a-z]/i.test(segment) && !/@/.test(segment) && !/^(?:upi|dr|cr|nach|ach|mandate|autopay|payu|gpay|phonepe|paytm)$/i.test(segment)) ?? maskedVpaPayee;
  const payee = candidate?.replace(/\b\d{12}\b/g, " ").replace(/[\*xX]{2,}[^\s/|]*@[^\s/|]+/g, " ").replace(/\b(?:rrn|utr)\s*[:#-]?\s*\S+/gi, " ").replace(/[^a-zA-Z0-9 &.-]+/g, " ").replace(/\s+/g, " ").trim();
  return payee && /[a-z]/i.test(payee) ? payee.toLowerCase() : undefined;
}
/** Returns a derived session view; never changes the source narration or row. */
export function enrichTransaction(transaction: NormalizedTransaction, rules: PatternRule[]): NormalizedTransaction {
  const rule = !transaction.category ? rules.find(item => transaction.description.toLowerCase().includes(item.pattern.toLowerCase())) : undefined;
  const enriched: NormalizedTransaction = rule ? { ...transaction, category: rule.category, categoryRule: rule.pattern } : transaction;
  const classification = classifyTransaction(enriched);
  if (classification.confidence !== "low" || rule || transaction.category) return enriched;
  const payee = fallbackPayee(transaction.description);
  return payee ? { ...enriched, tags: [...new Set([...(transaction.tags ?? []), `payee:${payee}`])] } : enriched;
}
