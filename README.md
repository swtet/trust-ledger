# Trust Ledger

Local desktop app (Windows + macOS) for living-trust **beneficiary reporting**:

- Import Schwab-style brokerage **JSON** transaction exports
- **Reconcile** periodic/overlapping imports (no duplicate rows)
- Report **income**, **expenses by category**, **debts**, and **current account balance** (manual)
- **Save reports** in embedded SQLite; print quarterly packets via the OS print dialog
- **Wails** UI — bundled app

## Try it (Windows)

```bash
cd source/trust-ledger
wails build
.\build\bin\TrustLedger.exe
```

Dev mode: `wails dev` (requires Go + Wails CLI + Node for the frontend watcher).

Full checklist: [docs/guides/try-local.md](docs/guides/try-local.md)

Import the synthetic sample: `examples/sample-brokerage-transactions.json`.

## Requirements (developers)

- Go 1.25+
- [Wails v2](https://wails.io) CLI (`go install github.com/wailsapp/wails/v2/cmd/wails@latest`)
- Node.js (frontend build)

## Tests

```bash
go test ./...
```

## Docs

| Path | Purpose |
|------|---------|
| [AGENTS.md](AGENTS.md) | Agent rules, backlog |
| [docs/research/](docs/research/) | Product research |
| [docs/agents/ui-design-system.md](docs/agents/ui-design-system.md) | UI tokens |
| [backlog/](backlog/) | Kanban (`trustledger`) |

## GitHub

```bash
cd source/trust-ledger
gh repo create trust-ledger --private --source=. --remote=origin --push
```
