---
status: done
title: "Classify Schwab One checks as expenses and highlight outliers"
type: feature
priority: high
effort: M
pillar: ledger
id: feat-019
labels: [classify, funds-paid, outliers]
parent: epic-018
depends_on: []
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-09-03
last_updated: 2026-12-13
---

## Open Questions / Risks

- [x] Match `Funds Paid` + Schwab One check description (case-insensitive, flexible whitespace, digits after `check`). Other `Funds Paid` stay bucket `other`.
- [x] Existing rows reclassify on DB open (extend `reclassifyBuckets` to use description).

## Goal / Outcome

Schwab One checks currently import as bucket `other` and are **excluded from expense totals**. Classify matching checks as **expense**. Surface **outliers** so new unclassified Funds Paid and (after feat-020) uncategorized expenses are visible.

This story ships check classification + outlier flags for unrecognized Funds Paid. Uncategorized-expense outliers complete when feat-020 adds categories; until then, highlight unrecognized Funds Paid only, and leave a hook (`outlierKind`) for uncategorized.

## High-Level Sketch

- `classify.Classify(action, description)` — `Funds Paid` + check pattern → `expense`, else `Funds Paid` → `other`.
- Pattern: `(?i)schwab\s+one\s+check\s+\d+` (extra spaces OK).
- Import + migrate reclassify using description.
- Activity: badge/row highlight for unrecognized Funds Paid; filter **Needs attention**.
- Dashboard: count of outliers + jump to Activity filter.

## Detailed Design Notes

### Check detection

`IsSchwabOneCheck(description string) bool`

Accept: `SCHWAB ONE CHECK 123456`, extra spaces, mixed case, trailing/leading junk around the phrase as long as `schwab` + `one` + `check` + digits appear in that order with whitespace.

Do **not** treat generic `Funds Paid` (wires, etc.) as expense.

### Totals

`PeriodTotals` already sums `expense` bucket. Once checks rebucket, they appear in Expenses without UI formula changes.

### Outliers (this story)

| Kind | Rule |
|------|------|
| `unrecognized_funds_paid` | `action == "Funds Paid"` and not a Schwab One check |

Feat-020 adds `uncategorized` for expense rows on the Uncategorized category.

## Acceptance Criteria

- [x] `Funds Paid` + Schwab One check description classifies as `expense` and is included in period expense cents
- [x] `Funds Paid` that does not match the check pattern stays `other` and is **not** in expense totals
- [x] Existing DB rows reclassify on open
- [x] Tests cover spacing/case variants and a non-check Funds Paid
- [x] Activity highlights unrecognized Funds Paid; Dashboard shows a count and can open that filter
- [x] Empty Activity still shows guidance (no blank table)

## UX Specification

**Design contract:** `docs/agents/ui-design-system.md`, `docs/agents/ux-principles.md`.

### Flows

1. Trustee imports JSON containing Schwab One checks → Dashboard YTD **Expenses** includes those amounts.
2. Trustee opens **Activity** → unrecognized Funds Paid rows show a **Needs attention** badge (not color-only).
3. Trustee clicks Dashboard outlier summary → Activity loads with **Needs attention** filter.

### States

| View | Empty | Loading | Error | Populated |
|------|-------|---------|-------|-----------|
| Dashboard outlier line | Hidden when count is 0 | N/A (sync Wails; show prior layout) | Inline error on dashboard | “N transactions need attention” + button |
| Activity filter Needs attention | Empty state: “No unrecognized items. New Funds Paid types will show up here.” | N/A | Inline error + retry Load | Highlighted rows with badge |

### Layout

Dashboard: existing stats; below stats, optional alert panel (border `--color-border`, accent left or badge text — not a toast). Activity: existing table + Bucket select includes **Needs attention**.

### Interaction rules

- Filter via existing Load pattern.
- Badge text “Unrecognized Funds Paid” plus row class; color is not the only signal.
- Desktop only; light theme as product default.
- Nav buttons remain ≥ padding of `--space-2`/`--space-3`.

### UX acceptance criteria

- [x] Zero outliers: no alarm panel on Dashboard
- [x] Activity empty filter explains what will appear later

## Agent execution context

Go classify + store + thin Wails UI. No HTTP/SDK.

## Agent Implementation Plan

1. Change `classify.Classify` to `(action, description string)`; update `importdata.normalize` and `store.reclassifyBuckets` (SELECT description).
2. Add `IsSchwabOneCheck` + tests (spaces, case, extra text, non-match).
3. Extend `store.Transaction` with `OutlierKind`; `ListTransactions` supports `bucket=outliers`.
4. `GetStatus` includes `outlierCount`.
5. Activity + Dashboard UI; CSS class `.outlier` using tokens (e.g. muted border + badge), no new hex except existing error surface if reused.
6. Fixture: small JSON or direct store insert for Funds Paid check vs wire.
7. `gofmt`; `go test ./...`

**Branch:** `feat/epic-018-budget-debts-quarterly` (shared epic branch).

## Links / Refs

- Parent [epic-018](epic-018-budget-categories-debts-and-quarterly-pa.md)
- `internal/classify/classify.go`

## Change Log

- 2026-09-03: Created and shaped
- 2026-09-03: Implemented on shared epic branch
- 2026-12-13: Closed onto main. Schwab One checks classify as expenses; other Funds Paid stay other.
