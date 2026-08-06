---
status: done
title: "Reset database (wipe all local data)"
type: feature
priority: high
effort: S
pillar: ledger
id: feat-014
labels: [reset, sqlite]
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-08-06
last_updated: 2026-08-06
---

## Goal / Outcome

One-click (with strong confirm) wipe of all local ledger data so the user can start clean after sample imports or experiments. Not a date-based rewind.

## UX Specification

- **Dashboard** (or Import): “Reset all data…” destructive control.
- Confirm dialog must state: deletes transactions, imports, balances, saved reports; trust name resets to default.
- After reset, UI shows empty state; DB file recreated/migrated fresh.

## Agent Implementation Plan

1. `store.ResetAll` or App closes DB, deletes `dbPath`, reopens via `store.Open`.
2. `App.ResetDatabase()` bound to frontend with `confirm()` double-check text.
3. Test: import → reset → counts zero → import works again.
4. Document in try-local.md.

## Acceptance Criteria

- [x] Reset clears transactions, imports, balances, saved reports
- [x] App remains usable; sample import works after reset
- [x] Confirmation required

## Change Log

- 2026-08-06: Created plan-ready for autonomous delivery
- 2026-08-06: Autonomous delivery — implemented and closed
