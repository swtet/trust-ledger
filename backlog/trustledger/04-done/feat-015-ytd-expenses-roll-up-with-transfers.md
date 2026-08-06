---
status: done
title: "YTD expenses roll up with transfers"
type: feature
priority: high
effort: S
pillar: ledger
id: feat-015
labels: [classify, reports, dashboard]
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-08-06
last_updated: 2026-08-06
---

## Open Questions / Risks

- [x] Product default change: `Journal` / transfer was excluded from expense totals (feat-005 / AGENTS.md). This story **includes** transfer outflows in the **total** expense figure while still showing them as a separate rollup line.
- [x] Positive `Journal` amounts (if any): treat like expenses today — contribute absolute magnitude to the Transfers line (same abs convention as Auto S1 Debit / Advisor Fee).

## Goal / Outcome

On Dashboard (YTD) and Reports (period preview + saved report detail), show **expenses** as a two-line rollup that totals:

1. **Expenses** — current expense-bucket tally (Auto S1 Debit, Advisor Fee, …)
2. **Transfers** — `Journal` / transfer-bucket tally
3. **Total** — expenses + transfers

Trustees who pay bills via journal to another account see the full cash leaving the trust in the expense total without losing the split.

## High-Level Sketch

- Extend `store.PeriodTotals` with transfer + total fields; keep `ExpenseCents` / `Expenses` as the operating-expense bucket only.
- `PeriodTotals` continues to drive `GetStatus` YTD, `GetPeriodTotals`, and `SavePeriodReport`.
- Persist **total** expense cents in `saved_reports.expense_cents` so the saved-report list “Expenses” column matches the rollup total; full breakdown remains in `payload_json.totals`.
- UI: one expenses surface with three rows (Expenses / Transfers / Total), not three separate top-level stat tiles.

## Detailed Design Notes

### Domain

In `PeriodTotals` (and anywhere it is serialized to the UI):

| Field | Meaning |
|-------|---------|
| `incomeCents` / `income` | Unchanged |
| `expenseCents` / `expenses` | Expense bucket only (current behavior) |
| `transferCents` / `transfers` | Transfer bucket, absolute magnitude |
| `totalExpenseCents` / `totalExpenses` | `expenseCents + transferCents` |

Saved report list column labeled Expenses displays `totalExpenses` (via `expense_cents` column).

### Product docs

Update `AGENTS.md` product defaults: transfers roll into total expenses and are shown as a separate line (no longer “exclude from expense totals”).

## Acceptance Criteria

- [x] `PeriodTotals` includes expense, transfer, and total-expense (cents + formatted strings)
- [x] Dashboard YTD expenses shows Expenses + Transfers + Total
- [x] Reports period preview shows the same three-line rollup
- [x] Saved report open view shows the same rollup from snapshot payload (or graceful fallback if older payload lacks transfer fields)
- [x] Saved report list Expenses column equals total (expenses + transfers)
- [x] Unit test: sample import yields transfer cents > 0 and `totalExpenseCents == expenseCents + transferCents`
- [x] `AGENTS.md` product default row updated

## UX Specification

**Design contract:** `docs/agents/ui-design-system.md`, `docs/agents/ux-principles.md`.

### User flows

1. Trustee opens **Dashboard** → sees YTD income, YTD expenses rollup (Expenses / Transfers / Total), and balance.
2. Trustee opens **Reports**, previews a period → same expense rollup beside income and balance.
3. Trustee opens a **saved** report → snapshot shows the same rollup (not live recompute).

### States

| View | Empty / zero | Loaded |
|------|--------------|--------|
| Dashboard YTD expenses | Show `$0.00` on each of Expenses, Transfers, Total | Formatted money; debit color on values |
| Reports preview | Same zeros until data exists | Same rollup |
| Saved report (old payload) | If `transfers` / `totalExpenses` missing, show single Expenses line from stored `expenses` / `expense_cents` | Full three-line rollup |

### Layout sketch

```
[ Account balance ]  [ YTD income ]  [ YTD expenses          ]
                                       Expenses    $X.XX
                                       Transfers   $Y.YY
                                       ─────────────────
                                       Total       $Z.ZZ
```

Reports preview/detail: same nested rows inside the Expenses stat (or equivalent panel). Do not add a fourth top-level stat tile.

### Interaction rules

- Read-only rollup; no new controls.
- Keep mono amounts and debit coloring per design system.
- Responsive: stats grid may stack; breakdown rows stay left-label / right-amount.

### UX acceptance criteria

- [x] Expenses surface always shows three labeled rows when new totals are available
- [x] Total equals the arithmetic sum of the two component rows
- [x] No new hardcoded colors; use existing CSS variables / tokens

## Agent Implementation Plan

1. **Branch** `feat/feat-015-expense-transfer-rollup` from current `main` (local only; do not push while CI build work is in flight on another agent).
2. **`internal/store`:** In `PeriodTotals`, add `TransferCents`, `Transfers`, `TotalExpenseCents`, `TotalExpenses`. In `PeriodTotals()`, accumulate transfer bucket with the same abs convention as expenses; set total = expense + transfer. In `SaveReport`, write `totals.TotalExpenseCents` into `expense_cents`; list/get formatters continue to expose that as `Expenses` for the list column. Ensure marshaled `totals` in payload includes new fields.
3. **Tests:** Extend `store_test.go` (or add focused case) asserting sample-year transfers and `TotalExpenseCents == ExpenseCents + TransferCents`.
4. **Frontend (`main.js` + `style.css`):** Helper to render expense rollup HTML; use on Dashboard YTD, Reports preview, and saved-report open. Add minimal `.stat-breakdown` styles with design tokens only.
5. **Docs:** Update `AGENTS.md` product defaults for Journal/transfer treatment.
6. **Verify:** `go test ./...`; `gofmt` touched Go files.
7. **Close:** Promote feat-015 to `04-done`, project history, local commit. **Do not push / wait on CI** (developer constraint: parallel agent finishing build CI).

## Links / Refs

- feat-005 (original “Journal excluded from expense totals”)
- `internal/classify/classify.go`, `internal/store/store.go`, `frontend/src/main.js`

## Change Log

- 2026-08-06: Created and shaped for autonomous delivery
- 2026-08-06: Implemented expense+transfer rollup; closed. Local commit only — push/CI deferred (parallel build agent).
