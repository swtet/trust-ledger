---
backlog_item: feat-023
---

# feat-023: Expense type rules and debt fixes

## Summary

The trustee can mark an `other`-bucket outflow as an expense from Activity, either for that row or as a saved rule, without a code change. Debt Edit updates notes and appends an outstanding balance only when the amount changes. The dashboard outstanding-debt total is the latest balance of every active debt. Confirms are inline because browser dialogs do nothing on macOS under Wails v2.13.

## Backlog

- Item: [feat-023](../../backlog/trustledger/04-done/feat-023-expense-type-rules-and-debt-fixes.md)

## Decisions

- Built-in classification always wins. A sticky flag or a trustee rule never overrides `classify.Classify` when that bucket is not `other`.
- Only negative amounts whose built-in bucket is `other` can be counted. Credits such as `Auto S1 Credit` stay out of expense totals.
- `Funds Paid` rules require a description snippet of at least 3 characters so an Action-only rule cannot sweep wires and Schwab One checks together.
- A matching rule or a one-row choice sets `user_expense`. Removing a rule does not rewrite rows already counted.
- Rules do not assign a budget category. New expense rows land on Uncategorized.
- Dashboard debt is all-time for active debts. Reports still use `DebtsAsOf` (balances on or before the period end).
- Mark paid off writes $0.00 at the later of today and the latest balance date, so a future-dated balance cannot hide the paid-off amount.
- As-of defaults use the local calendar date, not UTC.

## Code map

- `internal/classify/classify.go` — `DescriptionSensitive`, `BuiltInExpenseTypes`
- `internal/store/rules.go` — schema v3, resolver, rule CRUD
- `internal/store/store.go` — import and reopen apply the resolver
- `internal/store/debts.go` — `UpdateDebt`, paid-off date, active-debt total
- `app.go` — Wails methods and dashboard net available
- `frontend/src/main.js` — Count as expense, inline confirms, debt Edit

## Rollout

Schema v3 runs on every open after v2: `transactions.user_expense` and `classification_rules`. It is idempotent. CI builds with `-skipbindings`, so the regenerated `frontend/wailsjs` files ship with the change. Reset all data deletes expense rules.

## Limits

- No per-row control to mark an expense back to `other`.
- macOS dialog behavior is covered by inline confirms; a Mac install still needs a manual pass of Edit, Mark paid off, Delete, Remove rule, and Count as expense.
- Activity review filters are feat-024.
