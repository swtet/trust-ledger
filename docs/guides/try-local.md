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
6. **Reports** → Preview a date range → **Save report** → Open from history
7. **Undo last import** (Import screen) — removes only the newest batch’s rows
8. **Reset all data** (Dashboard → Danger zone) — full wipe for a clean slate

## Data location

| OS | SQLite path |
|----|-------------|
| Windows | `%AppData%\trust-ledger\trust-ledger.db` |
| macOS | `~/Library/Application Support/trust-ledger/trust-ledger.db` |

Prefer **Reset all data** in the app over deleting the file by hand.

## Platform builds

- **Windows (this machine):** `wails build` → `build/bin/TrustLedger.exe`
- **macOS:** build on a Mac, or use GitHub Actions workflow `.github/workflows/build.yml` (darwin/universal artifact). Wails v2 cannot cross-compile macOS from Windows.
