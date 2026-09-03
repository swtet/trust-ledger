# Try Trust Ledger locally (Windows)

## Quick start

1. Build (or use an existing binary):

```bash
cd source/trust-ledger
# PATH must include $(go env GOPATH)/bin for the wails CLI
wails build
```

2. Run:

```bash
.\build\bin\TrustLedger.exe
```

Or during development:

```bash
wails dev
```

## First-run checklist

1. **Import** → Choose JSON file → select `examples/sample-brokerage-transactions.json`
2. Confirm preview shows new rows; optionally enter an account balance + as-of date
3. **Commit import**
4. **Dashboard** — YTD income/expenses; set balance if you skipped it on import
5. Re-import the same file — should show **0 new** / all skipped
6. **Activity** — categorize expenses, add notes; **Needs attention** for uncategorized expenses and unrecognized Funds Paid. **Manage categories** on this page.
7. **Debts** — add outstanding amounts with an as-of date (beneficiary reporting).
8. **Reports** → Current quarter (or Previous / pick) → **Preview** → **Save report** → **Print / Save as PDF**
9. **Undo last import** (Import screen) — removes only the newest batch’s rows
10. **Reset all data** (Dashboard → Danger zone) — full wipe for a clean slate

## Data location

| OS | SQLite path |
|----|-------------|
| Windows | `%AppData%\trust-ledger\trust-ledger.db` |
| macOS | `~/Library/Application Support/trust-ledger/trust-ledger.db` |

Prefer **Reset all data** in the app over deleting the file by hand.

## Platform builds

CI (`.github/workflows/build.yml`) produces:

- **Windows:** `windows/amd64` → `TrustLedger.exe`
- **macOS:** `darwin/arm64` on `macos-latest` (Apple Silicon only — no older Intel/macOS-13 matrix)

Local Windows: `wails build` → `build/bin/TrustLedger.exe`.  
Wails v2 cannot cross-compile macOS from Windows; use CI or a Mac.
