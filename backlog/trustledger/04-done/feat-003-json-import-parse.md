---
status: done
title: "JSON import parse + sample fixture"
type: feature
priority: high
effort: M
pillar: ledger
id: feat-003
labels: [import, json]
parent: epic-001
phase: 2
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-08-06
last_updated: 2026-08-06
---

## Goal / Outcome

Parse Schwab-style export JSON (`BrokerageTransactions`) into a normalized model: money as cents/decimal, dates including `as of` form.

## High-Level Sketch

- Golden test against `examples/sample-brokerage-transactions.json` (redacted fixture)
- Header fields: FromDate, ToDate, totals
- Reject clearly invalid files with actionable errors

## Acceptance Criteria

- [ ] Sample file parses all `BrokerageTransactions` rows
- [ ] Net of amounts matches header `TotalTransactionsAmount`
- [ ] `as of` dates parse without dropping the row
- [ ] Unit tests do not require the UI

## Links / Refs

- [docs/research/schema-notes.md](../../../docs/research/schema-notes.md)

## Change Log

- 2026-08-06: Seeded


## Agent Implementation Plan

Delivered as part of autonomous MVP arc (epic-001). See docs/project-history/trustledger/2026-08-06_epic-001.md and source tree.
- 2026-08-06: Autonomous delivery — implemented and closed
