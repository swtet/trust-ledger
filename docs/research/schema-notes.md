# Schema notes — brokerage transaction JSON

**Source sample:** `examples/sample-brokerage-transactions.json` (redacted fixture; same schema as a Schwab-style export)  
**Likely origin:** Charles Schwab (or compatible) brokerage account transaction export for a living trust.  
**Analyzed:** 2026-08-06

## Top-level object

| Field | Sample | Meaning |
|-------|--------|---------|
| `FromDate` | `"02/06/2026"` | Export window start (`MM/DD/YYYY`) |
| `ToDate` | `"08/06/2026"` | Export window end |
| `TotalTransactionsAmount` | `"$9,695.19"` | Net of all signed `Amount` values in the file (verified: sum = header) |
| `TotalFeesAndCommAmount` | `"$0.00"` | Aggregate fees in export window |
| `BrokerageTransactions` | array | Transaction rows (synthetic sample has a representative mix) |

Header dates may be wider than the earliest/latest row date (sample rows span `03/24/2026`–`08/06/2026` while `FromDate` is `02/06/2026`).

## Transaction row

| Field | Type in file | Notes |
|-------|--------------|--------|
| `Date` | string | Usually `MM/DD/YYYY`. Sometimes `"MM/DD/YYYY as of MM/DD/YYYY"` (Bank Interest). Parse carefully; store trade date + optional as-of date. |
| `Action` | string | Activity type (see below). Primary classifier for income / debit / credit views. |
| `Symbol` | string | Ticker when applicable; `""` for cash/journal/fee/billpay. |
| `Description` | string | Free text (security name, payee, journal note). |
| `Quantity` | string | Share qty for buys (e.g. `"415"`); else `""`. |
| `Price` | string | Money-like when set (e.g. `"$92.315"`); else `""`. |
| `Fees & Comm` | string | Money or `""`. All empty in sample. |
| `Amount` | string | Signed cash impact with `$` and commas, e.g. `"$68.95"`, `"-$2,004.13"`. |
| `AcctgRuleCd` | string | Always `"1"` in sample — keep but do not rely on yet. |

### Money parsing

- Strip `$` and `,`; treat empty as null/zero as appropriate.
- Preserve sign: positive = credit/inflow to cash, negative = debit/outflow (brokerage cash convention in this export).
- Prefer `decimal` (or integer cents) in Go — never float for money.

## Actions observed (sample)

| Action | Count | Typical `Amount` | Role for trust UI |
|--------|------:|------------------|-------------------|
| `Cash Dividend` | 46 | + | **Income** (by symbol) |
| `Buy` | 31 | − (cash out for securities) | Investment activity (not “expense”) |
| `Qualified Dividend` | 10 | + | **Income** |
| `Funds Paid` | — | − | **Schwab One checks** (`SCHWAB ONE CHECK` + digits) are **expenses**; other Funds Paid stay **other** until classified |
| `Auto S1 Debit` | 7 | − | Bill pay / ACH out — **outflow** |
| `Non-Qualified Div` | 4 | + | **Income** |
| `Bank Interest` | 4 | + | **Income** (cash) |
| `Advisor Fee` | 3 | − | Fee **outflow** |
| `Journal` | 2 | − | Internal transfer — track separately |
| `Auto S1 Credit` | 2 | + | ACH in / verify — **inflow** |
| `Funds Received` | 2 | + | Large contributions — **inflow** |

Unknown future actions should import safely and land in an “Other” bucket until classified.

## What this file is *not*

- Not a full double-entry general ledger.
- No positions, holdings, or total account market value.
- **Total account value** for beneficiary reports is entered manually in the app (e.g. on import), from whatever source you already use — not parsed from this JSON.

## Dedup fingerprint (proposed)

No broker-provided transaction id in the sample. For overlapping periodic imports, propose a **content fingerprint** of normalized fields:

`date | action | symbol | description | quantity | price | fees | amount | acctgRuleCd`

Synthetic sample rows are unique under exact match. Still expect rare collisions (two identical dividends same day) — UI should show “possible duplicate” and allow force-include.

Also store **import batch** metadata: source filename, import time, header `FromDate`/`ToDate`, counts new/dup/skipped.
