---
status: done
title: "Import dedupe / reconcile + fabricated overlap tests"
type: feature
priority: high
effort: M
pillar: ledger
id: feat-004
labels: [dedupe, import]
parent: epic-001
phase: 3
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-08-06
last_updated: 2026-08-06
---

## Goal / Outcome

Idempotent import: content fingerprint per row; overlapping or repeated imports insert only new rows. Import audit recorded.

## High-Level Sketch

- Fingerprint = normalized date|action|symbol|description|qty|price|fees|amount|acctgRuleCd
- Preview counts: new / already present
- **Fabricate** overlapping JSON in testdata (agent/dev) — no second real export required

## Acceptance Criteria

- [ ] Import sample twice → second run inserts 0 rows
- [ ] Fabricated overlap fixture inserts only novel fingerprints
- [ ] Import batch metadata stored (filename, times, counts)

## Links / Refs

- [docs/research/research.md](../../../docs/research/research.md)

## Change Log

- 2026-08-06: Seeded


## Agent Implementation Plan

Delivered as part of autonomous MVP arc (epic-001). See docs/project-history/trustledger/2026-08-06_epic-001.md and source tree.
- 2026-08-06: Autonomous delivery — implemented and closed
