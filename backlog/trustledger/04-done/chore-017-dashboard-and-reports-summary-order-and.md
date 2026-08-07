---
status: done
title: "Dashboard and reports summary order and lifetime contributions"
type: chore
priority: high
effort: S
pillar: ledger
id: chore-017
labels: [dashboard, reports]
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-08-06
last_updated: 2026-08-06
---

## Goal / Outcome

Dashboard and Reports use the same summary order and contribution semantics:

1. Contributions (lifetime)
2. Income (YTD on dashboard / selected period on reports)
3. Expenses rollup (same period as income)
4. Balance

## Acceptance Criteria

- [x] Contributions in totals are lifetime (all `Funds Received`), not limited to YTD/period
- [x] Shared summary order on Dashboard and Reports: Contributions → Income → Expenses → Balance
- [x] Unit test: period totals with a mid-year from-date still return full lifetime contributions

## UX Specification

Same four-stat row on Dashboard and Reports (preview + saved open). Label “Contributions” (not “YTD contributions”). Expense rollup unchanged.

## Agent Implementation Plan

1. `PeriodTotals`: compute contributions with no date filter; income/expense/transfer stay period-scoped.
2. Frontend: one `summaryStatsHTML` helper used by dashboard + reports.
3. Test + close + commit on feat-016 branch; rebuild/relaunch. No push.

## Change Log

- 2026-08-06: Created and shaped
- 2026-08-06: Implemented and closed; push deferred
