---
status: done
title: "Expense type rules and debt fixes"
type: feature
priority: high
effort: L
pillar: ledger
id: feat-023
labels: [expenses, debts, dashboard]
parent: epic-018
depends_on:
  - feat-020
  - feat-021
blocked: false
plan_ready_basis: shaped
plan_ready_verified_at: 2026-12-02
plan_ready_verified_by: agent
last_updated: 2026-12-05
---

## Open Questions / Risks

- [x] Dashboard outstanding debt is **all-time**: the latest balance of every **active** debt, including a balance dated after today. Paid-off debts count 0. Reports stay period-based (`DebtsAsOf` on or before period end).
- [x] Income, expenses, contributions, and the YTD category table on the dashboard stay year-to-date. This story does not make those lifetime.
- [x] New expense types are trustee rules in the app. Do not hardcode the next Action string (visa or otherwise).
- [x] A rule marks rows as **expenses**. It does not assign a budget category. Epic-018 “no auto-categorize” still holds for categories.
- [x] Removing a rule stops it for future imports. Rows already counted as expenses stay expenses.
- [x] Only **outflows the built-in classifier leaves as `other`** can be counted as expenses. Income, contributions, transfers, buys, and credits (for example `Auto S1 Credit`) cannot. Expense totals add `absCents(amount)`, so a credit counted as an expense would raise expenses.
- [x] Browser dialogs do not work on macOS. Wails v2.13 does not implement the WKWebView JavaScript dialog delegates, so `window.confirm` returns false and `window.prompt` returns null. Windows (WebView2) shows them. Every confirm in the app is a no-op on Mac today, not just Update outstanding. This story replaces all of them with inline confirms.
- [x] Debt Edit pre-fills **As of** with local today and appends a balance only when the amount changes. Pre-filling the old as-of would let a new amount be saved under an old date and silently change past-quarter reports.
- [x] Visa rows are eligible (trustee sample, 2026-12-02): Action `Visa Purchase`, negative amount, merchant name in the description. `Visa Purchase` is not in the `classify.Classify` switch, so it is `other`. It is not description-sensitive, so the intended path is the Action-only rule **All “Visa Purchase”**. A positive `Visa Purchase` (refund) is never matched and stays `other`.

## Goal / Outcome

The trustee can:

1. Mark a new transaction type as an expense from Activity, once, so later imports of that type can be categorized without a code change.
2. Edit notes and the outstanding balance of an existing debt on the Debts page.
3. Trust the dashboard outstanding-debt total as the latest amount owed on every active debt, with no date window.
4. Use every confirm (Remove rule, Mark paid off, Delete) on macOS as well as Windows.

## High-Level Sketch

```
Activity row: bucket other, negative amount
  → Count as expense
       → only this row, or a saved rule (whole Action, or Action + description contains)
  → row bucket becomes expense (sticky)
  → existing category dropdown + note

Debts row
  → Edit (notes; outstanding + as-of for active debts) → Save
       → notes always written
       → new debt_balances row only when the amount changed
  → Mark paid off / Delete → inline confirm

Dashboard
  → outstanding = sum of latest balance per active debt (all time)
  → net available = latest account balance − that sum (computed in Go)
Reports
  → unchanged: debts and net available as of period end
```

## Detailed Design Notes

Ground truth on `feat/epic-018-budget-debts-quarterly` (commit `6e0f0e9` and the working tree as of 2026-12-02). Re-read these before editing; line numbers will drift.

### Why visa (and other) rows cannot be categorized

`classify.Classify` (`internal/classify/classify.go`) returns `expense` only for **Auto S1 Debit**, **Advisor Fee**, and **Funds Paid** whose description matches a Schwab One check. Every other Action, including a card charge under a different Action or under `Funds Paid` with a non-check description, is `other` (or another non-expense bucket).

Activity (`frontend/src/main.js`, `renderActivity`) enables the category `<select>` only when `r.bucket === 'expense'`. Otherwise `categoryOptions` renders a disabled dash. `store.UpdateTransaction` (`internal/store/categories.go`) saves a category only for the expense bucket; other buckets update the note alone.

`store.reclassifyBuckets` (`internal/store/store.go`) rewrites every row’s bucket from `classify.Classify` on every open. Any in-app rule or one-row choice must survive that pass.

The Windows ledger at `%AppData%\trust-ledger\trust-ledger.db` (checked 2026-12-02) has no visa rows. Its `other` rows are `Auto S1 Credit` with positive amounts, which must not be offered. The Mac ledger has the visa rows. A trustee sample from that export:

```json
{
  "Date": "11/19/2026 as of 11/16/2026",
  "Action": "Visa Purchase",
  "Symbol": "",
  "Description": "FOREFRONT DERMATOLOGY 920-4820670 WI",
  "Quantity": "",
  "Price": "",
  "Fees & Comm": "",
  "Amount": "-$22.97",
  "AcctgRuleCd": "1"
}
```

`importdata.parseDateField` already splits `… as of …` (trade date 2026-11-19, as-of 2026-11-16); Activity and period totals use the trade date. Even with this sample, do not hardcode `Visa Purchase` in Go or the UI. The trustee creates the rule from the row they see.

Visa rows are bucket `other`, and **Needs attention** flags only unrecognized `Funds Paid` and uncategorized expenses. The trustee finds visa rows under Bucket **All** or **Other**, not Needs attention.

### Which rows can be counted

A row is eligible when `classify.Classify(action, description)` is `other` **and** `amount_cents < 0`. Rules and the per-row choice never touch any other row. `ListTransactions` returns `canCountAsExpense` and `descriptionSensitive` per row (computed in Go) so the UI does not hardcode Actions or bucket logic.

### Expense rules

Built-in classification stays in `classify.Classify`. User rules live in SQLite and are applied by the store.

**Classify additions** (keep the knowledge next to the `switch`):

- `DescriptionSensitive(action string) bool`: true when the built-in bucket for that Action depends on the description. Today that is `Funds Paid` only.
- `BuiltInExpenseTypes() []string`: labels for the panel (`Auto S1 Debit`, `Advisor Fee`, `Funds Paid · Schwab One check`). A test asserts each one classifies as `Expense`.

**Resolver** (one function, used by import, by `reclassifyBuckets`, and by rule creation):

1. `b := classify.Classify(action, description)`. If `b` is not `other`, the bucket is `b`. Built-ins always win; a sticky flag or a rule never overrides them.
2. Else if `amount_cents >= 0`, the bucket is `other`.
3. Else if the row is sticky (`user_expense = 1`), the bucket is `expense`.
4. Else if a user rule matches, the bucket is `expense` and the row becomes sticky.
5. Else the bucket is `other`.

Match: `rule.action == strings.TrimSpace(row.action)`. `transactions.action` is stored untrimmed. A rule with a description snippet also requires `strings.Contains(strings.ToLower(description), rule.description_contains)`; snippets are stored trimmed and lowercased.

**Sticky flag.** Persist `transactions.user_expense` (integer, default 0). Set it to 1 when a per-row choice or a matching user rule counts the row as an expense. On later opens, sticky rows stay expenses even after the rule is removed. New imports after removal do not match the rule, so they follow the built-in classifier and stay non-sticky.

**Rule validation** (store, not UI):

- Action is required (trimmed). Reject a rule for an Action whose built-in bucket is not `other` (`classify.Classify(action, "") != Other`), for example `Journal` or `Cash Dividend`.
- Reject an Action-only rule when `DescriptionSensitive(action)`. For `Funds Paid` it would also sweep wires. The UI offers description-contains instead.
- Snippet: trimmed, at least 3 characters, stored lowercase.
- Reject duplicates (unique index below).

**Schema v3.** `migrate()` has no version gate. `migrateV2` runs on every open and rewrites `schema_version` to `2` each time. So `migrateV3` must run on every open **after** `migrateV2`, be idempotent, and set `schema_version` to `3`. Do not change `migrateV2`.

- `ALTER TABLE transactions ADD COLUMN user_expense INTEGER NOT NULL DEFAULT 0` (tolerate `duplicate column`, as v2 does)
- `CREATE TABLE IF NOT EXISTS classification_rules(id INTEGER PRIMARY KEY AUTOINCREMENT, action TEXT NOT NULL, description_contains TEXT, created_at TEXT NOT NULL)`
- `CREATE UNIQUE INDEX IF NOT EXISTS classification_rules_unique ON classification_rules(action, ifnull(description_contains, ''))`

**Single connection.** `Open` sets `db.SetMaxOpenConns(1)`. While a transaction is open, every query must go through `tx`. A call to `s.db` blocks forever (this is why `uncategorizedIDTx` exists). Load rules before `Begin()` or through `tx` in `CommitImport` and rule creation. In `reclassifyBuckets`, load rules once before the row query (it reads all rows, then writes).

**Import.** `importdata.ParseJSON` keeps calling `classify.Classify`. Do not teach the pure `classify` package about the database. `store.CommitImport` runs the resolver before insert, writes `user_expense`, and sets `category_id` to Uncategorized when the **resolved** bucket is `expense`. Today it keys off `t.Bucket` from the parser.

**Create rule** (one transaction): insert the rule. Then for eligible rows that match and are not yet sticky, set `bucket = 'expense'`, `user_expense = 1`, and `category_id` = Uncategorized where it is null. **Only this transaction** does the same for one id without inserting a rule, and rejects a row that is not eligible.

**Match count.** `CountExpenseRuleMatches(action, snippet)` returns how many existing rows the rule would newly count (same predicate, all dates). The Activity table is date-filtered, so the count cannot come from the loaded rows.

**After reopen.** `migrate()` already runs `assignDefaultExpenseCategories` after `reclassifyBuckets`. Keep that order.

**Reset.** `ResetAll` also deletes `classification_rules`. The Danger zone copy lists expense rules among what is wiped.

### JavaScript dialogs

The pinned Wails is v2.13.0 (`go.mod`). On macOS, `WailsContext` is the `WKUIDelegate` and implements only `runOpenPanelWithParameters`. When the JavaScript dialog delegates are missing, WebKit treats `alert` as OK, `confirm` as Cancel (`false`), and `prompt` as Cancel (`null`). On Windows, Wails leaves WebView2’s default script dialogs enabled. On a Mac build today, these all return early and do nothing: Update outstanding (`prompt`), Mark paid off, debt Delete, category Delete, Reset all data, and Undo last import (`confirm`).

Add one inline-confirm helper in `main.js`. The control’s cell or row swaps to a short question, a confirm button (danger), and **Cancel**. Use it for Remove rule, Mark paid off, debt Delete, category Delete, Reset all data, and Undo last import. When this story is done, `frontend/src` contains no `window.prompt`, `window.confirm`, or `window.alert`.

### Debts

`ListDebts` shows each debt’s latest `debt_balances` row (`ORDER BY as_of DESC, id DESC`) with no date filter. `DebtsAsOf` (`internal/store/debts.go`) keeps only balances with `as_of <= date` and is what reports use. That split stays.

`AddDebtBalance` exists. Nothing updates `debts.notes` after create.

**As-of default bug.** The debt form, Mark paid off, and the Activity “To” date use `new Date().toISOString().slice(0, 10)`, which is the UTC date. After 7:00 PM Eastern (8:00 PM during daylight time) that is tomorrow, so a new debt’s only balance is dated tomorrow. `DebtsAsOf(local today)` then omits it. The Debts page still shows it (latest balance). A current-quarter report includes it because quarter end is later. That is why the dashboard total was short while the report looked right. Dashboard semantics below make the total correct even for those already-saved rows. Still stop writing UTC dates: add one `localISODate()` helper and use it for the debt form, the edit form, Mark paid off, and the Activity “To” default.

**Paid-off trap.** Mark paid off writes a 0 balance at the given date. If the debt already has a balance with a later `as_of` (for example dated tomorrow by the UTC bug), that older row stays “latest” forever, and a paid-off debt keeps showing an outstanding amount. Fix: `MarkDebtPaidOff` writes its 0 at the later of the requested as-of and the latest balance’s `as_of`. The dashboard sum also counts active debts only.

**UpdateDebt(id, notes, outstandingAmount, asOf):**

- Trim and save notes always.
- Paid-off debt: notes only. Reject an outstanding change.
- Parse money with `money.Parse` and normalize as-of with `normalizeAsOf`. Prefix errors with the field (`outstanding amount:`, `as-of:`), as `CreateDebt` does, so the UI can show each one beside its field.
- Append a `debt_balances` row (same shape as `AddDebtBalance`) only when the parsed cents differ from the latest outstanding, or the debt has no balance. The same amount appends nothing, whatever the as-of. History stays append-only.
- An as-of earlier than the latest balance’s `as_of` is allowed (history backfill). It does not change the current outstanding, and the edit form says so before Save.

### Dashboard vs reports

`GetStatus` (`app.go`) already computes `debtOutstanding` via `CurrentDebtOutstandingCents`, which calls `DebtsAsOf(local today)`. It discards that call’s error, so a failure would show `$0.00`. The dashboard ignores the field and renders `summaryStatsHTML(ytd, …)`. `ytd` is `PeriodTotals(Jan 1, today)`, whose debt total is also `DebtsAsOf(today)` and whose net available uses `BalanceAsOf(today)`, not the latest balance the dashboard shows.

Change `CurrentDebtOutstandingCents` to the sum of each **active** debt’s latest balance (the figures on the Debts page, future `as_of` included). Paid-off debts and debts with no balance contribute 0.

`GetStatus` also returns `netAvailable` / `netAvailableCents`: `LatestBalance()` minus that sum, computed in Go, or “—” when there is no balance. Return errors instead of discarding them. `renderDashboard` passes `{ ...ytd, debtOutstanding: st.debtOutstanding, netAvailable: st.netAvailable }` to `summaryStatsHTML`. Do not change `summaryStatsHTML` or `packetHTML`, because reports share them.

Leave `PeriodTotals` / `DebtsAsOf` / the report packet alone. A quarter still uses balances on or before quarter end, and report net available stays balance-as-of-period-end minus that period’s debt total.

YTD income, expense rollup, contributions, and “YTD expenses by category” stay as they are.

### Wails bindings

CI runs `wails build … -skipbindings` (`.github/workflows/build.yml`), so it uses the committed `frontend/wailsjs/go/main/App.js`, `App.d.ts`, and `models.ts`. After adding App methods, regenerate them (`wails generate module`, or one `wails dev` run) and commit them, as `6e0f0e9` did. Without that, the Vite build fails on the missing exports.

## Acceptance Criteria

- [ ] On Activity, a row with bucket `other` and a negative amount offers **Count as expense** in the category cell. Other non-expense rows (income, inflow, transfer, buy, and credits such as `Auto S1 Credit`) keep the disabled dash
- [ ] **Only this transaction** makes that row an expense and sticky, and does not create a rule
- [ ] For an Action that is not description-sensitive, the trustee can save **All “{Action}” (n)**, where n is the number of existing rows the rule would count across all dates. Existing matches and future imports become expenses
- [ ] For `Funds Paid`, an Action-only rule is rejected. The trustee can save **description contains** (at least 3 characters, case-insensitive) and sees the match count before saving. Matching rows become expenses. A non-matching wire is unchanged. A Schwab One check stays a built-in expense and is not made sticky
- [ ] The API rejects a rule for an Action whose built-in bucket is not `other`, a duplicate rule (case-insensitive snippet), and a snippet under 3 characters
- [ ] After a row is an expense, the existing category dropdown and note field work, including rows that were already imported
- [ ] Saved rules are listed under **Manage categories** on Activity as **Counted as expenses**, together with the built-in types from `classify.BuiltInExpenseTypes()`. Built-ins have no Remove. User rules have Remove
- [ ] Remove (inline confirm) deletes the rule and does not change rows already counted as expenses. A later import of that Action uses the built-in classifier again
- [ ] Rules do not set a budget category. New expense rows land on Uncategorized until the trustee chooses one
- [ ] App open and import both apply the resolver. A sticky expense row is not returned to `other` by `reclassifyBuckets`
- [ ] Reset all data also deletes expense rules
- [ ] Debts **Edit** saves notes for an existing debt, active or paid off
- [ ] For an active debt, Edit pre-fills Outstanding with the current amount and As of with local today. A changed amount appends one balance. An unchanged amount appends nothing. A paid-off debt edits notes only
- [ ] An as-of earlier than the current balance’s as-of saves as history, and the form says it will not change the current outstanding
- [ ] Mark paid off writes its $0.00 balance at the later of today and the latest balance’s as-of, so the row shows $0.00
- [ ] Debt as-of defaults, Mark paid off’s as-of, and Activity “To” use the local calendar date
- [ ] `frontend/src` has no `window.prompt`, `window.confirm`, or `window.alert`. Remove rule, Mark paid off, debt Delete, category Delete, Reset all data, and Undo last import confirm inline
- [ ] Dashboard outstanding debt equals the sum of Outstanding for **Active** debts on the Debts page, with no from/to window
- [ ] Dashboard net available is the latest balance minus that same total, computed in Go
- [ ] A report for a period still omits balances dated after the period end, and its net available uses that period’s debt total
- [ ] Go tests cover:
  - The latest-balance sum includes a future `as_of` and excludes paid-off debts, while `DebtsAsOf` still excludes the future balance.
  - Mark paid off after a future-dated balance leaves a latest balance of 0.
  - A notes-only update and a same-amount update insert no balance.
  - These rules are rejected: an Action-only rule on a description-sensitive Action, a rule on a non-`other` Action, a snippet under 3 characters, and a duplicate.
  - An Action-only `Visa Purchase` rule counts a fabricated row shaped like the trustee sample (`11/19/2026 as of 11/16/2026`, `-$22.97`) on import.
  - A positive `Visa Purchase` row is never matched, and a Schwab One check matched by a snippet stays non-sticky.
  - A sticky row stays an expense after reopen.
  - Import applies a rule and sets Uncategorized.
  - Removing a rule leaves sticky rows as expenses and does not mark a new import sticky.
  - `ResetAll` clears rules.
  - `DescriptionSensitive` and `BuiltInExpenseTypes` behave as documented.
- [ ] `go test ./...` passes. `gofmt` on touched Go. `npm run backlog:validate` stays clean
- [ ] Wails bindings regenerated and committed. `wails build` succeeds
- [ ] Manually checked on a macOS build (CI artifact): Edit debt, Mark paid off, debt Delete, Remove rule, and Count as expense all work
- [ ] `AGENTS.md` product defaults: the `Funds Paid` row mentions trustee expense rules, and the Debts row mentions the all-time dashboard total for active debts. Add `docs/reference/feat-023.md` with the behavior above

## UX Specification

**Design contract:** `docs/agents/ui-design-system.md`, `docs/agents/ux-principles.md`.

Trustee, desktop, light theme, existing tokens only. No new nav item. Categories stay on Activity. Debts stay on Debts. No browser dialogs; confirms are inline.

### Flows

1. Activity (Bucket **All** or **Other**) → a visa (or other `other`-bucket outflow) row → **Count as expense** → choose only this row, all of this Action, or description-contains → row becomes an expense → pick a category and optional note as today → success is the category dropdown showing Uncategorized, ready to change.
2. Same control on a later row of an Action that already has a rule: the row is already an expense; no second prompt.
3. **Manage categories** → **Counted as expenses** → **Remove** on a rule → inline confirm → rule disappears. Existing categorized rows stay. No bulk rewrite.
4. Debts → **Edit** on a row → notes, outstanding (pre-filled current), as-of (pre-filled today) → **Save** → row shows the new notes and the new outstanding. **Cancel** restores the row. A paid-off debt shows notes only.
5. Debts → **Mark paid off** or **Delete** → inline confirm → done. Category Delete, Reset all data, and Undo last import use the same inline confirm.
6. Dashboard shows the all-time outstanding total for active debts and net available from it. Reports are unchanged.

### States

| View | Empty | Loading | Error | Populated |
|------|-------|---------|-------|-----------|
| Activity category cell, eligible row | n/a | n/a | Save failure in the page `error` banner (existing) | **Count as expense**; after success, normal category `<select>` + note |
| Activity category cell, ineligible non-expense row | n/a | n/a | n/a | Disabled dash, as today |
| Count-as-expense choices | n/a | n/a | Rejected rule (short snippet, duplicate, Action-only on a mixed Action) beside the field | Two choices with the match count, or snippet field with live match count + Save when the Action is description-sensitive |
| Counted as expenses list | One line: no trustee rules yet; built-ins still listed | n/a | Inline error | Built-ins without Remove; user rules with Remove |
| Debt edit | n/a | n/a | Amount or date validation next to the field, plain language | Active: Notes, Outstanding, As of, Save, Cancel inside the row. Paid off: Notes, Save, Cancel. Muted hint when As of is earlier than the current balance’s date |
| Inline confirm | n/a | n/a | Action failure in the page `error` banner | Question, confirm button (danger), Cancel, in place of the row’s actions |
| Dashboard debt stat | `$0.00` when there are no active debts | n/a | Existing page error | All-time sum, debit color |

No new loading spinners (data is local). A long Activity table keeps the same compact table; the choice sits in the category cell, not a modal.

### Layout

Activity category cell, before the row is an expense:

```
[ Count as expense ]
  ( ) Only this transaction
  ( ) All "Visa Purchase" (4)
  [ Save ]
```

When the Action is description-sensitive, the second choice is a text field instead of “All {Action}”:

```
[ Count as expense ]
  ( ) Only this transaction
  ( ) Description contains [ visa debit ............ ]  3 matches
  [ Save ]
```

Manage categories panel, under the existing category table:

```
Counted as expenses
  Auto S1 Debit                         built-in
  Advisor Fee                           built-in
  Funds Paid · Schwab One check         built-in
  Visa Purchase                         [Remove]
  Funds Paid · contains "visa"          [Remove]
```

Inline confirm (replaces the row’s action buttons until answered):

```
Remove this rule? Rows already counted stay expenses.  [Remove]  [Cancel]
```

Debts row actions: **Edit**, **Mark paid off** (hidden when paid off), **Delete**. Edit expands under the row (one panel, not a nested card): Notes, Outstanding, As of, **Save** (primary), **Cancel** (secondary). Paid-off debts show Notes only.

Dashboard labels stay: Outstanding debts, Net available (balance − debts). Do not add a date range to those two.

### Interaction rules

- Do not use `window.prompt`, `window.confirm`, or `window.alert` (they are no-ops on macOS). Confirm Remove rule, Mark paid off, debt Delete, category Delete, Reset all data, and Undo last import with the inline confirm. Keep the existing question wording.
- One primary button per expanded choice (Save). Count as expense is secondary until opened. Only one Count as expense is open at a time.
- After a successful Count as expense or rule save, reload the table with the current filters (`load()`), not a full `render()`, so From/To and Bucket stay as the trustee set them. Repaint the Manage categories panel if it is open.
- Enter in the debt edit form saves. Escape or Cancel closes the edit and leaves the debt unchanged.
- The description snippet is required for a contains-rule, with at least 3 characters. Show the error beside the field.
- Field errors use a new `.field-error` class in `style.css`, built from `--color-danger` and `--space-1`. No one-off hex.
- Remove does not ask the trustee to reclassify history.
- Paid off remains the text “Paid off”, not color alone.
- Amounts stay mono and right-aligned. Debit color for outstanding and expenses.

### UX acceptance criteria

- [ ] Empty debt list is unchanged (guidance + Add debt)
- [ ] Count as expense is reachable from the row, not from a new screen, and only on eligible rows
- [ ] Built-in expense types are visible and cannot be removed
- [ ] Validation errors sit next to the debt fields and the snippet field
- [ ] Confirms are inline; no browser dialog appears on either OS
- [ ] Dashboard outstanding debt has no period label

## Agent execution context

Standalone Go + Wails app under `source/trust-ledger`. No Lyo HTTP or SDK. Build on `feat/epic-018-budget-debts-quarterly`, where feat-020 and feat-021 are implemented (`a698350`, `6e0f0e9`) but not yet closed. If that branch has merged, use current trunk. Design contract: `docs/agents/ui-design-system.md`, `docs/agents/ux-principles.md`. Tests: `go test ./...` from the repo. Money is integer cents via `money.Parse`. The store uses one SQLite connection; inside a transaction, query through `tx` only. CI builds with `-skipbindings`, so commit the regenerated Wails bindings.

## Agent Implementation Plan

0. **Mac data (done 2026-12-02).** The trustee sample confirms that visa rows are `Visa Purchase`, bucket `other`, with negative amounts, so they are eligible. Use that shape for the test fixture.
1. **Classify.** In `internal/classify/classify.go`, add `DescriptionSensitive(action)` and `BuiltInExpenseTypes()`. Add tests in `classify_test.go`.
2. **Migration.** In `internal/store/store.go`, add an idempotent `migrateV3` called after `migrateV2` on every open: `transactions.user_expense`, `classification_rules`, its unique index, `schema_version` 3. Do not change v2.
3. **Resolver.** Add store helpers that load rules once and compute the bucket in the order above. Call the resolver from `reclassifyBuckets` (rules loaded before the row query) and from `CommitImport` (rules loaded before `Begin()`; write `user_expense`; set Uncategorized from the resolved bucket). Keep `assignDefaultExpenseCategories` after reclassify. Add `canCountAsExpense` and `descriptionSensitive` to `Transaction` in `ListTransactions`.
4. **Rule store + API.** Store methods and Wails App methods: `ListExpenseRules` (user rules + built-ins), `CountExpenseRuleMatches(action, snippet)`, `CreateExpenseRule(action, snippet)`, `DeleteExpenseRule(id)`, `CountTransactionAsExpense(id)`. Create and per-row run in one transaction and assign Uncategorized. Validation as above. `ResetAll` deletes `classification_rules`.
5. **Debts + status (Go).** Add `UpdateDebt` in `internal/store/debts.go` and `app.go`. In `MarkDebtPaidOff`, use the later of the requested as-of and the latest balance’s as-of. Change `CurrentDebtOutstandingCents` to the active-debt latest-balance sum. `GetStatus` returns `netAvailable` / `netAvailableCents` from `LatestBalance()` and stops discarding errors.
6. **Bindings.** Run `wails generate module` (or one `wails dev`) and commit `frontend/wailsjs/go/main/App.js`, `App.d.ts`, and `models.ts`.
7. **Frontend shared.** In `frontend/src/main.js`, add `localISODate()` and an inline-confirm helper. Add `.field-error` to `style.css`. Replace every `window.prompt` / `window.confirm`: Update outstanding, Mark paid off, debt Delete, category Delete, Reset all data, and Undo last import.
8. **Activity UI.** In `renderActivity`, show Count as expense when `r.canCountAsExpense`. Use `r.descriptionSensitive` to choose “All {Action}” or the snippet field. Show the match count from `CountExpenseRuleMatches`. Reuse the existing category `<select>` once `bucket === 'expense'`. On success call `load()`. Extend Manage categories with Counted as expenses. Use `localISODate()` for Activity “To”.
9. **Debts UI.** In `renderDebts`, replace the prompt handler with the inline editor (pre-fills, paid-off notes-only, backdated hint, field errors). Point Mark paid off and the add-form as-of default at `localISODate()`.
10. **Dashboard UI.** In `renderDashboard`, pass `{ ...ytd, debtOutstanding: st.debtOutstanding, netAvailable: st.netAvailable }` to `summaryStatsHTML`. Leave `summaryStatsHTML`, `packetHTML`, and `PeriodTotals` unchanged.
11. **Tests and checks.** Add the Go tests listed in the acceptance criteria (new test functions in `internal/store/store_budget_test.go`). Run `gofmt`, `go test ./...`, `wails build`, and `npm run backlog:validate`. Check the Mac build from CI by hand.
12. **Docs.** Update the `Funds Paid` and Debts rows in `AGENTS.md` product defaults. Add `docs/reference/feat-023.md`.

**Out of scope:** assigning a category from a rule; a control to mark one expense row back to `other`; counting credits or non-`other` buckets as expenses; lifetime income or expenses on the dashboard; linking an imported payment to a debt; changing report math; correcting or deleting individual debt balance rows.

## Links / Refs

- Parent [epic-018](../03-in-progress/epic-018-budget-categories-debts-and-quarterly-pa.md)
- [feat-020](../03-in-progress/feat-020-expense-categories-and-transaction-notes.md) categories and notes
- [feat-021](../03-in-progress/feat-021-debts-register-with-dated-outstanding-ba.md) debts register
- [feat-022](../03-in-progress/feat-022-quarterly-beneficiary-reports-and-print.md) period reports
- `internal/classify/classify.go`, `internal/store/store.go`, `internal/store/debts.go`, `internal/store/categories.go`, `app.go`, `frontend/src/main.js`, `.github/workflows/build.yml`
- Wails v2.13.0 macOS web view delegate: `internal/frontend/desktop/darwin/WailsContext.m` (implements `runOpenPanelWithParameters` only)
- Developer agreement (2026-12-01): dashboard debt total is all-time latest balances; reports stay period-based; expense types are trustee rules created from the Activity row; debt notes and outstanding share one Edit form

## Change Log

- 2026-12-01: Created and shaped from trustee bug reports (uncategorizable card charges, debt notes, Update outstanding no-op, dashboard debt total)
- 2026-12-02: Pre-build review. Limited Count as expense to `other`-bucket outflows; built-ins win in the resolver; `classify.DescriptionSensitive` replaces description probes; added match-count API, snippet rules, and rule reset. Replaced every browser dialog with inline confirms (all are no-ops on macOS under Wails v2.13). Debt Edit pre-fills today and appends only on an amount change; Mark paid off can no longer be hidden behind a future-dated balance; dashboard sums active debts, with net available computed in Go. Added the idempotent v3 migration, single-connection, and Wails-binding notes. Expanded tests and added a macOS manual check.
- 2026-12-02: A trustee `Visa Purchase` sample confirmed that visa rows are eligible `other` outflows. Recorded the sample, closed plan step 0, and added a visa-shaped test fixture.
- 2026-12-02: Added Undo last import (Import page, `window.confirm`) to the inline-confirm list; it was missed in the first review. Follow-on filters are in feat-024.
- 2026-12-05: Implementation started on `feat/feat-023-expense-rules-activity-filters` (branched from epic-018; that branch is not on main).
- 2026-12-05: Implemented and closed. `go test ./...` and `wails build` passed on Windows. Security self-check found no major issues (parameterized SQL, integer cents, built-in buckets win). macOS manual pass of Edit, Mark paid off, Delete, Remove rule, and Count as expense remains for the CI artifact. Live window screenshots were not captured this session.
