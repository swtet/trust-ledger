# Backlog Scripts (Agent Contract)

Scripts in this folder are intended for **agent and automation use**. They follow a strict contract so agents can invoke them reliably.

## Module selector

Scripts resolve the backlog root as **`backlog/<module>/`** relative to the current working directory (HanAde repo root).

- **Default module:** `hanade` (omit flag).
- **Override:** pass **`--module <id>`** or set **`BACKLOG_MODULE`** (only needed if multiple modules are added later).

Registry: **`backlog/hanade/_scripts/registry.json`** — do not edit by hand.

## Invocation

- **Always run from `source/HanAde/`** (this repo root). From Helix root: `cd source/HanAde` first.
- Scripts live in **`backlog/_scripts/`** (not under `backlog/hanade/_scripts/` except `registry.json`).
- Commands:
  - `pnpm backlog:next-id <type>`
  - `pnpm backlog:create-item <type> "<title>"`
  - `pnpm backlog:move-item <id> <target-folder>`
  - `pnpm backlog:validate` / `pnpm backlog:validate:fix`
  - `pnpm backlog:pm-report`, `pnpm backlog:prepare-commit`, `pnpm backlog:list-items`
  - Or: `node backlog/_scripts/validate.js`, etc.

## Arguments

- **next-id.js**: One positional argument — the item type (`feature`, `bug`, `chore`, `spike`, or `epic`).
- **create-item.js**: Two positional arguments — item type and title (`<type> "<title>"`).
- **move-item.js**: Two positional arguments — item id and target folder (`<id> <target-folder>`).
- **validate.js**: Optional `--fix` to repair registry and clean invalid `.order` entries. No interactive prompts.
- **prepare-to-commit.js**: Optional `--story <id>` to force a target story when inference is ambiguous.
- **list-items.js**: Optional filters/sort/output — `--folder <name>|all`, `--status <status>`, `--sort refinement|default`, `--limit N`, `--format tsv|json`.

## Output

All scripts write **exactly one line of JSON** to stdout on both success and failure.

### Standard response envelope

```json
{
  "ok": true,
  "command": "next-id",
  "data": {},
  "error": null,
  "meta": { "contractVersion": "1", "timestamp": "..." }
}
```

- On failure: `ok: false`, `data: null`, `error: { code, message, details }`.

- **stderr**: Error messages (e.g. invalid type, file errors).

### next-id.js

- **Agent consumption**: read `result.data.id`.

### create-item.js

- **Shape**: `data.path` (example: `backlog/lyo/00-inbox/chore-089-backlog-script-create-item.md`).
- **Behavior**: Allocates id via next-id, fills `_templates/item.md`, writes new item under `00-inbox`, appends id to `00-inbox/.order` when present.

### move-item.js

- **Shape**: `data.path` (new location), plus `data.id`, `data.sourceFolder`, `data.targetFolder`.
- **Behavior**: Moves an existing item by id between backlog folders, updates frontmatter (`status`, `last_updated`, removes `design_stage` when leaving refinement), and synchronizes source/target `.order` files.

### validate.js

- **Agent consumption**: read `result.data.findings` and `result.data.hasError`.
- **Placeholders**: Refs of the form `TBD:<descriptor>` (e.g. in `phases`, `blocked_by`, `depends_on`, `prerequisite_for`) are placeholders for items not yet created; validate skips existence checks for them and may emit `check: "placeholder"` info. Replace placeholders with the real id when the item is created.
- **Structured refs**: Validate checks that every non-placeholder id in `phases`, `blocked_by`, `depends_on`, and `prerequisite_for` has a corresponding item file; missing refs produce `ref-integrity` or `epic-integrity` errors.
- **Epic phase markers**: Phase strings starting with `implemented:` or `pending:` are not backlog ids; validate emits `epic-phase-marker` info only.
- **PM fields**: Warns when `effort` or `pillar` is missing or invalid (see `backlog/lyo/_meta/pillars.json` for allowed pillar ids).

### pm-report.js

- **Args**: First positional = subcommand: `quick-wins` | `roadmap` | `epic-progress` | `blockers` | `stale` | `distribution` | `weekly` | `threads` | `dependencies` | `summary` (default if omitted).
- **Flags**: `--format md` writes `backlog/lyo/_reports/<subcommand>.md` (or `summary.md` for `summary`). `--stale-days N` for `stale` and for stale section inside `summary` (default 14). `--recent-commits N` (default 20) controls how far back in git log to scan for story IDs in the `threads` section.
- **Note:** `summary` is the recommended single-pane report and includes the weekly digest content, development threads, and dependency map.
- **`threads`**: Parses git log for story IDs, groups by parent epic or pillar, shows recently completed items, next-up candidates, and blocked items per development thread. Also detects in-flight work from the current branch name.
- **`dependencies`**: Builds a directed graph from `blocked_by`, `depends_on`, and `prerequisite_for` frontmatter fields. Produces unlock chains (transitive), critical path table, cross-pillar dependencies, and stale blocker references.
- **Shape (stdout)**: Envelope with `data` payload. For markdown mode use `result.data.written`; for JSON mode use `result.data.subcommand` + `result.data.data`.

### backfill-effort-pillar.js

- **Args**: `--dry-run` lists paths that would change; otherwise patches frontmatter to add missing `effort` / `pillar` using heuristics (bootstrap only; correct in grooming).
- **Output**: `result.data.updated`, `result.data.dryRun`, `result.data.candidates`.

### prepare-to-commit.js

- **Purpose**: Scripted pre-commit report for agent workflows. Infers story id from changed backlog files (or accepts `--story`), reads AC checkbox state, summarizes changed files, and drafts commit message + PR body.
- **Project history**: When `storyId` is set, `data.historyEntry` includes **`relativePath`** under **`docs/project-history/<module>/`** and **`backlogModule`**. **`<module>`** resolves from **`BACKLOG_MODULE`** / `--module`, else a single `backlog/<module>/` path in the change set, else the module containing the story file, else **`lyo`**. See [docs/project-history/README.md](../../../docs/project-history/README.md).
- **Output**: Envelope `data` includes `backlogModule`, `storyId`, `inferredStoryId`, `ready`, `changedFiles`, `diffStat`, `commitMessage`, `prBody`, and `historyEntry` when applicable.
- **Exit codes**: `0` when ready, `1` when not ready or on failure.

### list-items.js

- **Purpose**: List backlog items with filters and parseable output for refinement and inbox triage workflows.
- **Default behavior**: `--folder all --limit 20 --format tsv --sort default`.
- **Output envelope**: standard contract JSON line with `command: "list-items"`.
- **Data shape**: `result.data = { format, total, returned, rows, tsv? }`.
- **TSV mode** (`--format tsv`): rows are in `result.data.rows`; rendered TSV string is in `result.data.tsv`.
- **JSON mode** (`--format json`): rows are in `result.data.rows` (no `tsv` field).

## Exit codes

- **0**: Success.
- **1**: Failure (invalid input, validation errors, etc.).

## Idempotency

- **next-id.js**: Not idempotent. Each successful call increments the global ID registry.
- **validate.js**: Read-only unless `--fix` is passed; with `--fix` it may rewrite `registry.json` and `.order` files.

## Files

| File          | Purpose |
|---------------|--------|
| `lib.js`      | Shared helpers: type→prefix map, `scanItems()`, `parseId()`, `parseFrontmatter()`, `isPlaceholder()`, `loadPillars()`, `VALID_EFFORTS`, `isEpicType()`. |
| `next-id.js`  | Returns next global ID for given type; bootstraps registry from existing items if missing. |
| `create-item.js` | Creates a new backlog item from template in `00-inbox` using next-id and prints created path. |
| `move-item.js` | Moves an item between backlog folders by id and syncs frontmatter + `.order` files. |
| `validate.js` | Runs full backlog validation; optional `--fix` to repair registry and `.order` files. |
| `pm-report.js` | PM views from declared `effort` / `pillar` / status; optional markdown under `_reports/`. |
| `backfill-effort-pillar.js` | One-time bootstrap for missing `effort` / `pillar` on legacy items. |
| `prepare-commit-lib.js` | Shared analysis helpers for scripted prepare-to-commit flow. |
| `prepare-to-commit.js` | Generates machine-readable pre-commit report and draft commit/PR text. |
| `list-items.js` | Lists backlog items with folder/status filters and TSV/JSON output. |
| `contract.js` | Shared JSON response envelope helpers (`ok`, `command`, `data`, `error`, `meta`). |
| `registry.json` | Created on first `next-id` run; stores `next` (global sequence number). Do not gitignore. **Agents: do not edit this file.** Only the next-id script may write it. To get a new id, run `pnpm backlog:next-id <type>`; never set or change `next` manually. |
