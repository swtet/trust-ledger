---
status: done
title: "Quarterly beneficiary reports and print to PDF"
type: feature
priority: high
effort: L
pillar: reporting
id: feat-022
labels: [reports, quarterly, print]
parent: epic-018
depends_on:
  - feat-021
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-09-03
last_updated: 2026-12-13
---

## Open Questions / Risks

- [x] Calendar quarters (Q1 Jan–Mar, …). Easy generate: current, previous, or pick year+Q.
- [x] Packet: income **and** expenses (existing rollup), expenses **by category**, contributions, current value with **balance as of** (latest snapshot on/before quarter end; “—” if none), outstanding debts as of quarter end, **net available = balance − debts** (omit net if no balance).
- [x] Print via `window.print()` / OS Save as PDF. No PDF library. Saved snapshot remains SQLite (`feat-012` icebox unchanged).
- [x] Snapshot includes category breakdown, debts, notes, net available so reopen/print matches filing.

## Goal / Outcome

Trustee generates a quarter packet for the beneficiary, saves it, and prints a PDF without a custom renderer.

## High-Level Sketch

- `period.CalendarQuarter(year, q)` → from/to dates.
- Reports UI: quarter controls + existing custom range.
- `GetPeriodTotals` / save payload extended: `expenseByCategory`, `debts[]`, `debtOutstanding`, `netAvailable`, `balanceAsOf` from snapshot **as of `to` date** (not always latest-ever).
- Print stylesheet: hide nav, expand packet, page margins.

### Balance as of quarter end

Replace “always latest snapshot” for **this report** with: latest `balance_snapshots.as_of <= toDate`. Dashboard YTD may keep latest-ever (current). Document the difference.

## Acceptance Criteria

- [x] Trustee can generate Q1–Q4 of a year with one control (current / previous / pick)
- [x] Preview shows income, contributions, expense rollup, expenses by category (incl. Uncategorized), debts as of quarter end, balance as of, net available when balance exists
- [x] Save stores full payload; Open shows snapshot, not live recompute
- [x] Print hides chrome and is readable on paper; user uses OS Save as PDF
- [x] Uncategorized expenses still appear so category lines tie to expense total
- [x] Tests: quarter date bounds; debts as-of vs later update; net available math; saved payload includes new fields

## UX Specification

**Design contract:** `docs/agents/ui-design-system.md`, `docs/agents/ux-principles.md`.

### Flows

1. **Reports** → Quarter: Current / Previous / Year+Qn → **Preview** → packet panel.
2. **Save report** → appears in history with period kind `quarter`.
3. **Open** saved → same packet (snapshot).
4. **Print** → print dialog (user chooses Save as PDF / printer).

### States

| View | Empty | Loading | Error | Populated |
|------|-------|---------|-------|-----------|
| Preview | Prompt: choose quarter or dates, then Preview | N/A | Invalid dates inline | Packet panel |
| Category table | “No expenses in this quarter.” | — | — | Rows + total |
| Debts on packet | “No debts recorded as of quarter end.” | — | — | Table + outstanding total |
| Saved list | Existing empty | — | — | Existing table + Print on open |

### Layout

```
Reports
  [Quarter: Current | Previous | 2026 Q1 ▾ ] [Preview] [Save report]
  optional custom From/To (keep)
  packet:
    Contributions | Income | Expenses rollup | Balance as of | Debts outstanding | Net available
    Expenses by category table
    Debts table
    [Print]
```

Print: `@media print` hide `nav` and page buttons; packet full width.

### Interaction rules

- Print is secondary next to Save; Save remains primary for system of record.
- Net available uses debit/credit tokens; label “Net available (balance − debts)”.
- Light theme; desktop. No dark mode in product.

### UX acceptance criteria

- [x] Current quarter is the default selection
- [x] Print view does not include left nav
- [x] Empty category/debt sections use sentence guidance, not blank tables

## Agent execution context

Extend `SavePeriodReport` payload. `GetPeriodTotals(from,to)` should use balance-as-of `to` for report preview (feat-022). Confirm Dashboard still uses latest balance via `GetStatus` + `LatestBalance`.

## Agent Implementation Plan

1. `internal/period` (or store helpers): quarter from/to; tests.
2. `PeriodTotals`: balance snapshot as of `to`; `DebtsAsOf(to)`; net available; already has category rollup from feat-020.
3. Save payload includes those fields + transaction notes/categories.
4. Reports UI quarter picker + packet HTML + Print button + print CSS.
5. `docs/reference/feat-022.md` + epic `docs/reference/epic-018.md`.
6. Update `AGENTS.md` product defaults; `docs/research/research.md` reporting section; UX principle if needed (print is a copy).
7. `gofmt`; `go test ./...`

**Branch:** shared epic branch.

## Links / Refs

- Parent [epic-018](epic-018-budget-categories-debts-and-quarterly-pa.md)
- [feat-012](../05-icebox/feat-012-optional-pdf-export.md) remains icebox

## Change Log

- 2026-09-03: Created and shaped
- 2026-09-03: Implemented on shared epic branch
- 2026-12-13: Closed onto main. Print / Save as PDF opens the Mac print panel (a241f7a).
