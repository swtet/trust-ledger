---
backlog_item: epic-018
---

# epic-018: Budget categories, debts, and quarterly packets

## Summary

Trust Ledger now treats Schwab One checks (`Funds Paid` + check description) as expenses, lets the trustee assign **budget categories** and **notes** on Activity, tracks **dated outstanding debts**, and generates a **calendar-quarter** packet (income, expenses by category, debts, net available) that can be saved in SQLite and printed via the OS print dialog (Save as PDF).

## Backlog

- Epic: `backlog/trustledger/03-in-progress/epic-018-budget-categories-debts-and-quarterly-pa.md`
- Children: feat-019, feat-020, feat-021, feat-022

## Decisions

- Accounting **bucket** (income/expense/…) stays Action-based; **category** is a separate budget label.
- Only Schwab One checks are auto-expensed among `Funds Paid`; other Funds Paid stay `other` and are highlighted as outliers.
- Debts are incurred amounts to disclose, not a legal-liability subsystem. Outstanding is a dated series; reports use the latest `as_of` on or before period end.
- No in-app PDF library: `window.print()` / Save as PDF. Canonical store remains SQLite (`feat-012` still icebox).
- Debts have a left-nav page; categories are managed from Activity.

## Code map

| Area | Path |
|------|------|
| Check classify | `internal/classify` (`IsSchwabOneCheck`, `Classify(action, description)`) |
| Quarters | `internal/period` |
| Categories / notes / outliers | `internal/store/categories.go`, `ListTransactions` filter `outliers` |
| Debts | `internal/store/debts.go` (`DebtsAsOf`) |
| Period packet | `store.PeriodTotals` (category rollup, debts, net available, balance as of `to`) |
| UI | `frontend/src/main.js` — Activity, Debts, Reports packet + print CSS |

## Rollout / operations

On app open, `migrateV2` adds `category_id` / `note`, category and debt tables, seeds categories, and reclassifies existing rows. Local DB: `%AppData%\trust-ledger\trust-ledger.db` (Windows).

## Limits and follow-ups

- No auto-categorize rules or budget targets
- No linking imported payments to reduce a debt
- Optional file PDF export remains `feat-012`
