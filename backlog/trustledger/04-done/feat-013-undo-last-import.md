---
status: done
title: "Undo last import (remove that batch’s transactions)"
type: feature
priority: high
effort: S
pillar: ledger
id: feat-013
labels: [import, undo]
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-08-06
last_updated: 2026-08-06
---

## Goal / Outcome

After a bad or sample import, remove the **most recent import batch** and all transactions inserted by that batch, without wiping the whole database.

## UX Specification

- **Import** screen: primary secondary action “Undo last import” (disabled when no imports).
- Confirm via native dialog: filename, inserted count, irreversible for that batch.
- Balance snapshots left as-is (user can re-set); mention in dialog copy.
- Empty / success: history refreshes; dashboard counts update on next visit.

## Agent Implementation Plan

1. `store.UndoImport(batchID)` — delete transactions with that `import_batch_id`, then the batch row.
2. `store.LatestImport()` helper; `App.UndoLastImport()` uses latest id + MessageDialog confirm in UI (or confirm flag from frontend after `confirm()`).
3. Wire Import history UI button; tests for undo then re-import inserts again.
4. Prefer frontend `confirm()` for simplicity (already desktop webview).

## Acceptance Criteria

- [x] Undo last import removes only that batch’s rows
- [x] Earlier imports remain
- [x] Re-importing the same file after undo inserts rows again
- [x] Confirmation required before undo

## Change Log

- 2026-08-06: Created plan-ready for autonomous delivery
- 2026-08-06: Autonomous delivery — implemented and closed
