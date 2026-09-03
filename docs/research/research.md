# Trust ledger app — research

**Created:** 2026-08-06  
**Updated:** 2026-08-06 (2-person audience; reports in SQLite only)  
**Context:** Living trust brokerage account. Audience is **two people** on normal current Windows/macOS. Periodic JSON imports (future overlapping exports must dedupe; tests use **fabricated overlap**). Reports: **income (credits)**, **expenses (debits)**, **current account balance**. Saved reports live **in the embedded SQLite DB**, not loose files on disk. Single bundled Wails app.

Schema: [schema-notes.md](./schema-notes.md)  
Sample: [examples/](./examples/)  
UI packaging: [ui-toolkit.md](./ui-toolkit.md)

## Problem

1. Periodically import Schwab-style JSON transaction exports.
2. **Reconcile** overlapping / re-imports so no duplicate entries (required even though only one export exists today).
3. Desktop **UI** for import + key figures.
4. Reports focused on **income (credits)**, **expenses (debits)**, and **current account balance**.
5. **Save reports** in the embedded DB so prior periods can be reopened later (no separate reports folder).
6. Ship as **one bundled app** per platform (Windows / macOS).

Language: **Go**. UI: **Wails** (see packaging notes).

## Product framing

| Aspect | Decision |
|--------|----------|
| Audience | **Two people** (trustee + beneficiary use); normal current Windows/macOS only |
| Domain | Single trust book; local SQLite |
| Platforms | Windows + macOS |
| Ingest | JSON transactions + optional/manual **account balance** (not in JSON) |
| Positions | Out of scope |
| Reports | Income / expenses / balance; **rows in SQLite** after generation |
| Distribution | Single bundled app; no app-specific installs for these users |
| UI | **Wails** |
| Test data | Agents/dev may **fabricate overlapping imports** to validate dedupe |

## Reporting (core)

Beneficiary-facing reports emphasize three numbers, for a chosen period (month / year / custom range):

| Figure | Meaning in this app |
|--------|---------------------|
| **Income (credits)** | Inflows classified as income — dividends, interest, and other credit-side income actions from the JSON |
| **Expenses (debits)** | Outflows treated as expenses — bill pay (`Auto S1 Debit`), advisor fees, and similar debits (not investment `Buy`s) |
| **Current account balance** | Latest **manual** total account value (as-of date + amount), entered at import or updated separately |

Supporting detail on the same report (nice-to-have, not the headline):

- Income breakdown by symbol / action
- Expense line items for the period
- Optional transaction list

**Buys / journals / contributions** can appear in activity views; they are not the primary “income vs expenses” headline (contributions are credits but not “income”; buys are cash→securities, not expenses).

### Saved reports (embedded DB only)

When you generate a report:

1. Compute snapshot for the selected period (and attach current/latest account balance as recorded).
2. **Persist in SQLite** (e.g. `saved_reports` + related detail tables or a JSON blob column): summary totals, key breakdown, metadata (period, generated-at, balance as-of).
3. **Report history** in the app lists past reports from the DB; open any to view again without regenerating (immutable snapshot so later imports don’t rewrite history).

**Do not** write report files to a separate folder on the machine (no `Documents/TrustReports/*.pdf` as the system of record). Optional later export (PDF/HTML) for emailing is fine as an explicit user action; the canonical saved report remains in the DB.

Regenerate is allowed as a new saved report row if the ledger grew.

## Import + reconciliation

Periodic exports will overlap — design for that now.

1. Choose JSON → parse/validate → show date window + counts.
2. Optional: enter **account balance** + as-of date (updates “current” balance).
3. Preview: new vs already-present (fingerprint).
4. Commit new rows only; audit log of import.

Fingerprint = normalized row fields (no broker id in sample). Re-import same file → 0 new rows. Until a second real export exists, **fabricate overlapping JSON** (agent or test fixture derived from the sample) to validate dedupe.

## UI sketch

1. **Dashboard** — current account balance; period income & expenses; recent imports / reports.
2. **Import** — file + optional balance; reconcile preview; history.
3. **Activity** — filterable transactions (credits/debits).
4. **Reports** — build month/year/range report → save; browse saved reports.

## Technical direction

| Piece | Choice |
|-------|--------|
| Core | Go (`importjson`, `ledger`, `classify`, `report`) |
| Store | SQLite — transactions, fingerprints, balance snapshots, **saved reports** (all in one DB file) |
| UI | Wails — frontend bundled inside the binary/app |
| Money | integer cents or decimal |
| Ship | Single `.exe` / `.app` — see [ui-toolkit.md](./ui-toolkit.md) |

## Out of scope (v1)

- Positions / lots / cost basis
- Live broker sync
- Cloud / multi-user
- Requiring the user to install Node, Go, or a separate DB

## Decisions (locked for v1)

1. **Trust display name** — configurable in-app; default **Living Trust**
2. **Journal** — **transfer** (excluded from expense totals)
3. **Account balance on import** — **always optional** (blank = leave prior unchanged)
4. **Optional PDF/HTML file export** — icebox (`feat-012`); print via OS dialog shipped in feat-022. Canonical store remains SQLite.
5. **Product repo** — `source/trust-ledger` (Helix backlog module **`trustledger`**, epic-001)

## Open questions

- None blocking MVP kickoff. Revisit nudge-if-stale balance UX during UI shaping.

## Acceptance themes

- Sample import once → all rows stored; re-import → 0 new.
- Fabricated overlapping import → only novel fingerprints inserted.
- Report income / expenses / balance; **stored in SQLite**; history reopen matches saved snapshot.
- Quarterly packet includes expenses by category, debts as of quarter end, and net available when a balance exists.
- No report artifacts required on the filesystem for normal use (print is an explicit user action).
- Windows and macOS: run from bundled app on current machines (2-person audience).
