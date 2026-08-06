# Trust Ledger — UX principles

## Users

Trustee runs imports and builds reports; beneficiary may view saved reports with the trustee.

## Principles

1. **Money first** — income, expenses, and balance are always visible on Dashboard and Reports.
2. **Preview before commit** — imports never write without showing new vs duplicate counts.
3. **Optional balance** — never block import on account value; blank leaves prior value.
4. **Saved reports are snapshots** — reopening does not recompute from a changed ledger.
5. **Empty states guide** — empty DB shows how to import the sample file; no blank tables.
6. **Errors are plain language** — parse failures name the file and the problem.
7. **Destructive rarity** — no bulk delete in v1; import is additive/deduped only.
