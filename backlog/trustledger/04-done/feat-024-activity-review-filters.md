---
status: done
title: "Activity review filters"
type: feature
priority: medium
effort: L
pillar: ledger
id: "feat-024"
labels: [activity, filters, ux]
parent: epic-018
depends_on:
  - feat-023
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-12-02
plan_ready_verified_by: agent
last_updated: 2026-12-13
---

## Open Questions / Risks

- [x] The interface must stay clean (developer, 2026-12-02): two tabs, one filter row, less-used filters behind **More filters**, and chips only when a filter is active. No row of toggle buttons.
- [x] **Needs attention** becomes the to-do list: outflows not yet counted as expenses (any Action, not only `Funds Paid`) plus uncategorized expenses. It ignores dates, so it matches the dashboard count.
- [x] **Not an expense** dismisses one row from Needs attention. It is per row, reversible (Undo), and expense rules skip dismissed rows. There is no per-Action dismiss.
- [x] Hidden types persist across restarts (SQLite `settings`). All other filters last for the session only.
- [x] Builds on feat-023: Count as expense, rules, `canCountAsExpense`, `descriptionSensitive`, the inline-confirm helper, and `localISODate()`.

## Goal / Outcome

The trustee can find what needs a decision without scrolling past dividends and buys:

1. One **Needs attention** list that contains everything awaiting a decision and can reach zero.
2. Scope any view to the **latest import** (or any earlier one) and jump there right after importing.
3. Hide whole types (Income, Contributions, Buys, …) once and have that stick.
4. Search, filter by category, and count a whole transaction type in one step.

## High-Level Sketch

```
Activity
  Tabs: Needs attention (n) | All transactions
  Filter row: Search · Import · Dates (All tab only) · More filters (All tab only)
  More filters panel: Show types (checkboxes) · Category
  Chips (only when active): Hidden types × · Category × · Type × · Clear filters
  Needs attention tab: "Not yet counted" by type → Count all as expenses / Review rows
  Rows: Count as expense (feat-023) · Not an expense · Undo

Import → Commit → Dashboard banner "N need attention" → Review this import
  → Activity, Needs attention, Import = that batch
```

## Detailed Design Notes

Ground truth on `feat/epic-018-budget-debts-quarterly` (commit `6e0f0e9`) as of 2026-12-02, **before** feat-023. Re-read after feat-023 lands; it changes `renderActivity`, the resolver, and `ListTransactions`.

### Today

- `renderActivity` (`frontend/src/main.js`) has one row: **From** (Jan 1), **To** (today), **Bucket** select (`all`, `outliers` shown as “Needs attention”, and each bucket), **Load**, and **Manage categories**. Only the bucket survives a re-render (`activityBucket`); From/To are rebuilt on every `render()`.
- `store.ListTransactions(from, to, bucket)` filters by trade date and one bucket. `bucket = 'outliers'` means (`Funds Paid` and `other`) or (expense and uncategorized).
- The dashboard alert uses `CountOutliers()` over **all dates**, but Activity’s Needs attention is limited to From/To. An uncategorized expense from last year is counted on the dashboard and invisible on Activity’s default view.
- Every transaction has `import_batch_id`. `ListImports()` returns batches newest first.
- `CommitImport` in the UI sends the trustee to the Dashboard with no summary of what the import added.
- The Windows ledger has 111 rows: 66 income or contributions and 31 buys. About 14 rows could ever need a decision.
- `settings(key, value)` exists. `ResetAll` deletes all settings and re-inserts the trust name.

### Needs attention (one definition)

A row needs attention when either:

- `bucket = 'other' AND amount_cents < 0 AND not_expense = 0` (an outflow not yet counted and not dismissed), or
- `bucket = 'expense' AND (category_id IS NULL OR category_id = <Uncategorized>)`.

After feat-023, the first clause is exactly the rows that offer **Count as expense**. Put the predicate in one Go helper and use it in `CountOutliers`, `outlierKind`, the attention view, and the per-import count. `outlierKind` becomes `not_counted` or `uncategorized`; the badge reads **Not counted** or **Uncategorized**. This replaces `unrecognized_funds_paid` (update the two assertions in `store_budget_test.go`).

### Not an expense

- Schema v4 (same idempotent pattern as feat-023’s v3, run after v3 on every open): `ALTER TABLE transactions ADD COLUMN not_expense INTEGER NOT NULL DEFAULT 0`. Set `schema_version` to `4`.
- `SetNotExpense(id, bool)`: allowed only on rows with `bucket = 'other'` and `amount_cents < 0`. It never changes the bucket.
- The feat-023 resolver keeps dismissed rows as `other`. `CreateExpenseRule`, `CountExpenseRuleMatches`, and **Only this transaction** skip or reject rows with `not_expense = 1`. A per-row decision beats a type rule.
- A dismissed row shows “Not an expense” and **Undo** in the category cell. Undo sets the flag back to 0, and the row returns to Needs attention.

### Querying

Add `store.QueryTransactions(f TransactionFilter) (*TransactionPage, error)`:

```go
type TransactionFilter struct {
	View          string   `json:"view"`          // "attention" | "all"
	Search        string   `json:"search"`        // description or action, case-insensitive
	ImportBatchID int64    `json:"importBatchId"` // 0 = all imports
	From          string   `json:"from"`          // all view only; "" = open
	To            string   `json:"to"`
	HiddenBuckets []string `json:"hiddenBuckets"` // all view only
	CategoryID    int64    `json:"categoryId"`    // all view only; 0 = any
	Action        string   `json:"action"`        // exact match on trimmed action
}

type TransactionPage struct {
	Rows      []Transaction `json:"rows"`
	Truncated bool          `json:"truncated"`
}
```

- Search uses `instr(lower(description), lower(?)) > 0 OR instr(lower(action), lower(?)) > 0`, so `%` and `_` need no escaping.
- Category implies `bucket = 'expense'`. The Uncategorized id also matches `category_id IS NULL`.
- Hidden buckets are validated against the known set (`income`, `inflow`, `transfer`, `buy`, `expense`, `other`) and applied as `bucket NOT IN (…)`.
- Action compares `trim(action) = ?`.
- The attention view ignores From/To, HiddenBuckets, and CategoryID.
- Order stays `trade_date DESC, id DESC`. Return at most 1,000 rows (query 1,001 to set `Truncated`).
- Keep `ListTransactions(from, to, bucket)` as a thin wrapper (`SavePeriodReport` and tests use it); its `outliers` bucket maps to the attention predicate.

### Not yet counted, by type

`UncountedByAction(importBatchID int64) ([]ActionCount, error)`: rows matching the first Needs attention clause, grouped by trimmed Action, with `{action, count, descriptionSensitive}`. Shown at the top of the Needs attention tab.

- Not description-sensitive: **Count all as expenses** → inline confirm (“Count all 14 Visa Purchase rows and future imports as expenses?”) → feat-023 `CreateExpenseRule(action, "")`. This is a bulk change that Remove rule does not undo, so it confirms.
- Description-sensitive (`Funds Paid`): **Review rows** sets the Action filter. The trustee decides row by row or with a description-contains rule.

### Import scope and the post-import banner

- `ImportBatch` gains `needsAttention` (count of attention rows in that batch), set by `CommitImport` after commit. `ListImports` does not compute it.
- After **Commit import**, the UI still goes to the Dashboard and shows a one-time banner in place of the general needs-attention alert: “Imported `file.json`: 23 new transactions, 5 need attention.” **Review this import** opens Activity → Needs attention → Import = that batch. With 0, the banner says “Nothing needs attention” and has no button. The banner clears on the next navigation.

### Filter state

- One module object `activityFilters` holds tab, search, import, dates preset, custom from/to, category, and action for the session. It replaces `activityBucket`.
- Hidden types load once from `settings` key `activity_hidden_buckets` (comma-separated) and save on every change. `ResetAll` already clears it.
- Dates presets (All tab): **This year** (default), **Last year**, **This quarter**, **Last quarter**, **All dates**, **Custom range**. Quarters come from the existing `GetQuarterBounds`. Years and today use `localISODate()`.
- Choosing an import on the All tab sets Dates to **All dates** (an import can include last December). The trustee can narrow it again.
- The dashboard’s **Review on Activity** sets tab = Needs attention and Import = All.

## Acceptance Criteria

- [x] Activity shows two tabs: **Needs attention (n)** and **All transactions**. n is the unfiltered count and equals the dashboard alert count
- [x] Needs attention lists outflows not yet counted (any Action) and uncategorized expenses across all dates. It excludes positive `other` rows (for example `Auto S1 Credit`) and dismissed rows
- [x] **Not an expense** removes a row from Needs attention without changing its bucket. **Undo** restores it. Expense rules and **Only this transaction** skip dismissed rows
- [x] Badges read **Not counted** and **Uncategorized**. The dashboard alert says “outflows not yet counted or uncategorized expenses”
- [x] **Search** filters both tabs by description or action, case-insensitive, as the trustee types (debounced). Escape clears it
- [x] **Import** offers All imports, the latest import, and each earlier import (file name and import date) on both tabs. On the All tab, choosing an import sets Dates to All dates
- [x] **Dates** (All tab) offers This year (default), Last year, This quarter, Last quarter, All dates, and Custom range (From/To inline)
- [x] **More filters** (All tab) opens an inline panel with **Show types** checkboxes and **Category** (Any, Uncategorized, each category). At least one type stays checked
- [x] Hidden types persist across app restarts. Reset all data clears them
- [x] Active filters from More filters or the type list show as chips with ×. **Clear filters** resets search, import, dates, category, and type, but not hidden types (their chip has its own ×)
- [x] Filters apply on change. There is no Load button
- [x] All filters survive page switches and re-renders within the session
- [x] The Needs attention tab shows **Not yet counted** by type when any exist. **Count all as expenses** (inline confirm) creates the feat-023 rule. **Review rows** filters to that type. Clicking a type name filters to it
- [x] After commit, the Dashboard banner shows the import’s new and needs-attention counts. **Review this import** opens Needs attention scoped to that import
- [x] More than 1,000 matching rows shows the first 1,000 and a line asking the trustee to narrow the filters
- [x] Go tests cover:
  - Each filter field alone and combined.
  - Search matches description and action, case-insensitive, and treats `%` and `_` literally.
  - The Uncategorized category matches `NULL`.
  - The attention view ignores dates, hidden types, and category; excludes positive `other` and dismissed rows; and its count equals `CountOutliers`.
  - Dismiss and Undo work; rules skip dismissed rows.
  - `UncountedByAction` grouping respects the import filter.
  - The per-import `needsAttention` count is correct.
  - Hidden-types setting: round-trip, validation, and clearing by `ResetAll`.
  - `Truncated` is set past 1,000 rows.
- [x] `go test ./...` passes. `gofmt` on touched Go. Wails bindings regenerated and committed. `wails build` succeeds. `npm run backlog:validate` clean
- [x] Screenshots (via `wails dev` in a browser) of both tabs, More filters open, chips, the Not yet counted list, the empty Needs attention state, and the import banner, reviewed against the design system and noted in the Change Log
- [x] `AGENTS.md` product defaults: the `Funds Paid` / outliers wording matches the new Needs attention definition. Add `docs/reference/feat-024.md`

## UX Specification

**Design contract:** `docs/agents/ui-design-system.md`, `docs/agents/ux-principles.md`.

Trustee, desktop, light theme, existing tokens only. No new nav item. Calm and dense: the default screen adds two tabs and one control row to today’s Activity page, and nothing else.

### Flows

1. **Review after import.** Import → Commit → Dashboard banner “5 need attention” → **Review this import** → Activity, Needs attention, Import = that file → for each row: pick a category, **Count as expense**, or **Not an expense** → the tab count falls to 0.
2. **Clear a type at once.** Needs attention → **Not yet counted**: “Visa Purchase 14” → **Count all as expenses** → inline confirm → rows become Uncategorized expenses and stay in the list for a category.
3. **Hide noise.** All transactions → **More filters** → uncheck Income, Contributions, Buys → **Done** → chip “Hidden: Income, Contributions, Buys ×”. It is still hidden next launch.
4. **Find one transaction.** Either tab → type “dermatology” in Search → matching rows only.
5. **Check a category before a report.** All transactions → More filters → Category: Medical → Dates: Last quarter.

### States

| View | Empty | Loading | Error | Populated |
|------|-------|---------|-------|-----------|
| Needs attention tab | Nothing at all: “Nothing needs attention. After an import, outflows not yet counted and uncategorized expenses show up here.” Filtered: “Nothing in this import needs attention.” or “No matches for “x”.” + **Clear filters** | None (local data). The table keeps its rows until new ones arrive; no layout jump | Page `error` banner (existing) | Not yet counted list (when any), result line, table |
| All transactions tab | No transactions: “No transactions yet. Import a file on the Import page.” Filtered: “No transactions match these filters.” + **Clear filters** | Same | Same | Result line, table. Over 1,000: first 1,000 + “Showing the first 1,000. Narrow the dates or search to see more.” |
| More filters panel | n/a | n/a | n/a | Show types checkboxes, Category select, **Done** |
| Chips row | Hidden (not rendered) when no chip applies | n/a | n/a | Chips + Clear filters |
| Not yet counted list | Hidden when none | n/a | Rule rejected → page `error` banner | Type, count, action per row |
| Dashboard import banner | n/a | n/a | n/a | With count + Review button, or “Nothing needs attention” without a button |

### Layout

Default (All transactions tab, nothing active):

```
Activity                                                        [Manage categories]

 Needs attention 5    All transactions
 ═════════════════    ────────────────

 Search                       Import                  Dates
 [ description or action  ]   [ All imports      ▾ ]  [ This year ▾ ]   [ More filters ]

 41 transactions
 ┌ Date ─ Action ─ Description ─ Bucket ─ Category ─ Note ─ Amount ┐
```

With filters active:

```
 [ dermatology            ]   [ Latest · Nov 30 ▾ ]   [ All dates ▾ ]   [ More filters · 2 ]

 Hidden: Income, Contributions, Buys ×    Category: Medical ×    Clear filters
```

More filters (inline panel under the filter row, one surface, not a card in a card):

```
 Show types   [x] Income  [x] Contributions  [x] Buys  [x] Transfers  [x] Expenses  [x] Other
 Category     [ Any category ▾ ]
                                                                       [ Done ]
```

Needs attention tab (Dates and More filters are not shown):

```
 [ search ]   [ All imports ▾ ]

 Not yet counted
   Visa Purchase    14    [ Count all as expenses ]
   Funds Paid        2    Review rows

 16 transactions
 table…  category cell: [ Count as expense ]  [ Not an expense ]
```

Dismissed row (All tab): category cell shows `Not an expense · Undo`.

### Interaction rules

- Tabs: `role="tablist"` / `role="tab"`, `aria-selected`. The active tab is marked with an accent underline **and** semibold text, not color alone. The count is plain text in the tab label.
- Filters apply on change. Search is debounced 250 ms; Escape clears it. No Load button.
- **More filters** toggles the inline panel. Its label shows how many More-filters items are active (“More filters · 2”). **Done** or the toggle closes it.
- Chips are small bordered labels with an × button (`aria-label="Remove filter: Category Medical"`). Show the chips row only when it has a chip.
- Row actions that change membership (**Count as expense**, **Not an expense**, **Undo**, **Count all as expenses**) reload the table with the current filters and refresh the tab count. Category and note edits do not reload; they refresh the tab count only.
- **Count all as expenses** uses the feat-023 inline confirm. No browser dialogs.
- One primary button per surface at most. Filters, Not an expense, Undo, and Review rows are secondary.
- New classes `.tabs` and `.chip` in `style.css`, built from existing tokens only. No one-off hex.

### UX acceptance criteria

- [x] Default Activity adds only the tab strip and one filter row; More filters is closed
- [x] Every hidden row is explained by a visible control or chip (no silent filtering)
- [x] Empty states explain why there is nothing and offer Clear filters when filters caused it
- [x] Tabs and chips are keyboard reachable; the active tab is not marked by color alone
- [x] The import banner appears once and leads straight to that import’s Needs attention list

## Agent execution context

Standalone Go + Wails app under `source/trust-ledger`. No Lyo HTTP or SDK. Build after feat-023 on the same branch (`feat/epic-018-budget-debts-quarterly`) or current trunk if merged. Design contract: `docs/agents/ui-design-system.md`, `docs/agents/ux-principles.md`. Tests: `go test ./...`. One SQLite connection: inside a transaction, query through `tx` only. CI builds with `-skipbindings`, so commit regenerated bindings. For screenshots, run `wails dev` and open its browser URL.

## Agent Implementation Plan

1. **Schema v4.** Add an idempotent `migrateV4` after feat-023’s v3: `transactions.not_expense`, `schema_version` 4.
2. **Attention predicate.** One Go helper for the Needs attention SQL. Use it in `CountOutliers`, `outlierKind` (`not_counted` / `uncategorized`), and the attention view. Update the two `unrecognized_funds_paid` assertions in `store_budget_test.go`.
3. **Dismiss.** `SetNotExpense(id, bool)` with eligibility checks. Make the feat-023 resolver, `CreateExpenseRule`, `CountExpenseRuleMatches`, and per-row count skip dismissed rows. Add `notExpense` to `Transaction`.
4. **Query.** `TransactionFilter`, `TransactionPage`, and `QueryTransactions` in `internal/store/store.go` (or a new `internal/store/query.go`). Make `ListTransactions` a wrapper.
5. **By type and imports.** `UncountedByAction(importBatchID)`. Add `NeedsAttention` to `ImportBatch`, set in `CommitImport` after commit.
6. **Hidden types setting.** `ActivityHiddenBuckets()` / `SetActivityHiddenBuckets([]string)` with validation.
7. **App + bindings.** Add Wails methods `QueryTransactions`, `CountNeedsAttention`, `SetNotExpense`, `UncountedByAction`, `GetActivityHiddenBuckets`, and `SetActivityHiddenBuckets`. Regenerate and commit `frontend/wailsjs`.
8. **Activity UI.** In `renderActivity`, add `activityFilters` state, tabs, the filter row, the More filters panel, chips, the result line, the Not yet counted list, row actions (Not an expense / Undo), empty states, and the 1,000-row notice. Remove Load and `activityBucket`. Add `.tabs` and `.chip` to `style.css`.
9. **Import → Dashboard.** Keep the commit result as a one-time `importNotice`. The Dashboard shows the banner instead of the general alert while it is set. **Review this import** sets `activityFilters` and navigates. Update the general alert wording and make its button set the Needs attention tab.
10. **Tests and checks.** Write the Go tests listed in the acceptance criteria. Run `gofmt`, `go test ./...`, `wails build`, and `npm run backlog:validate`. Take the screenshots, review them, and fix findings.
11. **Docs.** Update the `AGENTS.md` product-defaults wording for outliers. Add `docs/reference/feat-024.md`.

**Out of scope:** per-Action dismiss (“never ask about this type”); saved named views; sorting by column; pagination beyond the 1,000-row cap; bulk categorize; changing report math.

## Links / Refs

- Parent [epic-018](epic-018-budget-categories-debts-and-quarterly-pa.md)
- Depends on [feat-023](../04-done/feat-023-expense-type-rules-and-debt-fixes.md): rules, Count as expense, inline confirm, `localISODate()`
- `frontend/src/main.js` (`renderActivity`, `renderDashboard`, `wirePreviewActions`), `internal/store/store.go` (`ListTransactions`, `CommitImport`), `internal/store/categories.go` (`CountOutliers`, `outlierKind`), `frontend/src/style.css`
- Developer request (2026-12-02): easier to find what needs categorizing. Last-import filter, hide obvious inflows, all eight suggestions, clean interface with no clutter of buttons

## Change Log

- 2026-12-02: Created and shaped from developer request; all eight suggested improvements in scope, clean filter interface required
- 2026-12-05: Implemented on `feat/feat-023-expense-rules-activity-filters`. `go test ./internal/...` and `wails build` passed on Windows. Live-window screenshots were not captured this session.
- 2026-12-13: Closed onto main. Activity review filters shipped in 9695d75. Screenshot notes were not filed.
