import type { Category, NormalizedTransaction } from "../types/transaction";

export const categories: Category[] = ["Travel & Hospitality", "Bills", "Fund Transfers & Withdrawals", "Food & Dining", "Food & Groceries", "Shopping (Online & Offline)", "Investments", "ATM Cash Withdrawals", "Misc"];
export interface NarrationFields { rails: string[]; merchant?: string; vpa?: string; bankGatewayTokens: string[]; }
export interface Classification { category: Category; reason: string; confidence: "high" | "low"; fields: NarrationFields; }
export interface TransactionClassifier { classify(redactedText: string): Promise<{ category: Category; reason?: string } | null>; }

const merchantRules: Array<[RegExp, string]> = [[/\bBLINKIT\b/i, "Blinkit"], [/\bZEPTO\b/i, "Zepto"], [/SWIGGY\s*INSTAMART/i, "Swiggy Instamart"], [/\bBIG\s*BASKET\b/i, "BigBasket"], [/\bSWIGGY\b/i, "Swiggy"], [/\bZOMATO\b/i, "Zomato"], [/\bAMAZON\b/i, "Amazon"], [/\bFLIPKART\b/i, "Flipkart"]];
export function extractNarrationFields(description: string): NarrationFields {
  const rails = [...new Set((description.match(/\b(?:UPI|IMPS|NEFT|RTGS|ATM|NFS|NACH|ACH|ECS|GPAY|GOOGLE\s*PAY|PHONEPE|PAYTM)\b/gi) ?? []).map(value => value.toUpperCase()))];
  const vpa = description.match(/\b[A-Z0-9._-]+@[A-Z0-9.-]+\b/i)?.[0];
  const bankGatewayTokens = [...new Set((description.match(/\b(?:SBI|HDFC|ICICI|SARASWAT|AXIS|YESBANK|PAYU|NPCI|RAZORPAY)\b/gi) ?? []).map(value => value.toUpperCase()))];
  const known = merchantRules.find(([pattern]) => pattern.test(description))?.[1];
  const segments = description.split(/[\/|]/).map(part => part.trim());
  const payee = segments.length > 2 ? segments.find(part => /^[A-Z][A-Z &.]{2,}$/i.test(part) && !/^(?:UPI|IMPS|NEFT|RTGS|ATM|NACH|ACH|ECS|DR|CR|DEBIT|CREDIT|GPAY|PHONEPE|PAYTM|SBI|HDFC|ICICI|SARASWAT|PAYU|NPCI)$/i.test(part)) : undefined;
  return { rails, merchant: known ?? payee, vpa, bankGatewayTokens };
}
export function classifyTransaction(transaction: NormalizedTransaction): Classification {
  const text = transaction.description.toUpperCase(); const fields = extractNarrationFields(text);
  const result = (category: Category, reason: string, confidence: "high" | "low" = "high"): Classification => ({ category, reason, confidence, fields });
  if (transaction.category && categories.includes(transaction.category)) return result(transaction.category, transaction.categoryRule ? `Pattern rule: ${transaction.categoryRule}` : "Manual override");
  if (/\bATM\b|\bNFS\b|CASH\s*(?:WDL|WITHDRAWAL)/.test(text)) return result("ATM Cash Withdrawals", "ATM / cash withdrawal");
  if (/BLINKIT|ZEPTO|SWIGGY\s*INSTAMART|BIG\s*BASKET/.test(text)) return result("Food & Groceries", "Grocery / delivery merchant");
  if (/SWIGGY|ZOMATO|RESTAURANT|CAFE|FOOD/.test(text)) return result("Food & Dining", "Food / dining merchant");
  if (/AMAZON|FLIPKART|MYNTRA|SHOPPING|MALL|RETAIL/.test(text)) return result("Shopping (Online & Offline)", "Shopping merchant");
  if (/ELECTRIC|WATER|\bGAS\b|PROPERTY TAX|MUNICIPAL|RECHARGE|BROADBAND|INTERNET|WI[ -]?FI|\bRENT\b|MOBILE BILL/.test(text) && !/\bEMI\b/.test(text)) return result("Bills", "Bill keyword");
  if (/\bFD\b|\bRD\b|\bPPF\b|\bNPS\b|ELSS|\bSIP\b|LIFE INSURANCE|INSURANCE MANDATE|FIRDFTFRREF/.test(text)) return result("Investments", "Investment keyword");
  if (/FLIGHT|HOTEL|IRCTC|\bUBER\b|\bOLA\b|MAKEMYTRIP|TRAVEL/.test(text)) return result("Travel & Hospitality", "Travel merchant or keyword");
  if (fields.rails.length || fields.bankGatewayTokens.length || /TRANSFER|WITHDRAWAL|CLEARING|\bBANK\b|\bCMP\b|\bEMI\b/.test(text)) return result("Fund Transfers & Withdrawals", "Payment rail or bank / clearing token; no merchant rule", "low");
  return result("Misc", "No matching rule", "low");
}

/** Allowlisted words only: no account numbers, UTRs, identifiers, names or VPA local parts leave the deterministic boundary. */
export function redactForLocalClassifier(description: string): string {
  const fields = extractNarrationFields(description);
  const words = description.toUpperCase().match(/\b(?:GROCERY|GROCERIES|FOOD|RESTAURANT|SHOPPING|ELECTRICITY|BROADBAND|INTERNET|WIFI|RECHARGE|RENT|TRAVEL|HOTEL|INSURANCE|INVESTMENT|BILL|MERCHANT)\b/g) ?? [];
  // Only recognized public merchant names are allowed; arbitrary payees can be people.
  const recognizedMerchant = merchantRules.find(([pattern]) => pattern.test(description))?.[1];
  return [...new Set([recognizedMerchant?.toUpperCase(), ...words, ...fields.rails, ...fields.bankGatewayTokens].filter((item): item is string => Boolean(item)))].join(" ");
}

export function canonicalMerchant(description: string): string {
  const text = description.toLowerCase();
  if (/\bketto(?:\d+)?(?:\b|\.)/.test(text)) return "ketto";
  if (/l\s*(?:&|and)\s*t.*finance/.test(text)) return "lt finance";
  if (/icici\s*(?:pru|prudential)/.test(text)) return "icici prudential";
  const known = extractNarrationFields(description).merchant; if (known) return known.toLowerCase();
  return text.replace(/\b[a-z0-9._-]+@[a-z0-9.-]+\b/g, " ").replace(/\b(?:rrn|utr|ref|reference)\s*[:/-]?\s*[a-z0-9]+/g, " ").replace(/\b\d{4,}\b/g, " ").replace(/\b(?:upi|autopay|mandate|nach|ach|ecs|debit|dr|payment|payu|bank)\b/g, " ").replace(/[^a-z]+/g, " ").trim().replace(/\s+/g, " ");
}
