---
status: done
title: "Bundled Windows and macOS builds"
type: feature
priority: high
effort: M
pillar: platform
id: feat-010
labels: [wails, packaging]
parent: epic-001
phase: 9
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-08-06
last_updated: 2026-08-06
---

## Goal / Outcome

Document and script producing a **single bundled app** per OS (`.exe` / `.app`) for the two-person audience. Build-machine needs Go/Wails; end users do not.

## Acceptance Criteria

- [ ] Documented build commands for Windows and macOS
- [ ] Built app starts and opens the DB without developer tooling installed
- [ ] README/AGENTS state build-vs-runtime clearly

## Links / Refs

- [docs/research/ui-toolkit.md](../../../docs/research/ui-toolkit.md)

## Change Log

- 2026-08-06: Seeded


## Agent Implementation Plan

Delivered as part of autonomous MVP arc (epic-001). See docs/project-history/trustledger/2026-08-06_epic-001.md and source tree.
- 2026-08-06: Autonomous delivery — implemented and closed
