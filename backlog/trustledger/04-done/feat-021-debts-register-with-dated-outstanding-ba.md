---
status: done
title: "Debts register with dated outstanding balances"
type: feature
priority: high
effort: M
pillar: ledger
id: feat-021
labels: [debts, nav]
parent: epic-018
depends_on:
  - feat-020
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-09-03
last_updated: 2026-12-13
---

## Open Questions / Risks

- [x] These are incurred debts to disclose (beneficiary must see cash vs already-spent), not trust-legal liabilities.
- [x] Outstanding is dated: quarterly reports (feat-022) use the latest `as_of` **on or before** quarter end.
- [x] Columns: name, original amount, outstanding, due date, notes, status (active / paid off).
- [x] Own **left-nav** item **Debts**. No payment linking from imported transactions.

## Goal / Outcome

Trustee maintains a debt register so reports can show “$100K in the trust, $60K already spoken for.”

## High-Level Sketch

```
debts(id, name, original_cents, due_date, notes, status, created_at)
debt_balances(id, debt_id, as_of, outstanding_cents, created_at)
```

Creating a debt requires initial outstanding + as-of date. Updates append a new balance row (history preserved).

`OutstandingAsOf(date)` per debt: latest balance with `as_of <= date`. If none, omit from that as-of set.

## Detailed Design Notes

- Money: integer cents; parse via `money.Parse`.
- Paid off: status `paid_off` and outstanding 0 as-of that date (append balance row).
- ResetAll deletes debts and balances.
- Dashboard: optional compact “Outstanding debts” using latest balances (current), not blocking this story’s AC if only Debts page + API exist — **do** show a Dashboard stat for current outstanding total so money-first principle holds.

## Acceptance Criteria

- [x] Left nav includes **Debts** between Activity and Reports
- [x] Trustee can add a debt (name, original, outstanding, as-of, optional due date, notes)
- [x] Trustee can record a new outstanding amount with as-of date
- [x] Trustee can mark paid off (outstanding 0)
- [x] `OutstandingAsOf(date)` returns latest balance on/before date; debts with no balance on/before date are omitted
- [x] Empty Debts page explains why to add debts (beneficiary reporting) + primary **Add debt**
- [x] Delete debt: confirm; removes debt and its balance history
- [x] Tests cover dated lookup (two balances, pick the right one) and omit-if-no-as-of

## UX Specification

**Design contract:** `docs/agents/ui-design-system.md`, `docs/agents/ux-principles.md`.

### Flows

1. Nav **Debts** → list → **Add debt** form → save → row appears.
2. **Update outstanding** on a row → as-of + amount → new history point.
3. **Mark paid off** → confirm → status paid off, outstanding $0.00 as of today (or entered date).
4. **Delete** → confirm destructive.

### States

| View | Empty | Loading | Error | Populated |
|------|-------|---------|-------|-----------|
| Debts list | Guidance + Add debt | N/A | Inline error | Table: name, original, outstanding (latest), as-of, due, status, notes, actions |
| Add/update form | — | — | Validation next to fields (amount, as-of required) | — |

### Layout

```
nav: Dashboard | Import | Activity | Debts | Reports
main:
  h1 Debts
  [Add debt]  (primary)
  table or empty
```

Add form: one panel, not nested cards. Amounts mono, right-aligned.

### Interaction rules

- Destructive: confirm delete and mark paid off.
- Paid-off rows remain visible (muted label) so history is not silent; filter later is out of scope.
- Keyboard: tab through form; Enter submits add/update.
- Light theme, desktop.

### UX acceptance criteria

- [x] Empty state is not a blank table
- [x] Primary action is Add debt
- [x] Status “Paid off” is text, not color-only

## Agent execution context

No HTTP. New Wails methods + frontend page `debts`.

## Agent Implementation Plan

1. Schema `debts` + `debt_balances`; migrate with feat-020 version bump if not already 2 — use sequential `schema_version` (2 for categories/notes, 3 for debts **or** single migration 2 that feat-020 starts and feat-021 extends). Prefer **one migrate()** that creates all epic-018 tables so partial deploys are safe: feat-019 may only use classify; feat-020/021/022 add tables in the same `migrate()` as the epic is one branch. On a single branch, implement schema in feat-020 and extend in feat-021 in the same `migrate()` function.
2. Store APIs: ListDebts (with current outstanding), CreateDebt, AddDebtBalance, SetDebtStatus, DeleteDebt, DebtsAsOf(date).
3. `GetStatus` currentDebtOutstanding for Dashboard.
4. Frontend Debts page + nav.
5. Tests; `gofmt`.

**Branch:** shared epic branch.

## Links / Refs

- Parent [epic-018](epic-018-budget-categories-debts-and-quarterly-pa.md)

## Change Log

- 2026-09-03: Created and shaped
- 2026-09-03: Implemented on shared epic branch
- 2026-12-13: Closed onto main. Dated debt register is in the app. Correcting an earlier as-of date is a follow-up.
