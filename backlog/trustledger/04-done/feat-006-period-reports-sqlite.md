---
status: done
title: "Period report engine + save reports in SQLite"
type: feature
priority: high
effort: L
pillar: reporting
id: feat-006
labels: [reports, sqlite]
parent: epic-001
phase: 5
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-08-06
last_updated: 2026-08-06
---

## Goal / Outcome

Compute period reports (month / year / custom range) with headline **income**, **expenses**, **account balance**; persist immutable snapshots in SQLite for history reopen.

## High-Level Sketch

- Filters on trade date
- Totals + optional breakdowns (income by symbol; expense lines)
- `saved_reports` (and detail blob/tables) — **no filesystem reports folder**
- Reopen returns the same snapshot even if ledger later grows

## Acceptance Criteria

- [ ] July 2026 report from sample data has correct income/expense filters (`as of` dates included)
- [ ] Saving a report writes only to SQLite
- [ ] Loading saved report id returns stored totals, not a live recompute
- [ ] Go tests cover save/load round-trip

## Links / Refs

- [docs/research/research.md](../../../docs/research/research.md)

## Change Log

- 2026-08-06: Seeded


## Agent Implementation Plan

Delivered as part of autonomous MVP arc (epic-001). See docs/project-history/trustledger/2026-08-06_epic-001.md and source tree.
- 2026-08-06: Autonomous delivery — implemented and closed
