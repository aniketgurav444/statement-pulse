# MoneyUpload

Formerly StatementPulse / MoneyTrace.

MoneyUpload is a mobile-friendly, browser-local multi-bank statement analyzer. Import statements to explore cashflow, spending, recurring payments, investments, and savings goals without uploading bank data to a server. It has no backend, telemetry, or paid API dependency.

## Quick start

Install Node.js and npm, then run:

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. To run the Vitest suite and build the production app:

```sh
npm test && npm run build
```

The build performs TypeScript checks and writes the production files to `dist/`. Use `npm run test:watch` for interactive tests.

## How to use

1. **Try the demo.** The dashboard opens with labeled synthetic demo data. Select **Load Synthetic Demo Data** to reload it; this replaces the current session's imported data. Your first successful statement import replaces the demo.
2. **Import statements.** Drag and drop or choose one or more `.xls`, `.xlsx`, `.csv`, or delimited `.txt` files. Files are read in your browser. Review each file's status, overlap warning, balance warning, or masked layout diagnostics. If a layout is not recognized, use the column mapper to select the sheet, fields, and date order.
3. **Choose a scope.** Use **Account** to select all accounts or an imported account/statement, and **Timeframe** for All Time, Last 30 Days, or This Month. The dashboard shows cashflow, current balance where available, and investment summaries. Click a KPI or category for a date-range breakdown.
4. **Explore spending.** Switch between **Categories** and **Transactions** to see the spending breakdown, search transactions, inspect categorization reasons and narration variants, and make session-only category or pattern-rule overrides. Rules can be imported or exported as JSON; the Transactions view can export a cleaned CSV of the current filtered rows.
5. **Plan ahead.** The **EMIs & Bills** tab estimates upcoming obligations over the next 30 days and shows a cash-buffer indicator. **Recurring Savings / FDs** shows detected savings schedules separately. **Goals** supports adding and editing goals, CSV/XLSX template import and export, statement-reference matching, and projections with editable rate assumptions. Rates are illustrative; official bank links open external sites only when selected.
6. **Share diagnostics if needed.** After an import, use **Export redacted import diagnostics JSON** to download per-file diagnostics. Inspect the export before sharing it. It is generated locally.

Dedicated statement parsers cover SBI, ICICI, HDFC, and Saraswat exports. Additional bank layouts can be detected by profile, including Axis, Kotak, PNB, Bank of Baroda, Canara, IndusInd, Yes Bank, Federal, IDFC FIRST, IDBI, CSB, and SVC. Secondary layouts are marked for review; other layouts can use the generic mapper. Bank export formats change, so check dates, amounts, and balances after import.

## Privacy and architecture

- React, TypeScript, Vite, Tailwind, SheetJS, and Recharts run the interface, parsing, and analysis in the browser. The PWA includes a manifest and service worker for offline use after the necessary app assets have been cached.
- Imported statement transactions, mappings, goals, and category overrides stay in memory for the current session and are cleared on refresh. The app attempts to remove legacy statement databases on load. User-configured rate assumptions may be saved separately in browser local storage; statements and goals are not saved there.
- The optional classifier is off by default and requires a separately supplied browser-local adapter. Only allowlisted, redacted terms are passed to it, and suggestions require review. See [the local classifier guide](docs/local-classifier.md).
- Do not commit real statements, account numbers, or identifiable financial data. Use synthetic fixtures only. See [AGENTS.md](AGENTS.md) for contributor guidance, repository structure, commands, and performance expectations.

The **Codex Evidence Pack** is a separate submission artifact and is not included in this repository. Refer to the pack supplied with the submission for supporting evidence.
