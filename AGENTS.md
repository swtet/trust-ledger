# Agent instructions (trust-ledger)

Local **Go + Wails** desktop app for a living trust: import Schwab-style JSON transactions, reconcile/dedupe, report **income**, **external contributions**, **expenses** (including Schwab One checks, with budget categories), **outstanding debts**, and **current account balance** (manual). Saved reports live in **embedded SQLite**. Audience: two people on current Windows/macOS.

**Not** a Lyo module — standalone Helix product clone under `source/trust-ledger`.

## Research (product-owned)

- [docs/research/research.md](docs/research/research.md)
- [docs/research/schema-notes.md](docs/research/schema-notes.md)
- [docs/research/ui-toolkit.md](docs/research/ui-toolkit.md)
- Sample export: [examples/](examples/)

Helix scratchpad (optional): `research/personal/ledger-app/` (points here).

## Product defaults (locked for v1)

| Topic | Default |
|-------|---------|
| Trust display name | Configurable in-app; default **Living Trust** |
| `Journal` actions | **Transfer** — shown as a separate expense rollup line; included in **total** expenses |
| `Funds Paid` | **Expense** only when description matches a Schwab One check (`SCHWAB ONE CHECK` + digits, flexible spacing). Other Funds Paid stay **other** until the trustee counts that type as an expense from Activity. A rule marks rows as expenses and does not assign a budget category. **Needs attention** is outflows not yet counted as expenses, plus uncategorized expenses |
| Expense **categories** | Budget labels (Insurance, Taxes, Gas, …), separate from accounting bucket; managed on Activity |
| Debts | Dated outstanding register (left nav); quarterly packet uses latest outstanding on/before quarter end. Dashboard outstanding debt is the latest balance of every active debt, including a balance dated after today |
| Quarterly reports | Calendar quarters; snapshot in SQLite; print via OS dialog (Save as PDF). Packet: income, expenses by category, debts, **net available = balance − debts**, balance as of |
| `Funds Received` | **Contribution** (lifetime external inflow) — reported separately from income; `Auto S1 Credit` excluded |
| Summary order | Contributions → Income → Expenses → Balance → Debts → Net available (dashboard and reports) |
| Account balance on import | **Always optional** |
| Report storage | **SQLite only** (no reports folder) |
| UI | **Wails**; single bundled `.exe` / `.app` |
| Overlap tests | **Fabricate** overlapping JSON from sample |

## Backlog

| Item | Location |
|------|----------|
| Module id | **`trustledger`** |
| Backlog root | `backlog/trustledger/` |
| Index | [backlog/README.md](backlog/README.md) |
| Program epic | [epic-001](backlog/trustledger/04-done/epic-001-trust-ledger-mvp.md) (MVP delivered); [epic-018](backlog/trustledger/04-done/epic-018-budget-categories-debts-and-quarterly-pa.md) (categories, debts, quarterly packets delivered) |

**Helix:** from Helix workspace root:

```bash
npm run repo-backlog-read -- --params "{\"workspaceRoot\":\"c:/Helix\",\"repoFolder\":\"trust-ledger\",\"backlogModule\":\"trustledger\",\"itemId\":\"feat-002\"}"
```

**Before implementing:** Helix plan-ready contract (folder `02-plan-ready/`, `plan_ready_basis: shaped`, `## Agent Implementation Plan`; UI stories also need `## UX Specification`).

**Backlog CLI** (from this repo root; Node required for scripts only):

```bash
npm run backlog:create-item -- feature "My story title"
npm run backlog:validate
npm run backlog:move-item -- feat-002 02-plan-ready
npm run backlog:prepare-commit -- --story feat-002
```

See [docs/agents/backlog-add-item.md](docs/agents/backlog-add-item.md).

## Coding notes (agents)

- Prefer domain logic in Go packages; keep Wails UI thin.
- Money: integer cents or decimal — never float.
- `gofmt` before finishing Go changes.
- Tests: golden parse of sample JSON; fabricated overlap for dedupe.
- UI stories: follow Helix `enabling.ui-ux-design` (UX Specification in story before build).

## Prepare to commit

When the developer says **prepare to commit**, follow Helix root `AGENTS.md` and [6-done](../../.agents/skills/6-done/SKILL.md): promote story to `04-done/`, update `.order`, epic links, and add `docs/project-history/trustledger/YYYY-MM-DD_<id>.md` for substantive work. Propose Conventional Commits message + PR text; do not commit unless asked (or autonomous delivery is active).

## Autonomous delivery

When the developer says **continue delivery** / **autonomous mode**, use Helix `enabling.autonomous-delivery` against module **`trustledger`**, queue from `02-plan-ready/.order` (after grooming).

Follow-on stories that depend on an unmerged feature branch start on a new `feat/feat-NNN-…` branch from that commit. Do not add those story commits onto the previous epic branch.
