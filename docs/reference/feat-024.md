---
backlog_item: feat-024
---

# feat-024: Activity review filters

## Summary

Activity has two tabs. Needs attention is every outflow not yet counted as an expense, plus uncategorized expenses, with no date window. The trustee can scope that list to an import, hide whole types, search, and dismiss a row as not an expense. After an import, the dashboard shows a one-time banner for that batch.

## Backlog

- Item: [feat-024](../../backlog/trustledger/03-in-progress/feat-024-activity-review-filters.md)

## Decisions

- One Go predicate defines Needs attention. The dashboard count, the tab count, and the attention view use it.
- Dismiss (`not_expense`) keeps the row as `other` and beats a later expense rule. Undo clears the flag.
- Hidden types persist in `settings`. Other filters last for the session. Reset all data clears the setting.
- The attention view ignores dates, hidden types, and category so it can reach zero.
- Results cap at 1,000 rows.

## Code map

- `internal/store/query.go` — schema v4, `QueryTransactions`, `UncountedByAction`, hidden types
- `internal/store/rules.go` — resolver and rule application skip dismissed rows
- `frontend/src/main.js` — tabs, filters, chips, import banner

## Limits

- No per-Action “never ask about this type.”
- No saved named views or column sorting.
- Screenshots of the live window were not captured in this session.
