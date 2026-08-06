# UI: Wails (decided) + bundling

**Decision:** Use **Wails** for the desktop UI.

**Audience:** Two people on normal current Windows / macOS. No need to design for odd or old machines.

**Constraint:** One bundled app per OS. Users do not install Node, Go, npm, or a separate database.

## What “bundled” means

| Who | What they need |
|-----|----------------|
| **Developer / agent** | Go + Wails CLI to *build* (dev only) |
| **Users** | The built `.exe` or `.app` |

Frontend assets are embedded at build time. SQLite runs in-process; the app’s data file (ledger + **saved reports**) is the DB — not a reports folder on disk.

## OS webview

Wails uses the OS webview (macOS WKWebView; Windows WebView2). On current Windows 10/11 and macOS that these two users run, that is already present. No special runtime story for this audience.

## Build targets

- `windows/amd64` → single executable (or simple installer if desired)
- `darwin/arm64` (and amd64 if needed) → `.app`

Prefer building on each platform (or CI matrix) when shipping both.
