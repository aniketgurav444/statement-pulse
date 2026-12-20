import type { SheetRows } from "../parsers/statementParser";

const padded = (before: number, rows: SheetRows): SheetRows => [...Array.from({ length: before }, () => ["Statement metadata"]), ...rows];

export const sbiFixture: SheetRows = padded(17, [
  ["Txn Date", "Value Date", "Description", "Ref No./Cheque No.", "Debit", "Credit", "Balance"],
  ["01/05/2025", "01/05/2025", "SALARY ACME PRIVATE LTD", "S1", "", "85000", "105000"],
  ["02/05/2025", "02/05/2025", "UPI-SELF TRANSFER", "S2", "5000", "", "100000"],
  ["", "", "TO SAVINGS", "", "", "", ""],
  ["03/05/2025", "03/05/2025", "NACH-EMI HOME LOAN", "S3", "24000", "", "76000"]
]);
export const iciciFixture: SheetRows = padded(12, [
  ["Transaction Date", "Value Date", "Remarks", "Withdrawal Amount (INR)", "Deposit Amount (INR)", "Balance (INR)"],
  ["01/05/2025", "01/05/2025", "UPI/SELF/TRANSFER", "", "5000", "5000"],
  ["04/05/2025", "04/05/2025", "NPS CONTRIBUTION REFUND", "", "2000", "7000"],
  ["05/05/2025", "05/05/2025", "CMP EMI CAR LOAN", "12500", "", "-5500"]
]);
export const iciciAmountLayoutFixture: SheetRows = [
  ["Statement metadata"],
  ["Transaction Date", "Value Date", "Transaction Remarks", "Withdrawal Amt.", "Deposit Amount (INR)", "Balance (INR)"],
  ["14/12/2026", "14/12/2026", "DEBIT WITH COMMA", "₹ 1,234.50", "-", "99,999.00"],
  ["15/12/2026", "15/12/2026", "CREDIT WITH COMMA", "", "2,500.00", "102,499.00"]
];
export const hdfcFixture: SheetRows = padded(20, [
  ["Date", "Narration", "Chq./Ref.No.", "Withdrawal Amt.", "Deposit Amt.", "Closing Balance"],
  ["01/05/2025", "ACH LIFE INSURANCE MANDATE", "H1", "1800", "", "20000"],
  ["***", "Page divider", "", "", "", ""],
  ["06/05/2025", "ELECTRICITY BILL", "H2", "1200", "", "18800"],
  ["07/05/2025", "SWIGGY FOOD", "H3", "650", "", "18150"],
  ["08/05/2025", "AMAZON SHOPPING", "H4", "2200", "", "15950"],
  ["09/05/2025", "IRCTC TRAVEL", "H5", "1400", "", "14550"]
]);
export const saraswatTransactionsFixture: SheetRows = [
  ["Customer Name", "Synthetic User"],
  ["Transaction Date", "Particulars", "Debit", "Credit", "Balance"],
  ["05/05/2025", "UPI SELF TRANSFER", "", "5000", "5000"]
];
export const saraswatMetadataOnlyFixture: SheetRows = [
  ["Saraswat Bank Account Statement"],
  ["Account holder", "Synthetic User"],
  ["Opening balance", "10000"],
  ["Closing balance", "10000"]
];
export const saraswatOperativeLayoutFixture: SheetRows = [
  ["Saraswat Bank", "Operative account statement"],
  ["", "", "", "", "", ""],
  ["", "Tran Date", "Particulars / Narration", "Dr", "Cr", "Balance"],
  ["", 46300, "UPI/DR/DEMO FOOD", 450, "", 9550],
  ["", "14-10-2026", "SALARY CREDIT", "", 50000, 59550],
  ["", "***", "Page divider", "", "", ""]
];
