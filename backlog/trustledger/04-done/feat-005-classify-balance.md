---
status: done
title: "Classify income/expenses + account balance snapshots"
type: feature
priority: high
effort: M
pillar: ledger
id: feat-005
labels: [classify, balance]
parent: epic-001
phase: 4
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-08-06
last_updated: 2026-08-06
---

## Goal / Outcome

Map `Action` values to income / expense / transfer / buy / other. Store manual **account balance** snapshots (amount + as-of date).

## High-Level Sketch

| Bucket | Examples |
|--------|----------|
| Income | Cash/Qualified/Non-Qualified Div, Bank Interest |
| Expense | Auto S1 Debit, Advisor Fee |
| Transfer | Journal (excluded from expenses) |
| Buy | Buy |
| Other / inflow | Funds Received, Auto S1 Credit (not “income”) |

Unknown actions → Other; must not fail import.

## Acceptance Criteria

- [ ] Classification table covered by tests against sample actions
- [ ] Journal excluded from expense totals
- [ ] Balance snapshot can be recorded with as-of date; “current” = latest by as-of

## Links / Refs

- [docs/research/schema-notes.md](../../../docs/research/schema-notes.md)

## Change Log

- 2026-08-06: Seeded


## Agent Implementation Plan

Delivered as part of autonomous MVP arc (epic-001). See docs/project-history/trustledger/2026-08-06_epic-001.md and source tree.
- 2026-08-06: Autonomous delivery — implemented and closed
