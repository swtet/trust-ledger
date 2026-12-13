---
status: inbox
title: "Correct the as-of date on an existing debt"
type: bug
priority: medium
effort: M
pillar: ledger
id: "bug-025"
labels: [debts]
last_updated: 2026-12-13
blocked: false
---

## Open Questions / Risks

- [ ] None at this time.

## Goal / Outcome

The trustee can set the as-of date on a debt that was entered later than the debt began, without changing the outstanding amount.

Example: the balance entered on Dec 1 is the correct amount, and that amount should also appear on earlier quarterly reports. Edit today keeps the Dec 1 date, because a new balance is stored only when the amount changes, and an earlier date does not replace the later one.

## High-Level Sketch

- Let Edit change the as-of date of the current balance when the amount stays the same.
- A date earlier than today must become the date quarterly reports use.

## Detailed Design Notes

## Acceptance Criteria

- [ ] Saving the same outstanding amount with an earlier as-of date updates the date shown on Debts
- [ ] Quarterly reports for quarters ending after that date include the balance
- [ ] The dashboard outstanding total is unchanged when only the date changes

## Agent execution context

## Agent Implementation Plan

## Links / Refs

- Follows [feat-021](../04-done/feat-021-debts-register-with-dated-outstanding-ba.md) and [feat-023](../04-done/feat-023-expense-type-rules-and-debt-fixes.md)

## Change Log

- 2026-12-13: Created from trustee testing. Debts entered on Dec 1 could not be backdated to Jan 1.
