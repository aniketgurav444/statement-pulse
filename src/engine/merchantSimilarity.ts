/** Strip payment wrappers and identifiers without changing the source narration. */
export function merchantCore(narration: string): string {
  return narration.toUpperCase()
    .replace(/\b[A-Z]{4}0[A-Z0-9]{6}\b/g, " ")
    .replace(/\b\d{1,4}[\/-]\d{1,2}[\/-]\d{1,4}\b/g, " ")
    .replace(/\b\d{1,2}[-/\s]?(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[-/\s]?\d{2,4}\b/g, " ")
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ")
    .replace(/(?:\*{2,}|X{3,})[A-Z0-9._-]*(?:@[A-Z0-9.-]+)?/g, " ")
    .replace(/\*/g, " WILDCARD ")
    .replace(/\b[A-Z0-9._-]+@[A-Z0-9.-]+\b/g, " ")
    .replace(/\b(?:RRN|UTR|REF(?:ERENCE)?|TXN|TRANSACTION\s*ID)\s*[:#/-]?\s*[A-Z0-9]{4,}\b/g, " ")
    .replace(/\b\d{4,}\b/g, " ")
    .replace(/\b(?:SI|NACH|ACH|ECS|UPI|AUTOPAY|IMPS|NEFT|RTGS|POS|BBPS|MANDATE|DATE|TIME|DEBIT|CREDIT|DR|CR|PAYMENT|PAYU|BULK)\b/g, " ")
    .replace(/([A-Z])\d+\b/g, "$1")
    .replace(/[^A-Z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}

function trigrams(value: string): Set<string> {
  const text = value.replace(/\s+/g, " "); const grams = new Set<string>();
  for (let i = 0; i + 3 <= text.length; i++) grams.add(text.slice(i, i + 3));
  return grams;
}
export function similarMerchantCores(a: string, b: string): boolean {
  if (a.length < 4 || b.length < 4) return false;
  if (a === b || a.includes(b) || b.includes(a)) return true;
  const wildcardMatch = (pattern: string, value: string) => {
    if (!pattern.includes("WILDCARD")) return false;
    const pieces = pattern.split("WILDCARD").map(part => part.replace(/\s+/g, "")).filter(Boolean);
    if (pieces.join("").length < 4) return false;
    const text = value.replace(/\s+/g, ""); let position = 0;
    for (const piece of pieces) { const index = text.indexOf(piece, position); if (index < 0) return false; position = index + piece.length; }
    return true;
  };
  if (wildcardMatch(a, b) || wildcardMatch(b, a)) return true;
  const tokensA = new Set(a.split(" ").filter(token => token.length > 2)); const tokensB = new Set(b.split(" ").filter(token => token.length > 2));
  const shared = [...tokensA].filter(token => tokensB.has(token)).length;
  const tokenScore = tokensA.size + tokensB.size ? 2 * shared / (tokensA.size + tokensB.size) : 0;
  const gramsA = trigrams(a), gramsB = trigrams(b); const overlap = [...gramsA].filter(gram => gramsB.has(gram)).length;
  const gramScore = gramsA.size + gramsB.size ? 2 * overlap / (gramsA.size + gramsB.size) : 0;
  return Math.max(tokenScore, gramScore) >= 0.75;
}

export function merchantMatchReason(a: string, b: string): string {
  if (a === b && a.length >= 4) return "Exact normalized core";
  if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) return "Prefix / substring";
  if ((a.includes("WILDCARD") || b.includes("WILDCARD")) && similarMerchantCores(a, b)) return "Wildcard";
  return similarMerchantCores(a, b) ? "Token / trigram similarity ≥ 0.75" : "Pinned or not matched";
}

/** Bounded trigram postings keep fuzzy candidate lookup predictable. Extremely
 * crowded postings are sampled conservatively; unmatched entries stay visible. */
export class MerchantCandidateIndex<T> {
  private postings = new Map<string, T[]>();
  add(scope: string, core: string, value: T): void {
    for (const gram of trigrams(core)) {
      const key = `${scope}\0${gram}`; const list = this.postings.get(key) ?? [];
      if (list.length < 64) list.push(value);
      this.postings.set(key, list);
    }
  }
  find(scope: string, core: string): T[] {
    const found = new Set<T>();
    for (const gram of trigrams(core)) for (const value of this.postings.get(`${scope}\0${gram}`) ?? []) found.add(value);
    return [...found];
  }
}
