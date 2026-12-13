---
status: done
title: "Expense categories and transaction notes on Activity"
type: feature
priority: high
effort: L
pillar: ledger
id: feat-020
labels: [categories, notes, activity]
parent: epic-018
depends_on:
  - feat-019
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-09-03
last_updated: 2026-12-13
---

## Open Questions / Risks

- [x] Category is separate from accounting bucket. Seed: Uncategorized (default, not deletable), Insurance, Taxes, Gas, Electric, Utilities (Other). Rename allowed.
- [x] Assign category and notes **after import** on Activity.
- [x] Delete in-use category: reassign those rows to Uncategorized, then delete (confirm).
- [x] No split transactions; one category per expense row. Non-expenses: category N/A.

## Goal / Outcome

Trustee can bucket expenses (insurance, gas, electric, taxes, …) and attach a note to any imported row so later quarterly reports can show **expenses by category**.

## High-Level Sketch

- Table `expense_categories`; `transactions.category_id`, `transactions.note`.
- New expenses default to Uncategorized.
- Activity: category `<select>` on expense rows; note field; **Manage categories** panel (add/rename/delete).
- Outlier: expense + Uncategorized **or** feat-019 unrecognized Funds Paid.
- Period totals: `expenseByCategory[]` (feat-022 consumes for quarterly UI; this story exposes data on `PeriodTotals` so Dashboard/Reports can show a simple breakdown).

## Detailed Design Notes

### Schema (migration schema_version 2, shared with later stories — add columns/tables incrementally)

```
expense_categories(id, name UNIQUE, sort_order, is_uncategorized, created_at)
transactions.category_id INTEGER NULL FK
transactions.note TEXT
```

ResetAll reseeds categories.

### APIs

- `ListCategories`, `CreateCategory(name)`, `RenameCategory(id, name)`, `DeleteCategory(id)`
- `UpdateTransaction(id, categoryId, note)` — only these fields; reject category on non-expense
- `PeriodTotals` includes `expenseByCategory: [{id, name, cents, amount}]` for expense bucket only (Uncategorized included)

## Acceptance Criteria

- [x] Seeded categories present on fresh DB; Uncategorized cannot be deleted
- [x] Trustee can add, rename, and delete categories (delete reassigns to Uncategorized after confirm)
- [x] Activity lets trustee set category (expenses) and note (any row); persists and reloads
- [x] New imported expenses default to Uncategorized
- [x] Uncategorized expenses count as outliers together with unrecognized Funds Paid
- [x] `PeriodTotals` returns expense totals by category
- [x] Tests: seed, rename uniqueness, delete reassign, default category on import, notes round-trip

## UX Specification

**Design contract:** `docs/agents/ui-design-system.md`, `docs/agents/ux-principles.md`.

### Flows

1. Trustee opens **Activity** → expense rows show Category select + Note input; changes save on select change / note blur.
2. Trustee clicks **Manage categories** → panel lists names; Add; Rename inline; Delete with confirm if rows would move to Uncategorized.
3. Dashboard **Needs attention** includes uncategorized expenses.

### States

| View | Empty | Loading | Error | Populated |
|------|-------|---------|-------|-----------|
| Activity table | Existing empty guidance | N/A | Inline error | Dense table; category + note columns |
| Manage categories | Always has Uncategorized; “Add category” primary | N/A | Inline validation (duplicate name) | List + actions |
| Category select on buy/income | Disabled “—” | — | — | — |

### Layout

Activity filters row unchanged + Manage categories (secondary). Table columns: Date, Action, Description, Bucket, Category, Note, Amount. Manage panel below filters or in a dialog: short focused task → **dialog/panel**, not a nav page.

```
[From] [To] [Bucket] [Load]          [Manage categories]
table...
```

### Interaction rules

- Delete category: `confirm()` naming the category and that rows become Uncategorized.
- Duplicate name: inline error, do not close panel.
- Escape closes manage panel; focus returns to Manage button.
- Notes: unconstrained text; trim; empty allowed.
- Light theme; desktop.

### UX acceptance criteria

- [x] Categories are not a left-nav item
- [x] Empty note is allowed; Uncategorized is visible as a real option
- [x] Outlier badge for uncategorized expenses: text “Uncategorized”, not color-only

## Agent execution context

SQLite migration + Wails bindings. Update `frontend/wailsjs/go/main/App.js` and `App.d.ts` by hand if `wails generate` is not run.

## Agent Implementation Plan

1. Migrate schema; seed categories; default `category_id` for expense rows on import and reclassify.
2. Store CRUD + `UpdateTransaction`; include category/note/outlierKind in `ListTransactions`.
3. Extend `PeriodTotals` with by-category rollup (absolute expense cents).
4. Activity UI + manage panel; Dashboard outlier count includes uncategorized.
5. Tests; `gofmt`.

**Branch:** shared epic branch.

## Links / Refs

- Parent [epic-018](epic-018-budget-categories-debts-and-quarterly-pa.md)
- [feat-019](feat-019-classify-schwab-one-checks-as-expenses.md)

## Change Log

- 2026-09-03: Created and shaped
- 2026-09-03: Implemented on shared epic branch
- 2026-12-13: Closed onto main. Categories, notes, and category totals are in the app.
