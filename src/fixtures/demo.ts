import type { NormalizedTransaction } from "../types/transaction";

const iso = (offset: number) => { const date = new Date(); date.setDate(date.getDate() + offset); return date.toISOString().slice(0, 10); };
export function syntheticDemoTransactions(): NormalizedTransaction[] {
  const rows: Array<[string, "SBI" | "ICICI" | "HDFC" | "SARASWAT", number, "debit" | "credit", number, string]> = [
    ["salary", "SBI", -2, "credit", 85000, "SALARY ACME PRIVATE LTD"], ["upi-out", "SBI", -1, "debit", 5000, "UPI SELF TRANSFER"], ["upi-in", "ICICI", 0, "credit", 5000, "UPI SELF TRANSFER"],
    ["food", "HDFC", -3, "debit", 850, "SWIGGY FOOD ORDER"], ["shop", "HDFC", -5, "debit", 3200, "AMAZON SHOPPING"], ["travel", "ICICI", -7, "debit", 1450, "IRCTC TRAVEL"], ["bill", "HDFC", -8, "debit", 1900, "ELECTRICITY BILL"],
    ["nps", "ICICI", -10, "debit", 3000, "NPS CONTRIBUTION"], ["insurance1", "HDFC", -35, "debit", 1800, "ACH LIFE INSURANCE MANDATE"], ["insurance2", "HDFC", -5, "debit", 1800, "ACH LIFE INSURANCE MANDATE"],
    ["emi1", "SBI", -33, "debit", 12000, "NACH EMI HOME LOAN"], ["emi2", "SBI", -3, "debit", 12000, "NACH EMI HOME LOAN"]
  ];
  return rows.map(([id, bank, offset, kind, amount, description], sourceRow) => ({ id: `demo-${id}`, bank, date: iso(offset), kind, amount, description, sourceRow, balance: 50000 }));
}
