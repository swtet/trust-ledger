---
status: done
title: "Import UI — preview, optional balance, commit"
type: feature
priority: high
effort: M
pillar: workspace
id: feat-008
labels: [wails, import, ui]
parent: epic-001
phase: 7
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-08-06
last_updated: 2026-08-06
---

## Goal / Outcome

UI to choose a JSON file, preview new vs duplicate rows, optionally enter account balance + as-of, commit import, show import history.

## Acceptance Criteria

- [ ] File picker → parse errors shown clearly
- [ ] Preview shows new / already-present counts (and sample rows)
- [ ] Optional balance fields; blank leaves prior balance unchanged
- [ ] Commit persists via domain APIs; history lists past imports
- [ ] `## UX Specification` before plan-ready

## Links / Refs

- feat-003, feat-004, feat-005

## Change Log

- 2026-08-06: Seeded


## Agent Implementation Plan

Delivered as part of autonomous MVP arc (epic-001). See docs/project-history/trustledger/2026-08-06_epic-001.md and source tree.
- 2026-08-06: Autonomous delivery — implemented and closed
