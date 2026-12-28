# MoneyUpload — Codex evidence pack

Formerly StatementPulse / MoneyTrace.

## Scope and integrity

Prepared on 2026-12-29 (Asia/Kolkata) from the repository, its Git history, the conversation context available to the assistant, and the verification run recorded below. Repository snapshot inspected: branch `aniket/GFG_test`, commit `6d91cf2dd8ff20f53026699af3e82d324d3bc600`. This document was created after that commit and is not itself part of that commit.

This is a **partial evidence pack, not a complete transcript or an independent audit**. The conversation context contains a sequence of user requests and some later assistant responses and tool results. It does not provide a reliable export of every message, tool call, or earlier assistant response. The request chronology below is a paraphrase, not verbatim chat; it records what was requested, not proof that every requested item was implemented at that point. The current source and tests, together with Git history, provide separately verifiable implementation evidence.

| Requested record | Available evidence | Limitation |
| --- | --- | --- |
| Every chat and response | Conversation milestones below; selected later assistant results visible in this context | Complete verbatim transcript and earlier responses unavailable. Obtain an authorized conversation export for completeness. |
| Time | Git commit author timestamps and a timestamped verification run | Commit times are not message times or proof of when a feature was built; chat timestamps are unavailable. |
| Model | Current execution context identifies Codex as based on GPT-6 | Earlier message-level model identities, versions, and changes are unavailable. |
| Reasoning effort | Not exposed in available records | Unknown for each message; do not infer it. |
| Tokens and cost | Not exposed in available records | Per-message and total usage, pricing, and cost are unknown. |
| Codex capabilities | Observed operations include reading repository files, searching code, editing files, running Git commands and npm checks, and reporting results | Availability of a capability does not establish that it was used for a particular historical turn. No complete tool trace is available. |

Do not include real bank statements, account numbers, personally identifiable financial data, or contents of `private/` in evidence artifacts. The user requested that private bank exports be inspected read-only during earlier parser work; their contents are not reproduced here. Synthetic fixtures are the appropriate material for shareable evidence.

## Project and present-day implementation

MoneyUpload is a browser-local multi-bank statement analyzer with a React/TypeScript/Vite UI, SheetJS parsing, Recharts visualizations, Tailwind styling, and a PWA manifest/service worker. Statement transactions and goals are session-only; user-configured rate assumptions can be stored in local storage. The optional AI classifier requires a separately supplied browser-local adapter. See [README](../README.md), [contributor guide](../AGENTS.md), and [local classifier guide](local-classifier.md).

Key source evidence:

- Import and bank-specific parsing: [`src/importing/statements.ts`](../src/importing/statements.ts), [`src/parsers/`](../src/parsers/), and synthetic fixtures in [`src/fixtures/`](../src/fixtures/).
- Analysis, account filtering, investments, goals and reporting: [`src/engine/`](../src/engine/) and [`src/dashboardDefaults.ts`](../src/dashboardDefaults.ts).
- UI and planning: [`src/App.tsx`](../src/App.tsx), [`src/PlanSchedule.tsx`](../src/PlanSchedule.tsx), and [`src/GoalPlanner.tsx`](../src/GoalPlanner.tsx).
- Offline resources: [`public/manifest.webmanifest`](../public/manifest.webmanifest) and [`public/sw.js`](../public/sw.js).
- Automated coverage: `*.test.ts` and `*.test.tsx` files throughout `src/`.

## User-request chronology visible in conversation context

The sequence below preserves the broad order of the requests visible to the assistant. Related or repeated requests are grouped; the context does not supply reliable dates, times, token counts, or assistant replies for each entry. Some requests were later superseded.

1. Initialize StatementPulse with an offline-first privacy guide, normalized transaction schema, SBI/ICICI/HDFC/Saraswat parsers, synthetic fixtures, and Vitest; expand the analysis engine for transfers, categories, early-month income, mandates, and tax markers.
2. Build a mobile-first PWA dashboard with multi-file import, synthetic demo, filters, charts, transaction breakdowns, projected obligations, goals, and offline support; document and verify it.
3. Fix multi-file picker and session import deduplication, per-file status badges, dynamic SBI header parsing, and test coverage.
4. Fix zero-valued EMI projections, limit upcoming obligations to 30 days, add category drill-down ranges, cash-buffer badge, privacy toggle, cleaned CSV export, and merchant list.
5. Inspect user-specified private Saraswat and ICICI exports read-only to diagnose sheet/header and amount mapping; add synthetic tests without copying real data. Remove persistent transaction caching and use in-memory deduplication.
6. Add bill-month extraction, ATM cash isolation, investment lifecycle netting and drill-downs, and optional payslip import; later remove/defer payslip functionality so calculations use bank statements only.
7. Correct FD principal and interest netting, investment drawer eligibility, category percentage formatting, and parity between the investments chart and KPIs.
8. Tighten recurring mandate detection, collapse duplicates, replace tax flags with a shareable Goals planner, and add CSV/XLSX templates with allowed-values guidance.
9. Improve narration classification and merchant extraction; add category and pattern-rule overrides, optional browser-local AI tag checking, redaction, and narration-variant inspection.
10. Expand Indian bank profiles, generic mapping, running-balance diagnostics, metadata preservation, and generic merchant similarity while keeping parsing local.
11. Add local goal rate assumptions, current balance, recurring savings view, netting transparency, duplicate-statement warning, and per-file profile confidence; default filters to All Accounts and All Time.
12. Restrict account choices to the current session; fix unmapped account filtering, duplicate shortcuts, account labels, and masked suffixes. Perform UI cleanup on timeframe, schedule variants, cashflow formatting, and merchant names.
13. Rename StatementPulse to MoneyTrace and then MoneyUpload; preserve compatibility for old local settings, update the PWA and documentation, and add the former-name note.
14. Replace the privacy badge placeholder with an eye icon; write the MoneyUpload README guide; request this evidence pack.

## Selected assistant outcomes visible in conversation context

These are summarized from later assistant responses, not a complete transcript. Test and build claims here refer to what those responses reported at the time, not an independent replay of prior states.

- UI cleanup: reported 92 passing tests and a successful build; normalized cashflow display and consolidated Plan ahead controls.
- Later selector and schedule cleanup: reported 96 passing tests and a successful build; grouped account choices and collapsed narration variants.
- Account dropdown deduplication: reported 98 passing tests and a successful build; used masked suffixes where available.
- Rename to MoneyTrace: reported 99 passing tests and a successful build; identified the absence of a Codex Evidence Pack in the repository.
- Rename to MoneyUpload, privacy eye icon, and README guide: each later verification reported 100 passing tests and a successful build. These responses also reported Tailwind CSS minifier and large-chunk warnings.

## Git timeline

The following entries are Git author timestamps as recorded by the repository, including their `+05:30` offset. Commit subjects are reproduced as metadata; they do not imply a one-to-one relationship with chats or independently establish AI authorship.

| Commit | Author timestamp | Subject |
| --- | --- | --- |
| `8b0a50b` | 2026-12-19 15:28:23 +05:30 | Initial commit |
| `a2f36f4` | 2026-12-19 16:57:21 +05:30 | Initialize StatementPulse offline statement parser |
| `5df9584` | 2026-12-19 17:04:23 +05:30 | Phase 1 changes |
| `e1cfa87` | 2026-12-19 17:10:21 +05:30 | Phase 2 |
| `66b5c48` | 2026-12-19 17:38:54 +05:30 | file selection fixed |
| `4a663d4` | 2026-12-19 17:46:53 +05:30 | Parser patch fix updated |
| `a89d946` | 2026-12-19 18:39:44 +05:30 | projection updates |
| `a177806` | 2026-12-19 19:16:55 +05:30 | update |
| `64fb9d8` | 2026-12-19 22:26:31 +05:30 | features updated |
| `ec896ed` | 2026-12-20 12:36:14 +05:30 | Statement header fix |
| `ec46ae6` | 2026-12-20 13:19:30 +05:30 | fix parser issue |
| `b069e96` | 2026-12-20 16:07:02 +05:30 | live only session cache |
| `322cf22` | 2026-12-25 19:42:13 +05:30 | tag note added + investment breakdown |
| `8696f4c` | 2026-12-25 19:52:48 +05:30 | KPI clickable |
| `5ec81d4` | 2026-12-25 20:18:39 +05:30 | KPI fix |
| `5aea026` | 2026-12-25 20:35:39 +05:30 | removed payslip pdf parse |
| `f9a2c47` | 2026-12-25 20:49:04 +05:30 | fixed investment calculation |
| `9412062` | 2026-12-25 21:26:59 +05:30 | percentage disp fixed and add |
| `b13a4cc` | 2026-12-25 22:13:38 +05:30 | goal planner updated |
| `e5a279f` | 2026-12-26 00:03:36 +05:30 | template updates |
| `d9da942` | 2026-12-26 22:05:20 +05:30 | tested ok |
| `0f1d2db` | 2026-12-28 13:49:53 +05:30 | transaction categorizer |
| `17cb899` | 2026-12-28 18:35:11 +05:30 | additional parse added |
| `0f33287` | 2026-12-28 18:39:42 +05:30 | added additional test patterns. |
| `6dffd70` | 2026-12-28 19:48:18 +05:30 | deduplication with normalization. |
| `87f26dc` | 2026-12-28 20:15:36 +05:30 | updated tests |
| `4ff1c5b` | 2026-12-28 20:29:42 +05:30 | test refresh updated |
| `d6958a2` | 2026-12-28 21:11:48 +05:30 | added additional feature tests |
| `28bf937` | 2026-12-28 21:32:26 +05:30 | multi bank test updated |
| `cfe9159` | 2026-12-28 22:06:09 +05:30 | UI cleanup |
| `e03443f` | 2026-12-28 22:15:14 +05:30 | additional UI fixes |
| `ee4bf79` | 2026-12-28 22:26:21 +05:30 | account filter option fixed |
| `676ba4f` | 2026-12-28 23:38:08 +05:30 | rename project |
| `6332dc4` | 2026-12-28 23:44:34 +05:30 | Icon replace |
| `6d91cf2` | 2026-12-28 23:56:58 +05:30 | readme updated |

To inspect the history directly, run `git log --date=iso-strict --format="%h | %aI | %s"` and use `git show <commit>` for a specific change. Review diffs for sensitive data before sharing.

## Verification run

On 2026-12-29 at approximately 00:04 IST, from the snapshot identified above, the assistant ran `npm test && npm run build` (via `cmd.exe` on Windows):

- Vitest: **14 test files passed, 100 tests passed**.
- `tsc -b` and Vite production build: **passed**; 646 modules transformed.
- Vite emitted warnings about CSS minifier handling of `@theme`/`@tailwind` and a JavaScript chunk larger than 500 kB. The command exited successfully.
- No separate lint command is defined in `package.json`; this run does not claim a lint check.

This confirms only the checked repository state and the automated checks run at that time; it does not prove every real-world bank format or financial result is correct.

## Completing the pack

To capture every message and usage field, supply an authorized Codex/chat export or activity report containing the full transcript and metadata. Add it separately after reviewing it for personal and financial information; record its origin, coverage, and any redactions. Do not invent missing timestamps, model names, reasoning effort, tokens, or costs. If an official usage report is available, attach it as the source for those figures.
