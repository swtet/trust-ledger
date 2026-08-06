# Backlog (trust-ledger)

Work is tracked under **`backlog/trustledger/`**.

Helix agents:

```bash
npm run repo-backlog-read -- --params "{\"repoFolder\":\"trust-ledger\",\"backlogModule\":\"trustledger\",\"itemId\":\"feat-002\"}"
```

(from Helix workspace root; include `workspaceRoot` if required by your tool params)

## Module

| Module | Purpose |
|--------|---------|
| **trustledger** | Trust ledger MVP — import, dedupe, reports, Wails UI |

## Layout

```
backlog/
├── README.md
├── _scripts/                 # Automation (default module: trustledger)
└── trustledger/
    ├── 00-inbox … 05-icebox/
    ├── _meta/pillars.json
    ├── _templates/item.md
    ├── _scripts/registry.json
    └── _reports/
```

Run backlog scripts from **`source/trust-ledger/`**.

## Scripts

`npm run backlog:next-id`, `backlog:create-item`, `backlog:validate`, `backlog:move-item`, `backlog:list-items`, `backlog:prepare-commit`, `backlog:pm-report`

## Project history

`docs/project-history/trustledger/`
