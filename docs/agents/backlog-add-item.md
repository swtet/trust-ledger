# Adding a trustledger backlog item

**Module:** `trustledger`

From **`source/trust-ledger/`**:

```bash
npm run backlog:create-item -- <type> "<title>"
```

Types: `feature`, `bug`, `chore`, `spike`, `epic`.

Never hand-edit **`backlog/trustledger/_scripts/registry.json`**.

| Intent | Folder |
|--------|--------|
| Raw idea | `00-inbox` |
| Refinement | `01-design-refinement` |
| Ready to implement | `02-plan-ready` |
| Active | `03-in-progress` |
| Done | `04-done` |
| Parked | `05-icebox` |

```bash
npm run backlog:move-item -- feat-002 02-plan-ready
```
