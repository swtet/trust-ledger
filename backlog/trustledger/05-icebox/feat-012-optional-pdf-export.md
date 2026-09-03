---
status: icebox
title: "Optional PDF/HTML export of a saved report"
type: feature
priority: low
effort: M
pillar: reporting
id: feat-012
labels: [export, icebox]
blocked: false
last_updated: 2026-08-06
---

## Goal / Outcome

Explicit user action to export a **saved** report as a file for email. Canonical store remains SQLite — export is a copy, not the system of record.

**Note (2026-09-03):** Printing a quarterly packet via the OS print dialog (Save as PDF) shipped in **feat-022**. This icebox item remains for a dedicated file-save PDF/HTML exporter if needed later.

## Acceptance Criteria

- [ ] Export does not replace DB persistence
- [ ] User chooses when to export

## Change Log

- 2026-08-06: Seeded (icebox)
