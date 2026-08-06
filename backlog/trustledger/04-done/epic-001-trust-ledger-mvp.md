---
status: done
title: "Trust ledger MVP — import, report, Wails app"
type: epic
priority: high
effort: XL
pillar: platform
id: epic-001
labels: [trust-ledger, mvp, wails, sqlite]
blocked: false
phases:
  - feat-002
  - feat-003
  - feat-004
  - feat-005
  - feat-006
  - feat-007
  - feat-008
  - feat-009
  - feat-010
  - chore-011
plan_ready_basis: shaped
plan_ready_verified_at: 2026-08-06
last_updated: 2026-08-06
---

## Goal / Outcome

Ship a **bundled Go + Wails** desktop app that two users can run on Windows or macOS to:

1. Periodically import Schwab-style JSON transaction exports with **dedupe**
2. See **income (credits)**, **expenses (debits)**, and **current account balance** (manual)
3. Generate **period reports** and **reopen** them from **SQLite** (no reports folder on disk)

## High-Level Sketch

```
JSON import → fingerprint dedupe → SQLite
                ↓
         classify income/expense
                ↓
    report engine → saved_reports (SQLite)
                ↓
         Wails UI (dashboard, import, activity, reports)
```

Research: [docs/research/research.md](../../../docs/research/research.md)

## Phase order

| Phase | Id | Focus |
|------:|----|--------|
| 1 | feat-002 | Go module + SQLite bootstrap |
| 2 | feat-003 | JSON import parse + sample fixture |
| 3 | feat-004 | Dedupe / reconcile + fabricated overlap tests |
| 4 | feat-005 | Classify income/expenses + balance snapshots |
| 5 | feat-006 | Period report engine + persist reports in DB |
| 6 | feat-007 | Wails shell + dashboard |
| 7 | feat-008 | Import UI (preview, optional balance, commit) |
| 8 | feat-009 | Activity + Reports UI (generate + history) |
| 9 | feat-010 | Bundled Windows/macOS build |
| 10 | chore-011 | Smoke checklist + docs polish |

## Locked defaults (v1)

- Journal → transfer (not expense)
- Balance on import → optional
- Trust name → configurable; default "Living Trust"
- Reports → SQLite only
- Overlap coverage → fabricated fixtures until a second real export exists

## Out of scope (this epic)

- Positions / lots / market-value calculation
- Live broker API
- Cloud / multi-user
- PDF/HTML export as system of record (optional later — icebox)

## Acceptance Criteria

- [ ] All phase stories done or explicitly deferred
- [ ] Sample JSON imports idempotently; fabricated overlap skips duplicates
- [ ] Beneficiary can view income, expenses, balance for a period and reopen a saved report from the DB
- [ ] App runnable as a bundled binary on Windows and macOS for the two-person audience

## Links / Refs

- [docs/research/research.md](../../../docs/research/research.md)
- [docs/research/schema-notes.md](../../../docs/research/schema-notes.md)
- Helix personal scratch: `research/personal/ledger-app/`

## Change Log

- 2026-08-06: Seeded from research


## Agent Implementation Plan

Delivered as part of autonomous MVP arc (epic-001). See docs/project-history/trustledger/2026-08-06_epic-001.md and source tree.
- 2026-08-06: Autonomous delivery — implemented and closed
