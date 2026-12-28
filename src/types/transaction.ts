/** Bank-neutral record; imported transactions live only in this page session. */
export type Bank = "SBI" | "ICICI" | "HDFC" | "SARASWAT" | "AXIS" | "KOTAK" | "PNB" | "BOB" | "CANARA" | "INDUSIND" | "YES" | "FEDERAL" | "IDFC" | "IDBI" | "CSB" | "SVC" | "UNKNOWN";
export type TransactionKind = "debit" | "credit";

export interface NormalizedTransaction {
  /** Stable ID generated during import; never derived from an account number. */
  id: string;
  bank: Bank;
  /** Statement preamble metadata, kept in memory and excluded from debug output. */
  sourceBankName?: string;
  sourceIfsc?: string;
  /** Session-only import provenance; account key is an opaque salted digest. */
  sourceFileId?: string;
  sourceFileName?: string;
  sourceAccountKey?: string;
  /** Last four account digits only, kept in memory for distinguishing accounts. */
  sourceAccountSuffix?: string;
  sourceHasBalance?: boolean;
  date: string; // ISO calendar date, YYYY-MM-DD
  valueDate?: string;
  description: string;
  amount: number; // Always positive; direction is represented by kind.
  kind: TransactionKind;
  balance?: number;
  reference?: string;
  category?: Category;
  /** Session-only pattern rule explanation, separate from explicit row overrides. */
  categoryRule?: string;
  billingMonth?: string;
  /** Set locally by the rule engine; never sent to a server. */
  tags?: string[];
  sourceRow: number;
}

export type Category =
  | "Travel & Hospitality" | "Bills" | "Fund Transfers & Withdrawals"
  | "Food & Dining" | "Food & Groceries" | "Shopping (Online & Offline)" | "Investments" | "ATM Cash Withdrawals" | "Misc";

export interface TaxTag { label: "NPS" | "Insurance / ELSS" | "Medical / Claim" | "Education / Loan"; status: "Verify with CA / Needs Proof"; }

export interface StatementMetadata {
  bank: Bank;
  sourceSheet?: string;
  accountLabel?: string;
  period?: { from?: string; to?: string };
  importedAt: string;
  rowCount: number;
}

export interface ParseWarning {
  code: "NO_TRANSACTIONS" | "HEADER_NOT_FOUND" | "UNSUPPORTED_SHEET" | "MALFORMED_ROW" | "BALANCE_MISMATCH";
  message: string;
}

export interface ParseResult {
  metadata: StatementMetadata;
  transactions: NormalizedTransaction[];
  warnings: ParseWarning[];
}
