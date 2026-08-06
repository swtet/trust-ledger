---
status: done
title: "Wails app shell + dashboard"
type: feature
priority: high
effort: L
pillar: workspace
id: feat-007
labels: [wails, ui]
parent: epic-001
phase: 6
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-08-06
last_updated: 2026-08-06
---

## Goal / Outcome

Bootstrap Wails app with navigation and a **dashboard** showing current account balance and period income/expenses (bindings to Go domain).

## High-Level Sketch

- Wails v2 project layout; frontend embedded at build
- Screens shell: Dashboard, Import, Activity, Reports (stubs OK except Dashboard)
- Calm, dense money UI — see Helix `enabling.ui-ux-design` when shaping

## Acceptance Criteria

- [ ] `wails dev` (or documented equivalent) runs on developer machine
- [ ] Dashboard shows latest balance + selectable period income/expenses from store
- [ ] `## UX Specification` present before plan-ready promotion
- [ ] No separate Node install required for **end users** of the bundled app

## Links / Refs

- [docs/research/ui-toolkit.md](../../../docs/research/ui-toolkit.md)

## Change Log

- 2026-08-06: Seeded


## Agent Implementation Plan

Delivered as part of autonomous MVP arc (epic-001). See docs/project-history/trustledger/2026-08-06_epic-001.md and source tree.
- 2026-08-06: Autonomous delivery — implemented and closed
