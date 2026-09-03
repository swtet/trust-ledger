# Trust Ledger — UI design system

Small desktop app for two users. Dense, calm money UI — not a marketing page.

## Tokens (CSS variables)

```css
:root {
  --color-bg: #f4f1ec;
  --color-surface: #fffdf9;
  --color-ink: #1c1917;
  --color-muted: #57534e;
  --color-border: #d6d3d1;
  --color-accent: #0f766e;
  --color-accent-ink: #f0fdfa;
  --color-credit: #166534;
  --color-debit: #9f1239;
  --color-danger: #b91c1c;
  --color-outlier-row: #fafaf9;
  --font-sans: "Segoe UI", system-ui, sans-serif;
  --font-mono: "Cascadia Mono", "Consolas", monospace;
  --radius: 6px;
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 24px;
}
```

## Rules

- Use CSS variables only for colors, spacing, radii — no one-off hex in components.
- Tables: compact rows, mono for amounts, right-align money.
- Credits use `--color-credit`; debits/expenses use `--color-debit`.
- Primary actions: solid `--color-accent` button; secondary: border only.
- Nav: left tabs — Dashboard, Import, Activity, Debts, Reports. Categories are managed from Activity, not a nav item.
- Avoid cards-in-cards; one surface per section.
- No purple gradients, glow, or pill-stat clusters.
