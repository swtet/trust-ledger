# Trust Ledger

Local desktop app (Windows + macOS) for living-trust **beneficiary reporting**:

- Import Schwab-style brokerage **JSON** transaction exports
- **Reconcile** periodic/overlapping imports (no duplicate rows)
- Report **income (credits)**, **expenses (debits)**, **current account balance** (entered manually)
- **Save reports** in embedded SQLite
- **Wails** UI — one bundled app per OS

## Status

Helix product clone under `source/trust-ledger`. Backlog seeded (`epic-001` MVP). Implementation starts after stories are groomed to **plan-ready**.

## Docs

| Path | Purpose |
|------|---------|
| [AGENTS.md](AGENTS.md) | Agent rules, backlog, defaults |
| [docs/research/](docs/research/) | Product research + schema |
| [backlog/](backlog/) | Markdown Kanban (`trustledger` module) |
| [examples/](examples/) | Sample transaction export |

## Dev (once implemented)

Expect Go + Wails tooling on the **build** machine. End users only need the built app.

## GitHub

This folder is its own git repository. Create an empty repo on your personal GitHub, then:

```bash
cd source/trust-ledger
git remote add origin git@github.com:<you>/trust-ledger.git
git push -u origin main
```
