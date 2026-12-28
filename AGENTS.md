# StatementPulse contributor guide

## Goal and privacy

StatementPulse is an offline-first, mobile-friendly PWA for analysing statements exported from multiple Indian banks. It runs entirely in the browser: there is **no backend**, no telemetry, and no paid API dependency. Imported statement data and mapping choices stay in memory for the current session and are not persisted.

**Never commit real bank statements, account numbers, or personally identifiable financial data.** Use only synthetic fixtures in `src/fixtures/` for development and tests.

## Layout

- `src/types/` — normalized application data model.
- `src/parsers/` — spreadsheet import and bank-specific adapters.
- `src/engine/` — local-only categorisation, transfer, income, EMI, and tax analysis.
- `src/fixtures/` — synthetic spreadsheet-like fixtures only.
- `src/**/*.test.ts` — Vitest tests.

## Commands

- `npm run dev` — start Vite locally.
- `npm run build` — type-check and create a production build.
- `npm test` — run the Vitest suite once.
- `npm run test:watch` — run tests interactively.

## Performance expectations

Statement normalization and parsing must be O(N) in statement rows, with a single pass after header detection. Self-transfer matching must use date-bucketed hash maps, O(N) expected time and O(N) space; never use a nested comparison of all transactions. EMI schedule projection may sort R recurring candidates and must remain O(R log R), plus the number of due dates emitted. Prefer bounded, explicit memory use for browser-scale files.
