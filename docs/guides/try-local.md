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

## Data location

SQLite DB (Windows): `%AppData%\trust-ledger\trust-ledger.db`

Delete that file to reset.
