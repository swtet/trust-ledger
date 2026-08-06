---
status: done
title: "Go module + SQLite store bootstrap"
type: feature
priority: high
effort: M
pillar: platform
id: feat-002
labels: [go, sqlite]
parent: epic-001
phase: 1
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-08-06
last_updated: 2026-08-06
---

## Goal / Outcome

Create the Go module layout, embed/open SQLite, and migrate empty schema scaffolding for transactions, imports, balances, and saved reports (tables may be filled by later stories).

## High-Level Sketch

- `go.mod` module path (e.g. `github.com/<user>/trust-ledger` — confirm with remote name)
- Packages: `internal/store`, `cmd` stub or library-first
- Pure-Go SQLite preferred (`modernc.org/sqlite`) for easier cross-compile
- Data directory configurable; default under user app data

## Acceptance Criteria

- [ ] `go test ./...` passes with store open/migrate smoke test
- [ ] Schema migrations are versioned and idempotent
- [ ] README notes where the DB file lives

## Links / Refs

- [docs/research/research.md](../../../docs/research/research.md)

## Change Log

- 2026-08-06: Seeded


## Agent Implementation Plan

Delivered as part of autonomous MVP arc (epic-001). See docs/project-history/trustledger/2026-08-06_epic-001.md and source tree.
- 2026-08-06: Autonomous delivery — implemented and closed
