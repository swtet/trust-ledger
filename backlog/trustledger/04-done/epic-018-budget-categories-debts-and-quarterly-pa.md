---
status: done
title: "Budget categories, debts, and quarterly packets"
type: epic
priority: high
effort: XL
pillar: reporting
id: epic-018
labels: [budget, debts, quarterly, reports]
blocked: false
phases:
  - feat-019
  - feat-020
  - feat-021
  - feat-022
  - feat-023
  - feat-024
plan_ready_basis: shaped
plan_ready_verified_at: 2026-09-03
last_updated: 2026-12-13
---

## Open Questions / Risks

- [x] Funds Paid: classify **Schwab One checks only** (description match, extra spaces / minor variants). Other Funds Paid stay `other` until the trustee marks them (see feat-023).
- [x] Outliers: **both** uncategorized expense checks **and** unrecognized `Funds Paid`.
- [x] Categories are **budget labels**, separate from accounting **bucket**. Seed a short renameable list.
- [x] Edit category and notes **after import** on Activity (including older rows).
- [x] Debts: incurred amounts to disclose to the beneficiary — not trust-legal liabilities. Dated outstanding (option B): latest balance on/before quarter end.
- [x] Quarters: **calendar**. Auto-generate current/previous/pick.
- [x] Print: OS **Print → Save as PDF**. No in-app PDF library. Canonical store remains SQLite.
- [x] No budget targets, no auto-categorize rules, no payment-linked debt pay-down.
- [x] Account value: best-effort latest balance snapshot on/before quarter end; always show **balance as of**.
- [x] Nav: **Debts** is its own left-nav item. Categories are managed from Activity, not a nav item.
- [x] Quarterly packet includes **income and expenses**, expenses by category, debts, and **net available = balance − outstanding debts**.

## Goal / Outcome

Expand Trust Ledger from brokerage import + income/expense totals into a trustee tool that:

1. Counts Schwab One **checks** as expenses (they currently land in `other`).
2. Lets the trustee **categorize** expenses and add **notes**.
3. Tracks **outstanding debts** so a beneficiary report never shows cash without the debts against it.
4. Generates **calendar-quarter** packets the trustee can save and print to PDF.

## High-Level Sketch

```
Import JSON
  → classify Action + description (Funds Paid + Schwab One Check → expense)
  → Activity: category + note; highlight outliers
Debts register (left nav)
  → dated outstanding balances
Reports
  → quarter picker → snapshot (income, expenses by category, debts, net available)
  → Print (window.print → Save as PDF)
```

## Phase order

| Phase | Id | Focus |
|------:|----|--------|
| 1 | feat-019 | Schwab One checks → expense; outlier highlighting |
| 2 | feat-020 | Expense categories + per-transaction notes on Activity |
| 3 | feat-021 | Debts register + dated outstanding |
| 4 | feat-022 | Quarterly packet + print |
| — | feat-023 | Trustee expense-type rules; debt edit; all-time dashboard debt total |
| — | feat-024 | Activity review filters: Needs attention to-do list, import scope, hidden types, search |

## Out of scope (this epic)

- Budget targets / envelopes / alerts
- Auto-categorize rules (remember pattern → category). [feat-023](../04-done/feat-023-expense-type-rules-and-debt-fixes.md) adds trustee rules that mark a transaction type as an expense; the trustee still picks the category.
- Linking imported payments to reduce a debt
- In-app PDF file generation (`feat-012` stays icebox)
- Positions / live broker sync

## Acceptance Criteria

- [x] All phase stories done or explicitly deferred
- [x] Checks in `SCHWAB ONE CHECK …` form count in expense totals
- [x] Trustee can categorize expenses, add notes, manage category names
- [x] Outstanding debts appear on quarterly reports; net available = balance − debts
- [x] Calendar quarter can be generated, saved in SQLite, and printed via the OS print dialog

## Agent execution context

Standalone Go + Wails app under `source/trust-ledger`. No Lyo HTTP/SDK. Design contract: `docs/agents/ui-design-system.md`, `docs/agents/ux-principles.md`.

## Agent Implementation Plan

Implement phases in order on one branch `feat/epic-018-budget-debts-quarterly`. Each child story has its own plan and UX spec. Do not skip feat-019 classification before totals/reports consume categories.

Solution reference: `docs/reference/epic-018.md` (epic-level) plus per-story `docs/reference/feat-019.md` … `feat-022.md` if the child is non-trivial; epic doc may summarize all four.

## Links / Refs

- Developer agreement (2026-09-03 chat): checks-only Funds Paid, outlier C, seeded categories, Activity edits, debts option B, calendar quarters, print dialog, income+expense packet, net available
- [docs/research/schema-notes.md](../../../docs/research/schema-notes.md)
- Icebox [feat-012](../05-icebox/feat-012-optional-pdf-export.md) — file export remains optional; print is feat-022
- Follow-on [feat-023](../04-done/feat-023-expense-type-rules-and-debt-fixes.md) — in-app expense types, debt notes and outstanding edit, all-time dashboard debt total
- Follow-on [feat-024](feat-024-activity-review-filters.md) — Activity review filters (after feat-023)

## Change Log

- 2026-09-03: Created and shaped
- 2026-12-01: Linked follow-on feat-023 (expense-type rules and debt fixes)
- 2026-12-02: Linked follow-on feat-024 (Activity review filters)
- 2026-12-05: feat-023 implemented and closed on `feat/feat-023-expense-rules-activity-filters`
- 2026-09-03: Implementation on branch `feat/epic-018-budget-debts-quarterly` from trustee agreement
- 2026-12-13: Closed onto main with feat-019 through feat-024. feat-012 stays icebox.
