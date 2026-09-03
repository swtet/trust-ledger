# Trust Ledger — UX principles

## Users

Trustee runs imports and builds reports; beneficiary may view saved reports with the trustee.

## Principles

1. **Money first** — income, expenses, debts, net available, and balance are visible on Dashboard and Reports.
2. **Preview before commit** — imports never write without showing new vs duplicate counts.
3. **Optional balance** — never block import on account value; blank leaves prior value.
4. **Saved reports are snapshots** — reopening does not recompute from a changed ledger. Print / Save as PDF is a copy of that snapshot.
5. **Empty states guide** — empty DB shows how to import the sample file; no blank tables.
6. **Errors are plain language** — parse failures name the file and the problem.
7. **Destructive rarity** — no bulk delete of ledger history; import is additive/deduped only. Debt delete and category delete confirm first.
8. **Beneficiary honesty** — quarterly packets show trust value and outstanding debts together (net available).
