import './style.css'
import {
  GetStatus,
  PickImportFile,
  PreviewImportPath,
  CommitImport,
  ListImports,
  ListTransactions,
  GetPeriodTotals,
  SavePeriodReport,
  ListSavedReports,
  GetSavedReport,
  SetBalance,
  SetTrustName,
  UndoLastImport,
  ResetDatabase,
} from '../wailsjs/go/main/App.js'

const appEl = document.getElementById('app')
let page = 'dashboard'
let importPreview = null
let importPath = ''
let error = ''

function moneyClass(s) {
  if (!s || s === '—') return ''
  return String(s).startsWith('-') ? 'debit' : 'credit'
}

function esc(s) {
  return String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

/** Expenses / Transfers / Total rollup inside one stat surface. */
function expenseRollupHTML(totals, label) {
  const t = totals || {}
  const hasRollup = t.transfers != null || t.totalExpenses != null || t.transferCents != null
  if (!hasRollup) {
    return `
      <div class="stat">
        <div class="label">${esc(label)}</div>
        <div class="value debit">${esc(t.expenses || '$0.00')}</div>
      </div>`
  }
  return `
    <div class="stat">
      <div class="label">${esc(label)}</div>
      <div class="stat-breakdown">
        <div class="stat-breakdown-row">
          <span>Expenses</span>
          <span class="debit">${esc(t.expenses || '$0.00')}</span>
        </div>
        <div class="stat-breakdown-row">
          <span>Transfers</span>
          <span class="debit">${esc(t.transfers || '$0.00')}</span>
        </div>
        <div class="stat-breakdown-row total">
          <span>Total</span>
          <span class="debit">${esc(t.totalExpenses || t.expenses || '$0.00')}</span>
        </div>
      </div>
    </div>`
}

function parseSavedTotals(rep) {
  if (!rep?.payloadJson) {
    return { expenses: rep?.expenses, income: rep?.income }
  }
  try {
    const payload = JSON.parse(rep.payloadJson)
    return payload?.totals || { expenses: rep.expenses, income: rep.income }
  } catch {
    return { expenses: rep.expenses, income: rep.income }
  }
}

async function render() {
  appEl.innerHTML = `
    <nav>
      <div class="brand">Trust Ledger</div>
      ${navBtn('dashboard', 'Dashboard')}
      ${navBtn('import', 'Import')}
      ${navBtn('activity', 'Activity')}
      ${navBtn('reports', 'Reports')}
    </nav>
    <main id="main"></main>
  `
  appEl.querySelectorAll('nav button[data-page]').forEach((b) => {
    b.addEventListener('click', () => {
      page = b.dataset.page
      error = ''
      render()
    })
  })
  const main = document.getElementById('main')
  try {
    if (page === 'dashboard') await renderDashboard(main)
    if (page === 'import') await renderImport(main)
    if (page === 'activity') await renderActivity(main)
    if (page === 'reports') await renderReports(main)
  } catch (e) {
    main.innerHTML = `<div class="error">${esc(e?.message || e)}</div>`
  }
}

function navBtn(id, label) {
  return `<button type="button" data-page="${id}" class="${page === id ? 'active' : ''}">${label}</button>`
}

async function renderDashboard(main) {
  const st = await GetStatus()
  const ytd = st.ytd || {}
  const bal = st.balance
  main.innerHTML = `
    <h1>${esc(st.trustName || 'Living Trust')}</h1>
    <p class="muted">Local DB: ${esc(st.dbPath)} · ${esc(st.transactionCount)} transactions</p>
    ${error ? `<div class="error">${esc(error)}</div>` : ''}
    <div class="stats">
      <div class="stat">
        <div class="label">Account balance${bal ? ` (as of ${esc(bal.asOf)})` : ''}</div>
        <div class="value">${esc(bal ? bal.amount : '—')}</div>
      </div>
      <div class="stat">
        <div class="label">YTD income</div>
        <div class="value credit">${esc(ytd.income || '$0.00')}</div>
      </div>
      <div class="stat">
        <div class="label">YTD contributions</div>
        <div class="value credit">${esc(ytd.contributions || '$0.00')}</div>
      </div>
      ${expenseRollupHTML(ytd, 'YTD expenses')}
    </div>
    <h2>Trust name</h2>
    <div class="row">
      <label>Display name<input id="trustName" value="${esc(st.trustName || '')}" /></label>
      <button type="button" class="secondary" id="saveName">Save name</button>
    </div>
    <h2>Set balance</h2>
    <div class="row">
      <label>Amount<input id="balAmt" placeholder="$1,234,567.89" /></label>
      <label>As of<input id="balAsOf" placeholder="YYYY-MM-DD" /></label>
      <button type="button" class="primary" id="saveBal">Save balance</button>
    </div>
    <h2>Danger zone</h2>
    <p class="muted">Wipes transactions, imports, balances, and saved reports. Trust name resets to Living Trust.</p>
    <div class="row">
      <button type="button" class="danger" id="resetDb">Reset all data…</button>
    </div>
    ${st.transactionCount === 0 ? `<div class="empty">No transactions yet. Go to <strong>Import</strong> and load <code>examples/sample-brokerage-transactions.json</code>.</div>` : ''}
  `
  document.getElementById('saveName').onclick = async () => {
    error = ''
    try {
      await SetTrustName(document.getElementById('trustName').value)
      await render()
    } catch (e) {
      error = e?.message || String(e)
      await render()
    }
  }
  document.getElementById('saveBal').onclick = async () => {
    error = ''
    try {
      await SetBalance(
        document.getElementById('balAmt').value,
        document.getElementById('balAsOf').value,
        '',
      )
      await render()
    } catch (e) {
      error = e?.message || String(e)
      await render()
    }
  }
  document.getElementById('resetDb').onclick = async () => {
    const ok = window.confirm(
      'Reset ALL local data?\n\nThis deletes transactions, import history, balances, and saved reports. This cannot be undone.',
    )
    if (!ok) return
    error = ''
    try {
      await ResetDatabase()
      await render()
    } catch (e) {
      error = e?.message || String(e)
      await render()
    }
  }
}

async function renderImport(main) {
  const history = await ListImports()
  main.innerHTML = `
    <h1>Import</h1>
    <p class="muted">Choose a Schwab-style JSON export. Overlapping rows are skipped by fingerprint.</p>
    ${error ? `<div class="error">${esc(error)}</div>` : ''}
    <div class="row">
      <button type="button" class="primary" id="pick">Choose JSON file…</button>
      <button type="button" class="secondary" id="undoLast" ${history?.length ? '' : 'disabled'}>Undo last import</button>
    </div>
    <p class="muted">Undo removes only the newest import’s transactions. Account balance snapshots are kept.</p>
    <div id="preview"></div>
    <h2>Import history</h2>
    ${historyTable(history)}
  `
  const previewEl = document.getElementById('preview')
  if (importPreview) {
    previewEl.innerHTML = previewHTML(importPreview)
    wirePreviewActions()
  }
  document.getElementById('pick').onclick = async () => {
    error = ''
    try {
      const path = await PickImportFile()
      if (!path) return
      importPath = path
      importPreview = await PreviewImportPath(path)
      await render()
    } catch (e) {
      error = e?.message || String(e)
      importPreview = null
      await render()
    }
  }
  const undoBtn = document.getElementById('undoLast')
  if (undoBtn && !undoBtn.disabled) {
    undoBtn.onclick = async () => {
      const latest = history[0]
      const ok = window.confirm(
        `Undo last import?\n\nFile: ${latest.filename}\nInserted: ${latest.inserted}\n\nBalance snapshots are not removed.`,
      )
      if (!ok) return
      error = ''
      try {
        await UndoLastImport()
        importPreview = null
        await render()
      } catch (e) {
        error = e?.message || String(e)
        await render()
      }
    }
  }
}

function previewHTML(p) {
  return `
    <div class="panel">
      <strong>${esc(p.filename)}</strong>
      <p class="muted">Window ${esc(p.fromDate)} → ${esc(p.toDate)} · ${esc(p.rowCount)} rows · header net ${esc(p.headerNet)}</p>
      <p><span class="credit">${esc(p.newCount)} new</span> · <span class="muted">${esc(p.dupCount)} already present</span></p>
      <div class="row">
        <label>Account balance (optional)<input id="impBal" placeholder="$…" /></label>
        <label>As of<input id="impAsOf" placeholder="YYYY-MM-DD" /></label>
        <label>Note<input id="impNote" placeholder="optional" /></label>
        <button type="button" class="primary" id="commit">Commit import</button>
      </div>
    </div>
  `
}

function wirePreviewActions() {
  const btn = document.getElementById('commit')
  if (!btn) return
  btn.onclick = async () => {
    error = ''
    try {
      await CommitImport(
        importPath,
        document.getElementById('impBal').value,
        document.getElementById('impAsOf').value,
        document.getElementById('impNote').value,
      )
      importPreview = null
      importPath = ''
      page = 'dashboard'
      await render()
    } catch (e) {
      error = e?.message || String(e)
      await render()
    }
  }
}

function historyTable(rows) {
  if (!rows?.length) return `<div class="empty">No imports yet.</div>`
  return `<table><thead><tr><th>When</th><th>File</th><th class="num">Inserted</th><th class="num">Skipped</th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td>${esc(r.importedAt)}</td><td>${esc(r.filename)}</td><td class="num">${esc(r.inserted)}</td><td class="num">${esc(r.skipped)}</td></tr>`).join('')}
  </tbody></table>`
}

async function renderActivity(main) {
  const year = new Date().getFullYear()
  main.innerHTML = `
    <h1>Activity</h1>
    ${error ? `<div class="error">${esc(error)}</div>` : ''}
    <div class="row">
      <label>From<input id="from" value="${year}-01-01" /></label>
      <label>To<input id="to" value="${new Date().toISOString().slice(0, 10)}" /></label>
      <label>Bucket
        <select id="bucket">
          <option value="all">All</option>
          <option value="income">Income</option>
          <option value="expense">Expense</option>
          <option value="buy">Buy</option>
          <option value="inflow">Inflow</option>
          <option value="transfer">Transfer</option>
          <option value="other">Other</option>
        </select>
      </label>
      <button type="button" class="primary" id="load">Load</button>
    </div>
    <div id="tbl"></div>
  `
  const load = async () => {
    const rows = await ListTransactions(
      document.getElementById('from').value,
      document.getElementById('to').value,
      document.getElementById('bucket').value,
    )
    const el = document.getElementById('tbl')
    if (!rows?.length) {
      el.innerHTML = `<div class="empty">No transactions in this filter.</div>`
      return
    }
    el.innerHTML = `<table><thead><tr><th>Date</th><th>Action</th><th>Symbol</th><th>Description</th><th>Bucket</th><th class="num">Amount</th></tr></thead><tbody>
      ${rows.map((r) => `<tr>
        <td>${esc(r.tradeDate)}</td><td>${esc(r.action)}</td><td>${esc(r.symbol)}</td>
        <td>${esc(r.description)}</td><td>${esc(r.bucket)}</td>
        <td class="num ${moneyClass(r.amount)}">${esc(r.amount)}</td>
      </tr>`).join('')}
    </tbody></table>`
  }
  document.getElementById('load').onclick = () => load().catch((e) => { error = e.message; render() })
  await load()
}

async function renderReports(main) {
  const year = new Date().getFullYear()
  let saved = await ListSavedReports()
  main.innerHTML = `
    <h1>Reports</h1>
    <p class="muted">Generate a period summary, then save a snapshot into the database.</p>
    ${error ? `<div class="error">${esc(error)}</div>` : ''}
    <div class="row">
      <label>From<input id="from" value="${year}-01-01" /></label>
      <label>To<input id="to" value="${new Date().toISOString().slice(0, 10)}" /></label>
      <button type="button" class="secondary" id="preview">Preview</button>
      <button type="button" class="primary" id="save">Save report</button>
    </div>
    <div id="previewBox"></div>
    <h2>Saved reports</h2>
    <div id="saved"></div>
  `
  const paintSaved = () => {
    const el = document.getElementById('saved')
    if (!saved?.length) {
      el.innerHTML = `<div class="empty">No saved reports yet.</div>`
      return
    }
    el.innerHTML = `<table><thead><tr><th>Title</th><th>Period</th><th class="num">Income</th><th class="num">Expenses</th><th class="num">Balance</th><th></th></tr></thead><tbody>
      ${saved.map((r) => `<tr>
        <td>${esc(r.title)}</td>
        <td>${esc(r.fromDate)} → ${esc(r.toDate)}</td>
        <td class="num credit">${esc(r.income)}</td>
        <td class="num debit">${esc(r.expenses)}</td>
        <td class="num">${esc(r.balance)}</td>
        <td><button type="button" class="secondary" data-id="${r.id}">Open</button></td>
      </tr>`).join('')}
    </tbody></table>`
    el.querySelectorAll('button[data-id]').forEach((b) => {
      b.onclick = async () => {
        const rep = await GetSavedReport(Number(b.dataset.id))
        const totals = parseSavedTotals(rep)
        document.getElementById('previewBox').innerHTML = `
          <div class="panel">
            <strong>${esc(rep.title)}</strong>
            <p class="muted">Saved ${esc(rep.generatedAt)} · snapshot (not live recompute)</p>
            <div class="stats">
              <div class="stat"><div class="label">Income</div><div class="value credit">${esc(rep.income)}</div></div>
              <div class="stat"><div class="label">Contributions</div><div class="value credit">${esc(totals.contributions || '$0.00')}</div></div>
              ${expenseRollupHTML(totals, 'Expenses')}
              <div class="stat"><div class="label">Balance${rep.balanceAsOf ? ` as of ${esc(rep.balanceAsOf)}` : ''}</div><div class="value">${esc(rep.balance)}</div></div>
            </div>
          </div>`
      }
    })
  }
  paintSaved()
  document.getElementById('preview').onclick = async () => {
    const t = await GetPeriodTotals(document.getElementById('from').value, document.getElementById('to').value)
    document.getElementById('previewBox').innerHTML = `
      <div class="panel">
        <div class="stats">
          <div class="stat"><div class="label">Income</div><div class="value credit">${esc(t.income)}</div></div>
          <div class="stat"><div class="label">Contributions</div><div class="value credit">${esc(t.contributions || '$0.00')}</div></div>
          ${expenseRollupHTML(t, 'Expenses')}
          <div class="stat"><div class="label">Balance</div><div class="value">${esc(t.balance)}</div></div>
        </div>
        <p class="muted">${esc(t.txnCount)} transactions in range</p>
      </div>`
  }
  document.getElementById('save').onclick = async () => {
    error = ''
    try {
      await SavePeriodReport(
        '',
        'custom',
        document.getElementById('from').value,
        document.getElementById('to').value,
      )
      saved = await ListSavedReports()
      await render()
    } catch (e) {
      error = e?.message || String(e)
      await render()
    }
  }
}

render()
