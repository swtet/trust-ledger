---
status: done
title: "Activity + Reports UI (generate and history)"
type: feature
priority: high
effort: L
pillar: workspace
id: feat-009
labels: [wails, reports, ui]
parent: epic-001
phase: 8
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-08-06
last_updated: 2026-08-06
---

## Goal / Outcome

Activity grid (filterable) and Reports screen: pick month/year/range → show income/expenses/balance → **Save** to SQLite → browse/open saved reports.

## Acceptance Criteria

- [ ] Activity filters by date range and action/bucket
- [ ] Generate report shows headline figures before save
- [ ] Save creates DB row; history reopen matches snapshot
- [ ] No reports written to a user Documents folder as system of record
- [ ] `## UX Specification` before plan-ready

## Links / Refs

- feat-006

## Change Log

- 2026-08-06: Seeded


## Agent Implementation Plan

Delivered as part of autonomous MVP arc (epic-001). See docs/project-history/trustledger/2026-08-06_epic-001.md and source tree.
- 2026-08-06: Autonomous delivery — implemented and closed
