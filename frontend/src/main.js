import './style.css'
import {
  GetStatus,
  PickImportFile,
  PreviewImportPath,
  CommitImport,
  ListImports,
  GetPeriodTotals,
  SavePeriodReport,
  ListSavedReports,
  GetSavedReport,
  SetBalance,
  SetTrustName,
  UndoLastImport,
  ResetDatabase,
  ListCategories,
  CreateCategory,
  RenameCategory,
  DeleteCategory,
  UpdateTransaction,
  ListDebts,
  CreateDebt,
  UpdateDebt,
  MarkDebtPaidOff,
  DeleteDebt,
  ListExpenseRules,
  CountExpenseRuleMatches,
  CreateExpenseRule,
  DeleteExpenseRule,
  CountTransactionAsExpense,
  QueryTransactions,
  CountNeedsAttention,
  SetNotExpense,
  UncountedByAction,
  GetActivityHiddenBuckets,
  SetActivityHiddenBuckets,
  GetQuarterBounds,
  PrintReport,
} from '../wailsjs/go/main/App.js'

const appEl = document.getElementById('app')
let page = 'dashboard'
let importPreview = null
let importPath = ''
let error = ''
const activityFilters = {
  view: 'all',
  search: '',
  importBatchId: 0,
  datePreset: 'this-year',
  from: '',
  to: '',
  categoryId: 0,
  action: '',
  moreOpen: false,
}
let hiddenBuckets = []
let importNotice = null
let attentionCount = 0
let searchTimer = null
const TYPE_LABELS = {
  income: 'Income',
  inflow: 'Contributions',
  buy: 'Buys',
  transfer: 'Transfers',
  expense: 'Expenses',
  other: 'Other',
}
let manageCatsOpen = false
let countExpenseFor = null
let pendingConfirm = null
let editingDebtId = null
let debtEditError = null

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

async function resolveActivityDates() {
  if (activityFilters.view !== 'all') return { from: '', to: '' }
  const today = localISODate()
  const year = Number(today.slice(0, 4))
  const preset = activityFilters.datePreset
  if (preset === 'all') return { from: '', to: '' }
  if (preset === 'last-year') return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` }
  if (preset === 'custom') return { from: activityFilters.from || '', to: activityFilters.to || '' }
  if (preset === 'this-quarter' || preset === 'last-quarter') {
    const b = await GetQuarterBounds(preset === 'this-quarter' ? 'current' : 'previous', year, 1)
    return { from: b.from, to: b.to }
  }
  return { from: `${year}-01-01`, to: today }
}

function localISODate() {
  const d = new Date()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${m}-${day}`
}

function confirmHTML(message, yesLabel) {
  return `<span class="confirm-line"><span>${esc(message)}</span><button type="button" class="danger" data-confirm-yes>${esc(yesLabel)}</button><button type="button" class="secondary" data-confirm-no>Cancel</button></span>`
}

function bindConfirm(root, onYes) {
  const yes = root.querySelector('[data-confirm-yes]')
  const no = root.querySelector('[data-confirm-no]')
  if (!yes || !no) return
  no.onclick = () => {
    pendingConfirm = null
    render()
  }
  yes.onclick = async () => {
    const job = onYes
    pendingConfirm = null
    error = ''
    try {
      await job()
    } catch (e) {
      error = e?.message || String(e)
    }
    await render()
  }
}

function splitDebtError(msg) {
  const text = String(msg || '')
  const lower = text.toLowerCase()
  if (lower.startsWith('outstanding amount:')) {
    return { outstanding: text.slice(text.indexOf(':') + 1).trim(), asOf: '' }
  }
  if (lower.startsWith('as-of:')) {
    return { outstanding: '', asOf: text.slice(text.indexOf(':') + 1).trim() }
  }
  return null
}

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

function summaryStatsHTML(totals, balanceAmount, balanceAsOf) {
  const t = totals || {}
  const balLabel = balanceAsOf ? `Balance (as of ${esc(balanceAsOf)})` : 'Balance'
  const balValue = balanceAmount != null && balanceAmount !== '' ? balanceAmount : (t.balance || '—')
  const net = t.netAvailable || '—'
  const debts = t.debtOutstanding || '$0.00'
  return `
    <div class="stats">
      <div class="stat">
        <div class="label">Contributions</div>
        <div class="value credit">${esc(t.contributions || '$0.00')}</div>
      </div>
      <div class="stat">
        <div class="label">Income</div>
        <div class="value credit">${esc(t.income || '$0.00')}</div>
      </div>
      ${expenseRollupHTML(t, 'Expenses')}
      <div class="stat">
        <div class="label">${balLabel}</div>
        <div class="value">${esc(balValue)}</div>
      </div>
      <div class="stat">
        <div class="label">Outstanding debts</div>
        <div class="value debit">${esc(debts)}</div>
      </div>
      <div class="stat">
        <div class="label">Net available (balance − debts)</div>
        <div class="value ${moneyClass(net)}">${esc(net)}</div>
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

function categoryTableHTML(totals) {
  const rows = totals?.expenseByCategory || []
  if (!rows.length) {
    return `<div class="empty">No expenses in this period.</div>`
  }
  return `<table><thead><tr><th>Category</th><th class="num">Amount</th></tr></thead><tbody>
    ${rows.map((r) => `<tr>
      <td>${esc(r.name)}${r.uncategorized ? ' <span class="badge">Uncategorized</span>' : ''}</td>
      <td class="num debit">${esc(r.amount)}</td>
    </tr>`).join('')}
    <tr><th>Expenses total</th><th class="num debit">${esc(totals.expenses || '$0.00')}</th></tr>
  </tbody></table>`
}

function debtsTableHTML(totals) {
  const rows = totals?.debts || []
  if (!rows.length) {
    return `<div class="empty">No debts recorded as of this period end.</div>`
  }
  return `<table><thead><tr><th>Name</th><th class="num">Original</th><th class="num">Outstanding</th><th>As of</th><th>Due</th><th>Status</th></tr></thead><tbody>
    ${rows.map((r) => `<tr>
      <td>${esc(r.name)}</td>
      <td class="num">${esc(r.original)}</td>
      <td class="num debit">${esc(r.outstanding)}</td>
      <td>${esc(r.outstandingAsOf)}</td>
      <td>${esc(r.dueDate || '—')}</td>
      <td>${esc(r.status === 'paid_off' ? 'Paid off' : 'Active')}</td>
    </tr>`).join('')}
    <tr><th colspan="2">Outstanding total</th><th class="num debit">${esc(totals.debtOutstanding)}</th><th colspan="3"></th></tr>
  </tbody></table>`
}

function packetHTML(totals, title, muted) {
  const t = totals || {}
  return `
    <div class="panel packet">
      ${title ? `<strong>${esc(title)}</strong>` : ''}
      ${muted ? `<p class="muted">${esc(muted)}</p>` : ''}
      ${summaryStatsHTML(t, t.balance, t.balanceAsOf)}
      <h2>Expenses by category</h2>
      ${categoryTableHTML(t)}
      <h2>Debts as of period end</h2>
      ${debtsTableHTML(t)}
      <p class="muted no-print">${esc(t.txnCount || 0)} transactions in range · contributions are lifetime</p>
      <div class="row no-print">
        <button type="button" class="secondary" id="printPacket">Print / Save as PDF</button>
      </div>
    </div>`
}

async function render() {
  appEl.innerHTML = `
    <nav>
      <div class="brand">Trust Ledger</div>
      ${navBtn('dashboard', 'Dashboard')}
      ${navBtn('import', 'Import')}
      ${navBtn('activity', 'Activity')}
      ${navBtn('debts', 'Debts')}
      ${navBtn('reports', 'Reports')}
    </nav>
    <main id="main"></main>
  `
  appEl.querySelectorAll('nav button[data-page]').forEach((b) => {
    b.addEventListener('click', () => {
      page = b.dataset.page
      error = ''
      pendingConfirm = null
      importNotice = null
      countExpenseFor = null
      editingDebtId = null
      debtEditError = null
      render()
    })
  })
  const main = document.getElementById('main')
  try {
    if (page === 'dashboard') await renderDashboard(main)
    if (page === 'import') await renderImport(main)
    if (page === 'activity') await renderActivity(main)
    if (page === 'debts') await renderDebts(main)
    if (page === 'reports') await renderReports(main)
  } catch (e) {
    main.innerHTML = `<div class="error">${esc(e?.message || e)}</div>`
  }
}

function navBtn(id, label) {
  return `<button type="button" data-page="${id}" class="${page === id ? 'active' : ''}">${esc(label)}</button>`
}

async function renderDashboard(main) {
  const st = await GetStatus()
  const ytd = st.ytd || {}
  const bal = st.balance
  const outliers = Number(st.outlierCount || 0)
  main.innerHTML = `
    <h1>${esc(st.trustName || 'Living Trust')}</h1>
    <p class="muted">Local DB: ${esc(st.dbPath)} · ${esc(st.transactionCount)} transactions</p>
    ${error ? `<div class="error">${esc(error)}</div>` : ''}
    ${importNotice ? `<div class="alert" role="status">
      <span>Imported ${esc(importNotice.filename)}: ${esc(importNotice.inserted)} new transaction${Number(importNotice.inserted) === 1 ? '' : 's'}${Number(importNotice.needsAttention) ? `, ${esc(importNotice.needsAttention)} need attention` : '. Nothing needs attention'}.</span>
      ${Number(importNotice.needsAttention) ? '<button type="button" class="secondary" id="reviewImport">Review this import</button>' : ''}
    </div>` : (outliers > 0 ? `<div class="alert" role="status">
      <span>${esc(outliers)} transaction${outliers === 1 ? '' : 's'} need attention (outflows not yet counted or uncategorized expenses).</span>
      <button type="button" class="secondary" id="gotoOutliers">Review on Activity</button>
    </div>` : '')}
    ${summaryStatsHTML(
      { ...ytd, debtOutstanding: st.debtOutstanding, netAvailable: st.netAvailable },
      bal ? bal.amount : (ytd.balance || '—'),
      bal ? bal.asOf : ytd.balanceAsOf,
    )}
    ${ytd.expenseByCategory?.length ? `<h2>YTD expenses by category</h2>${categoryTableHTML(ytd)}` : ''}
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
    <p class="muted">Wipes transactions, imports, balances, debts, expense rules, categories (reseeded), and saved reports. Trust name resets to Living Trust.</p>
    <div class="row" id="resetRow">
      ${pendingConfirm?.kind === 'reset'
        ? confirmHTML('Reset ALL local data? This deletes transactions, import history, balances, debts, expense rules, and saved reports. This cannot be undone.', 'Reset all data')
        : '<button type="button" class="danger" id="resetDb">Reset all data…</button>'}
    </div>
    ${st.transactionCount === 0 ? `<div class="empty">No transactions yet. Go to <strong>Import</strong> and load <code>examples/sample-brokerage-transactions.json</code>.</div>` : ''}
  `
  const goOut = document.getElementById('gotoOutliers')
  if (goOut) {
    goOut.onclick = () => {
      page = 'activity'
      activityFilters.view = 'attention'
      activityFilters.importBatchId = 0
      activityFilters.action = ''
      activityFilters.search = ''
      importNotice = null
      error = ''
      render()
    }
  }
  const reviewImport = document.getElementById('reviewImport')
  if (reviewImport && importNotice) {
    const batchId = importNotice.batchId
    reviewImport.onclick = () => {
      page = 'activity'
      activityFilters.view = 'attention'
      activityFilters.importBatchId = Number(batchId) || 0
      activityFilters.action = ''
      activityFilters.search = ''
      importNotice = null
      error = ''
      render()
    }
  }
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
  const resetBtn = document.getElementById('resetDb')
  if (resetBtn) {
    resetBtn.onclick = () => {
      pendingConfirm = { kind: 'reset' }
      render()
    }
  }
  bindConfirm(document.getElementById('resetRow'), () => ResetDatabase())
}

async function renderImport(main) {
  const history = await ListImports()
  main.innerHTML = `
    <h1>Import</h1>
    <p class="muted">Choose a Schwab-style JSON export. Overlapping rows are skipped by fingerprint. Categorize and add notes later on Activity.</p>
    ${error ? `<div class="error">${esc(error)}</div>` : ''}
    <div class="row">
      <button type="button" class="primary" id="pick">Choose JSON file…</button>
      <span id="undoSlot">${pendingConfirm?.kind === 'undo'
        ? confirmHTML(pendingConfirm.message, 'Undo import')
        : `<button type="button" class="secondary" id="undoLast" ${history?.length ? '' : 'disabled'}>Undo last import</button>`}</span>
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
    undoBtn.onclick = () => {
      const latest = history[0]
      pendingConfirm = {
        kind: 'undo',
        message: `Undo last import? File: ${latest.filename}. Inserted: ${latest.inserted}. Balance snapshots are not removed.`,
      }
      render()
    }
  }
  bindConfirm(document.getElementById('undoSlot'), async () => {
    await UndoLastImport()
    importPreview = null
  })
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
      const batch = await CommitImport(
        importPath,
        document.getElementById('impBal').value,
        document.getElementById('impAsOf').value,
        document.getElementById('impNote').value,
      )
      importNotice = {
        filename: batch?.filename || '',
        inserted: batch?.inserted || 0,
        needsAttention: batch?.needsAttention || 0,
        batchId: batch?.id || 0,
      }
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

function categoryOptions(cats, selectedId, disabled) {
  if (disabled) return `<option value="0">—</option>`
  return (cats || []).map((c) =>
    `<option value="${esc(c.id)}" ${Number(c.id) === Number(selectedId) ? 'selected' : ''}>${esc(c.name)}</option>`,
  ).join('')
}

async function renderActivity(main) {
  const cats = await ListCategories()
  const imports = await ListImports()
  hiddenBuckets = await GetActivityHiddenBuckets()
  attentionCount = await CountNeedsAttention()
  const attention = activityFilters.view === 'attention'
  const moreCount = (hiddenBuckets.length ? 1 : 0) + (Number(activityFilters.categoryId) ? 1 : 0)
  const importOptions = [`<option value="0">All imports</option>`].concat((imports || []).map((b, i) =>
    `<option value="${esc(b.id)}">${i === 0 ? 'Latest · ' : ''}${esc(b.filename)}</option>`,
  ))
  main.innerHTML = `
    <div class="page-head">
      <h1>Activity</h1>
      <button type="button" class="secondary" id="toggleCats">Manage categories</button>
    </div>
    ${error ? `<div class="error">${esc(error)}</div>` : ''}
    <div class="tabs" role="tablist">
      <button type="button" role="tab" id="tabAttention" aria-selected="${attention ? 'true' : 'false'}">Needs attention <span id="attnCount">${esc(attentionCount)}</span></button>
      <button type="button" role="tab" id="tabAll" aria-selected="${attention ? 'false' : 'true'}">All transactions</button>
    </div>
    <div class="row">
      <label>Search<input id="actSearch" value="${esc(activityFilters.search)}" placeholder="description or action" /></label>
      <label>Import<select id="actImport">${importOptions.join('')}</select></label>
      ${attention ? '' : `<label>Dates<select id="actDates">
        <option value="this-year">This year</option>
        <option value="last-year">Last year</option>
        <option value="this-quarter">This quarter</option>
        <option value="last-quarter">Last quarter</option>
        <option value="all">All dates</option>
        <option value="custom">Custom range</option>
      </select></label>
      ${activityFilters.datePreset === 'custom' ? `<label>From<input id="actFrom" type="date" value="${esc(activityFilters.from)}" /></label><label>To<input id="actTo" type="date" value="${esc(activityFilters.to)}" /></label>` : ''}
      <button type="button" class="secondary" id="moreFilters">More filters${moreCount ? ` · ${moreCount}` : ''}</button>`}
    </div>
    <div id="morePanel" class="panel" ${activityFilters.moreOpen && !attention ? '' : 'hidden'}></div>
    <div id="chips"></div>
    <div id="uncounted"></div>
    <div id="catPanel" class="panel" hidden></div>
    <div id="tbl"></div>
  `
  document.getElementById('actImport').value = String(activityFilters.importBatchId || 0)
  if (!attention) {
    const dates = document.getElementById('actDates')
    if (dates) dates.value = activityFilters.datePreset
  }
  document.getElementById('tabAttention').onclick = () => {
    activityFilters.view = 'attention'
    render()
  }
  document.getElementById('tabAll').onclick = () => {
    activityFilters.view = 'all'
    render()
  }
  const search = document.getElementById('actSearch')
  search.oninput = () => {
    clearTimeout(searchTimer)
    searchTimer = setTimeout(() => {
      activityFilters.search = search.value
      load().catch((e) => { error = e.message; render() })
    }, 250)
  }
  search.onkeydown = (ev) => {
    if (ev.key === 'Escape') {
      activityFilters.search = ''
      search.value = ''
      load().catch((e) => { error = e.message; render() })
    }
  }
  document.getElementById('actImport').onchange = () => {
    activityFilters.importBatchId = Number(document.getElementById('actImport').value) || 0
    if (!attention && activityFilters.importBatchId) activityFilters.datePreset = 'all'
    if (!attention && activityFilters.importBatchId) render()
    else load().catch((e) => { error = e.message; render() })
  }
  const datesEl = document.getElementById('actDates')
  if (datesEl) {
    datesEl.onchange = () => {
      activityFilters.datePreset = datesEl.value
      if (datesEl.value === 'custom') render()
      else load().catch((e) => { error = e.message; render() })
    }
  }
  const fromEl = document.getElementById('actFrom')
  const toEl = document.getElementById('actTo')
  if (fromEl) fromEl.onchange = () => { activityFilters.from = fromEl.value; load().catch((e) => { error = e.message; render() }) }
  if (toEl) toEl.onchange = () => { activityFilters.to = toEl.value; load().catch((e) => { error = e.message; render() }) }
  const moreBtn = document.getElementById('moreFilters')
  if (moreBtn) {
    moreBtn.onclick = () => {
      activityFilters.moreOpen = !activityFilters.moreOpen
      render()
    }
  }
  const paintCats = async (list) => {
    const rules = await ListExpenseRules()
    const el = document.getElementById('catPanel')
    if (!el) return
    const userRules = (rules || []).filter((r) => !r.builtIn)
    const builtIns = (rules || []).filter((r) => r.builtIn)
    const confirmingCat = pendingConfirm?.kind === 'category' ? Number(pendingConfirm.id) : 0
    const confirmingRule = pendingConfirm?.kind === 'rule' ? Number(pendingConfirm.id) : 0
    el.innerHTML = `
      <strong>Expense categories</strong>
      <p class="muted">Budget labels only — they do not change income vs expense. Uncategorized is the default and cannot be deleted.</p>
      <table><thead><tr><th>Name</th><th></th></tr></thead><tbody>
        ${(list || []).map((c) => `<tr>
          <td><input data-rename-id="${c.id}" value="${esc(c.name)}" ${c.uncategorized ? 'aria-label="Uncategorized"' : ''} /></td>
          <td>
            ${Number(c.id) === confirmingCat
              ? confirmHTML('Delete this category? Rows using it will move to Uncategorized.', 'Delete')
              : `<button type="button" class="secondary" data-save-cat="${c.id}">Rename</button>
                 ${c.uncategorized ? '' : `<button type="button" class="danger" data-del-cat="${c.id}">Delete</button>`}`}
          </td>
        </tr>`).join('')}
      </tbody></table>
      <div class="row tight">
        <label>New category<input id="newCat" placeholder="e.g. Medical" /></label>
        <button type="button" class="primary" id="addCat">Add category</button>
      </div>
      <h2>Counted as expenses</h2>
      ${userRules.length ? '' : '<p class="muted">No trustee rules yet.</p>'}
      <table><thead><tr><th>Type</th><th></th></tr></thead><tbody>
        ${builtIns.map((r) => `<tr><td>${esc(r.label)}</td><td class="muted">built-in</td></tr>`).join('')}
        ${userRules.map((r) => `<tr>
          <td>${esc(r.label)}</td>
          <td>${Number(r.id) === confirmingRule
            ? confirmHTML('Remove this rule? Rows already counted stay expenses.', 'Remove')
            : `<button type="button" class="danger" data-del-rule="${r.id}">Remove</button>`}
          </td>
        </tr>`).join('')}
      </tbody></table>
    `
    el.querySelectorAll('[data-save-cat]').forEach((b) => {
      b.onclick = async () => {
        const id = Number(b.dataset.saveCat)
        const input = el.querySelector(`[data-rename-id="${id}"]`)
        error = ''
        try {
          await RenameCategory(id, input.value)
          manageCatsOpen = true
          await render()
        } catch (e) {
          error = e?.message || String(e)
          await render()
        }
      }
    })
    el.querySelectorAll('[data-del-cat]').forEach((b) => {
      b.onclick = () => {
        pendingConfirm = { kind: 'category', id: Number(b.dataset.delCat) }
        manageCatsOpen = true
        paintCats(list)
      }
    })
    el.querySelectorAll('[data-del-rule]').forEach((b) => {
      b.onclick = () => {
        pendingConfirm = { kind: 'rule', id: Number(b.dataset.delRule) }
        manageCatsOpen = true
        paintCats(list)
      }
    })
    document.getElementById('addCat').onclick = async () => {
      error = ''
      try {
        await CreateCategory(document.getElementById('newCat').value)
        manageCatsOpen = true
        await render()
      } catch (e) {
        error = e?.message || String(e)
        await render()
      }
    }
    bindConfirm(el, async () => {
      if (confirmingCat) await DeleteCategory(confirmingCat)
      if (confirmingRule) await DeleteExpenseRule(confirmingRule)
      manageCatsOpen = true
    })
  }
  document.getElementById('toggleCats').onclick = () => {
    const el = document.getElementById('catPanel')
    el.hidden = !el.hidden
    manageCatsOpen = !el.hidden
    if (manageCatsOpen) paintCats(cats)
  }
  if (manageCatsOpen) {
    document.getElementById('catPanel').hidden = false
    paintCats(cats)
  }
  const paintMore = () => {
    const panel = document.getElementById('morePanel')
    if (!panel || panel.hidden) return
    const checked = (key) => !hiddenBuckets.includes(key)
    panel.innerHTML = `
      <div class="row tight">
        <span class="muted">Show types</span>
        ${Object.entries(TYPE_LABELS).map(([key, label]) =>
          `<label class="choice"><input type="checkbox" data-type="${key}" ${checked(key) ? 'checked' : ''} /> ${esc(label)}</label>`,
        ).join('')}
      </div>
      <div class="row tight">
        <label>Category<select id="actCat">
          <option value="0">Any category</option>
          ${(cats || []).map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
        </select></label>
        <button type="button" class="secondary" id="moreDone">Done</button>
      </div>
    `
    const catSel = document.getElementById('actCat')
    catSel.value = String(activityFilters.categoryId || 0)
    catSel.onchange = () => {
      activityFilters.categoryId = Number(catSel.value) || 0
      load().catch((e) => { error = e.message; render() })
    }
    panel.querySelectorAll('[data-type]').forEach((box) => {
      box.onchange = async () => {
        const key = box.dataset.type
        const next = new Set(hiddenBuckets)
        if (box.checked) next.delete(key)
        else next.add(key)
        if (next.size >= Object.keys(TYPE_LABELS).length) {
          box.checked = true
          return
        }
        hiddenBuckets = [...next]
        error = ''
        try {
          await SetActivityHiddenBuckets(hiddenBuckets)
          await load()
        } catch (e) {
          error = e?.message || String(e)
          await render()
        }
      }
    })
    document.getElementById('moreDone').onclick = () => {
      activityFilters.moreOpen = false
      render()
    }
  }
  const paintChips = () => {
    const el = document.getElementById('chips')
    if (!el) return
    const chips = []
    if (hiddenBuckets.length) {
      const names = hiddenBuckets.map((k) => TYPE_LABELS[k] || k).join(', ')
      chips.push(`<span class="chip">Hidden: ${esc(names)} <button type="button" data-chip="hidden" aria-label="Remove filter: hidden types">×</button></span>`)
    }
    if (Number(activityFilters.categoryId)) {
      const cat = (cats || []).find((c) => Number(c.id) === Number(activityFilters.categoryId))
      chips.push(`<span class="chip">Category: ${esc(cat?.name || 'Category')} <button type="button" data-chip="category" aria-label="Remove filter: Category ${esc(cat?.name || '')}">×</button></span>`)
    }
    if (activityFilters.action) {
      chips.push(`<span class="chip">Type: ${esc(activityFilters.action)} <button type="button" data-chip="action" aria-label="Remove filter: type ${esc(activityFilters.action)}">×</button></span>`)
    }
    if (!chips.length) {
      el.innerHTML = ''
      return
    }
    el.className = 'chips'
    el.innerHTML = `${chips.join('')} <button type="button" class="secondary" id="clearFilters">Clear filters</button>`
    el.querySelector('[data-chip="hidden"]')?.addEventListener('click', async () => {
      hiddenBuckets = []
      await SetActivityHiddenBuckets([])
      render()
    })
    el.querySelector('[data-chip="category"]')?.addEventListener('click', () => {
      activityFilters.categoryId = 0
      render()
    })
    el.querySelector('[data-chip="action"]')?.addEventListener('click', () => {
      activityFilters.action = ''
      render()
    })
    document.getElementById('clearFilters').onclick = () => {
      activityFilters.search = ''
      activityFilters.importBatchId = 0
      activityFilters.datePreset = 'this-year'
      activityFilters.categoryId = 0
      activityFilters.action = ''
      render()
    }
  }
  paintMore()
  const load = async () => {
    const dates = await resolveActivityDates()
    const pageResult = await QueryTransactions({
      view: activityFilters.view,
      search: activityFilters.search,
      importBatchId: Number(activityFilters.importBatchId) || 0,
      from: dates.from,
      to: dates.to,
      hiddenBuckets: activityFilters.view === 'all' ? hiddenBuckets : [],
      categoryId: activityFilters.view === 'all' ? Number(activityFilters.categoryId) || 0 : 0,
      action: activityFilters.action || '',
    })
    const rows = pageResult?.rows || []
    attentionCount = await CountNeedsAttention()
    const countEl = document.getElementById('attnCount')
    if (countEl) countEl.textContent = String(attentionCount)
    const uncountedEl = document.getElementById('uncounted')
    if (uncountedEl) {
      if (activityFilters.view !== 'attention') {
        uncountedEl.innerHTML = ''
      } else {
        const groups = await UncountedByAction(Number(activityFilters.importBatchId) || 0)
        uncountedEl.innerHTML = groups?.length ? `<div class="panel"><strong>Not yet counted</strong>
          ${groups.map((g) => `<div class="row tight">
            <button type="button" class="secondary" data-type-filter="${esc(g.action)}">${esc(g.action)}</button>
            <span>${esc(g.count)}</span>
            ${g.descriptionSensitive
              ? `<button type="button" class="secondary" data-review-type="${esc(g.action)}">Review rows</button>`
              : (pendingConfirm?.kind === 'count-all' && pendingConfirm.action === g.action
                ? confirmHTML(`Count all ${g.count} ${g.action} rows and future imports as expenses?`, 'Count all as expenses')
                : `<button type="button" class="secondary" data-count-all="${esc(g.action)}" data-count-n="${esc(g.count)}">Count all as expenses</button>`)}
          </div>`).join('')}
        </div>` : ''
        uncountedEl.querySelectorAll('[data-type-filter],[data-review-type]').forEach((b) => {
          b.onclick = () => {
            activityFilters.action = b.dataset.typeFilter || b.dataset.reviewType
            load().catch((e) => { error = e.message; render() })
          }
        })
        uncountedEl.querySelectorAll('[data-count-all]').forEach((b) => {
          b.onclick = () => {
            pendingConfirm = { kind: 'count-all', action: b.dataset.countAll, count: Number(b.dataset.countN) }
            load().catch((e) => { error = e.message; render() })
          }
        })
        const countAction = pendingConfirm?.kind === 'count-all' ? pendingConfirm.action : ''
        bindConfirm(uncountedEl, () => CreateExpenseRule(countAction, ''))
      }
    }
    paintChips()
    const el = document.getElementById('tbl')
    const filtered = !!(activityFilters.search || activityFilters.importBatchId || activityFilters.action || activityFilters.categoryId || hiddenBuckets.length || activityFilters.datePreset !== 'this-year')
    if (!rows?.length) {
      let emptyOut = 'No transactions match these filters.'
      if (activityFilters.view === 'attention' && activityFilters.search) emptyOut = `No matches for “${activityFilters.search}”.`
      else if (activityFilters.view === 'attention' && activityFilters.importBatchId) emptyOut = 'Nothing in this import needs attention.'
      else if (activityFilters.view === 'attention') emptyOut = 'Nothing needs attention. After an import, outflows not yet counted and uncategorized expenses show up here.'
      else if (!imports?.length && !filtered) emptyOut = 'No transactions yet. Import a file on the Import page.'
      el.innerHTML = `<div class="empty">${esc(emptyOut)}${filtered ? ' <button type="button" class="secondary" id="clearEmpty">Clear filters</button>' : ''}</div>`
      const clearEmpty = document.getElementById('clearEmpty')
      if (clearEmpty) {
        clearEmpty.onclick = () => {
          activityFilters.search = ''
          activityFilters.importBatchId = 0
          activityFilters.action = ''
          activityFilters.categoryId = 0
          activityFilters.datePreset = 'this-year'
          render()
        }
      }
      return
    }
    const openRow = rows.find((r) => Number(r.id) === Number(countExpenseFor))
    if (countExpenseFor && !openRow) countExpenseFor = null
    let openMatch = 0
    if (openRow && !openRow.descriptionSensitive) {
      openMatch = await CountExpenseRuleMatches(openRow.action, '')
    }
    const categoryCell = (r) => {
      if (r.canCountAsExpense && Number(countExpenseFor) === Number(r.id)) {
        const second = r.descriptionSensitive
          ? `<label class="choice"><input type="radio" name="countMode" value="snippet" /> Description contains <input data-snippet type="text" placeholder="at least 3 characters" /></label><span class="muted" data-match></span><div class="field-error" data-snippet-err hidden></div>`
          : `<label class="choice"><input type="radio" name="countMode" value="all" /> All “${esc(r.action)}” (${esc(openMatch)})</label>`
        return `<div class="count-expense" data-count-panel="${r.id}">
          <div class="muted">Count as expense</div>
          <label class="choice"><input type="radio" name="countMode" value="one" checked /> Only this transaction</label>
          ${second}
          <div class="row tight">
            <button type="button" class="primary" data-count-save>Save</button>
            <button type="button" class="secondary" data-count-cancel>Cancel</button>
          </div>
        </div>`
      }
      if (r.notExpense) {
        return `<span>Not an expense</span> <button type="button" class="secondary" data-undo-dismiss="${r.id}">Undo</button>`
      }
      if (r.canCountAsExpense) {
        return `<button type="button" class="secondary" data-open-count="${r.id}">Count as expense</button> <button type="button" class="secondary" data-dismiss="${r.id}">Not an expense</button>`
      }
      const isExp = r.bucket === 'expense'
      return `<select data-cat="${r.id}" ${isExp ? '' : 'disabled'}>${categoryOptions(cats, r.categoryId, !isExp)}</select>`
    }
    el.innerHTML = `<table><thead><tr><th>Date</th><th>Action</th><th>Description</th><th>Bucket</th><th>Category</th><th>Note</th><th class="num">Amount</th></tr></thead><tbody>
      ${rows.map((r) => {
        const badge = r.outlierKind === 'not_counted'
          ? '<span class="badge">Not counted</span>'
          : (r.outlierKind === 'uncategorized' ? '<span class="badge">Uncategorized</span>' : '')
        return `<tr class="${r.outlierKind ? 'outlier' : ''}">
        <td>${esc(r.tradeDate)}</td>
        <td>${esc(r.action)} ${badge}</td>
        <td>${esc(r.description)}</td>
        <td>${esc(r.bucket)}</td>
        <td>${categoryCell(r)}</td>
        <td><input data-note="${r.id}" value="${esc(r.note)}" /></td>
        <td class="num ${moneyClass(r.amount)}">${esc(r.amount)}</td>
      </tr>`
      }).join('')}
    </tbody></table>`
    el.querySelectorAll('[data-dismiss]').forEach((b) => {
      b.onclick = async () => {
        error = ''
        try {
          await SetNotExpense(Number(b.dataset.dismiss), true)
          await load()
        } catch (e) {
          error = e?.message || String(e)
          await render()
        }
      }
    })
    el.querySelectorAll('[data-undo-dismiss]').forEach((b) => {
      b.onclick = async () => {
        error = ''
        try {
          await SetNotExpense(Number(b.dataset.undoDismiss), false)
          await load()
        } catch (e) {
          error = e?.message || String(e)
          await render()
        }
      }
    })
    el.querySelectorAll('[data-open-count]').forEach((b) => {
      b.onclick = () => {
        countExpenseFor = Number(b.dataset.openCount)
        load().catch((e) => { error = e.message; render() })
      }
    })
    const panel = el.querySelector('[data-count-panel]')
    if (panel && openRow) {
      const snippet = panel.querySelector('[data-snippet]')
      if (snippet) {
        snippet.oninput = async () => {
          const radio = panel.querySelector('input[value="snippet"]')
          if (radio) radio.checked = true
          const match = panel.querySelector('[data-match]')
          const value = snippet.value.trim()
          if ([...value].length < 3) {
            match.textContent = ''
            return
          }
          try {
            const n = await CountExpenseRuleMatches(openRow.action, value)
            match.textContent = `${n} match${n === 1 ? '' : 'es'}`
          } catch {
            match.textContent = ''
          }
        }
      }
      panel.querySelector('[data-count-cancel]').onclick = () => {
        countExpenseFor = null
        load().catch((e) => { error = e.message; render() })
      }
      panel.querySelector('[data-count-save]').onclick = async () => {
        const mode = panel.querySelector('input[name="countMode"]:checked')?.value || 'one'
        const errEl = panel.querySelector('[data-snippet-err]')
        error = ''
        try {
          if (mode === 'one') {
            await CountTransactionAsExpense(openRow.id)
          } else if (mode === 'all') {
            await CreateExpenseRule(openRow.action, '')
          } else {
            const value = snippet?.value.trim() || ''
            if ([...value].length < 3) {
              if (errEl) {
                errEl.hidden = false
                errEl.textContent = 'Description snippet must be at least 3 characters.'
              }
              return
            }
            await CreateExpenseRule(openRow.action, value)
          }
          countExpenseFor = null
          await load()
          if (manageCatsOpen) paintCats(cats)
        } catch (e) {
          const msg = e?.message || String(e)
          if (errEl && mode === 'snippet') {
            errEl.hidden = false
            errEl.textContent = msg
            return
          }
          error = msg
          await render()
        }
      }
    }
    el.querySelectorAll('select[data-cat]').forEach((sel) => {
      sel.onchange = async () => {
        const id = Number(sel.dataset.cat)
        const note = el.querySelector(`input[data-note="${id}"]`)?.value || ''
        error = ''
        try {
          await UpdateTransaction(id, Number(sel.value), note)
        } catch (e) {
          error = e?.message || String(e)
          await render()
        }
      }
    })
    el.querySelectorAll('input[data-note]').forEach((inp) => {
      inp.onblur = async () => {
        const id = Number(inp.dataset.note)
        const sel = el.querySelector(`select[data-cat="${id}"]`)
        error = ''
        try {
          await UpdateTransaction(id, Number(sel?.value || 0), inp.value)
        } catch (e) {
          error = e?.message || String(e)
          await render()
        }
      }
    })
  }
  await load()
}

async function renderDebts(main) {
  const rows = await ListDebts()
  const today = localISODate()
  const debtActions = (r) => {
    if (pendingConfirm?.kind === 'debt-paid' && Number(pendingConfirm.id) === Number(r.id)) {
      return confirmHTML('Mark this debt paid off? Outstanding will be set to $0.00 as of today.', 'Mark paid off')
    }
    if (pendingConfirm?.kind === 'debt-delete' && Number(pendingConfirm.id) === Number(r.id)) {
      return confirmHTML('Delete this debt and its balance history? This cannot be undone.', 'Delete')
    }
    return `<button type="button" class="secondary" data-edit="${r.id}">Edit</button>
      ${r.status === 'paid_off' ? '' : `<button type="button" class="secondary" data-paid="${r.id}">Mark paid off</button>`}
      <button type="button" class="danger" data-del="${r.id}">Delete</button>`
  }
  const editRow = (r) => {
    if (Number(editingDebtId) !== Number(r.id)) return ''
    const paid = r.status === 'paid_off'
    const fe = debtEditError && Number(debtEditError.id) === Number(r.id) ? debtEditError : null
    const outstanding = r.outstanding && r.outstanding !== '—' ? r.outstanding : ''
    return `<tr><td colspan="8">
      <form class="inline-edit" data-debt-form="${r.id}">
        <label>Notes<input name="notes" value="${esc(r.notes)}" /></label>
        ${paid ? '' : `<label>Outstanding<input name="outstanding" value="${esc(outstanding)}" />
          ${fe?.outstanding ? `<span class="field-error">${esc(fe.outstanding)}</span>` : ''}</label>
        <label>As of<input name="asof" type="date" value="${today}" />
          ${fe?.asOf ? `<span class="field-error">${esc(fe.asOf)}</span>` : ''}</label>
        <p class="muted" data-hint hidden></p>`}
        <div class="row tight">
          <button type="submit" class="primary">Save</button>
          <button type="button" class="secondary" data-cancel-edit>Cancel</button>
        </div>
      </form>
    </td></tr>`
  }
  main.innerHTML = `
    <h1>Debts</h1>
    <p class="muted">Outstanding amounts the beneficiary should see alongside trust value. Updates are dated so quarterly reports use the balance on or before quarter end.</p>
    ${error ? `<div class="error">${esc(error)}</div>` : ''}
    <div class="panel">
      <strong>Add debt</strong>
      <div class="row tight">
        <label>Name<input id="dName" /></label>
        <label>Original amount<input id="dOrig" placeholder="$60,000.00" /></label>
        <label>Outstanding<input id="dOut" placeholder="$60,000.00" /></label>
        <label>As of<input id="dAsOf" value="${today}" /></label>
        <label>Due date (optional)<input id="dDue" placeholder="YYYY-MM-DD" /></label>
        <label>Notes<input id="dNotes" /></label>
        <button type="button" class="primary" id="addDebt">Add debt</button>
      </div>
    </div>
    <div id="debtTbl"></div>
  `
  const tbl = document.getElementById('debtTbl')
  if (!rows?.length) {
    tbl.innerHTML = `<div class="empty">No debts yet. Add any incurred amounts so a quarterly report does not show trust value without what is already spoken for.</div>`
  } else {
    tbl.innerHTML = `<table><thead><tr><th>Name</th><th class="num">Original</th><th class="num">Outstanding</th><th>As of</th><th>Due</th><th>Status</th><th>Notes</th><th></th></tr></thead><tbody>
      ${rows.map((r) => `<tr>
        <td>${esc(r.name)}</td>
        <td class="num">${esc(r.original)}</td>
        <td class="num debit">${esc(r.outstanding)}</td>
        <td>${esc(r.outstandingAsOf || '—')}</td>
        <td>${esc(r.dueDate || '—')}</td>
        <td>${esc(r.status === 'paid_off' ? 'Paid off' : 'Active')}</td>
        <td>${esc(r.notes)}</td>
        <td>${debtActions(r)}</td>
      </tr>${editRow(r)}`).join('')}
    </tbody></table>`
    tbl.querySelectorAll('[data-edit]').forEach((b) => {
      b.onclick = () => {
        editingDebtId = Number(b.dataset.edit)
        debtEditError = null
        pendingConfirm = null
        render()
      }
    })
    tbl.querySelectorAll('[data-paid]').forEach((b) => {
      b.onclick = () => {
        pendingConfirm = { kind: 'debt-paid', id: Number(b.dataset.paid) }
        render()
      }
    })
    tbl.querySelectorAll('[data-del]').forEach((b) => {
      b.onclick = () => {
        pendingConfirm = { kind: 'debt-delete', id: Number(b.dataset.del) }
        render()
      }
    })
    const confirmKind = pendingConfirm?.kind
    const confirmId = Number(pendingConfirm?.id)
    bindConfirm(tbl, async () => {
      if (confirmKind === 'debt-paid') await MarkDebtPaidOff(confirmId, localISODate())
      if (confirmKind === 'debt-delete') await DeleteDebt(confirmId)
    })
    const form = tbl.querySelector('[data-debt-form]')
    if (form) {
      const row = rows.find((r) => Number(r.id) === Number(form.dataset.debtForm))
      const paid = row?.status === 'paid_off'
      const hint = form.querySelector('[data-hint]')
      const asof = form.querySelector('[name="asof"]')
      const showHint = () => {
        if (!hint || !asof || !row?.outstandingAsOf) return
        const earlier = asof.value && asof.value < row.outstandingAsOf
        hint.hidden = !earlier
        hint.textContent = earlier
          ? 'This date is earlier than the current balance, so it will not change the outstanding amount.'
          : ''
      }
      if (asof) asof.oninput = showHint
      showHint()
      form.onsubmit = async (ev) => {
        ev.preventDefault()
        const id = Number(form.dataset.debtForm)
        error = ''
        debtEditError = null
        try {
          await UpdateDebt(
            id,
            form.querySelector('[name="notes"]').value,
            paid ? '' : form.querySelector('[name="outstanding"]').value,
            paid ? '' : form.querySelector('[name="asof"]').value,
          )
          editingDebtId = null
          await render()
        } catch (e) {
          const parsed = splitDebtError(e?.message || String(e))
          if (parsed) debtEditError = { id, ...parsed }
          else error = e?.message || String(e)
          await render()
        }
      }
      form.onkeydown = (ev) => {
        if (ev.key === 'Escape') {
          editingDebtId = null
          debtEditError = null
          render()
        }
      }
      form.querySelector('[data-cancel-edit]').onclick = () => {
        editingDebtId = null
        debtEditError = null
        render()
      }
    }
  }
  document.getElementById('addDebt').onclick = async () => {
    error = ''
    try {
      await CreateDebt(
        document.getElementById('dName').value,
        document.getElementById('dOrig').value,
        document.getElementById('dOut').value,
        document.getElementById('dAsOf').value,
        document.getElementById('dDue').value,
        document.getElementById('dNotes').value,
      )
      await render()
    } catch (e) {
      error = e?.message || String(e)
      await render()
    }
  }
}

async function renderReports(main) {
  const year = new Date().getFullYear()
  let saved = await ListSavedReports()
  let periodKind = 'quarter'
  const qYears = []
  for (let y = year - 4; y <= year + 1; y++) qYears.push(y)
  main.innerHTML = `
    <h1 class="no-print">Reports</h1>
    <p class="muted no-print">Generate a calendar-quarter packet, save a snapshot, then Print → Save as PDF from the system dialog.</p>
    ${error ? `<div class="error no-print">${esc(error)}</div>` : ''}
    <div class="row no-print">
      <label>Quarter
        <select id="qKind">
          <option value="current">Current quarter</option>
          <option value="previous">Previous quarter</option>
          <option value="pick">Pick year and quarter</option>
        </select>
      </label>
      <label>Year
        <select id="qYear">${qYears.map((y) => `<option value="${y}" ${y === year ? 'selected' : ''}>${y}</option>`).join('')}</select>
      </label>
      <label>Q
        <select id="qNum">
          <option value="1">Q1</option>
          <option value="2">Q2</option>
          <option value="3">Q3</option>
          <option value="4">Q4</option>
        </select>
      </label>
      <label>From<input id="from" /></label>
      <label>To<input id="to" /></label>
      <button type="button" class="secondary" id="preview">Preview</button>
      <button type="button" class="primary" id="save">Save report</button>
    </div>
    <div id="previewBox"></div>
    <h2 class="no-print">Saved reports</h2>
    <div id="saved" class="no-print"></div>
  `
  const applyQuarter = async () => {
    const kind = document.getElementById('qKind').value
    periodKind = kind === 'pick' || kind === 'current' || kind === 'previous' ? 'quarter' : 'custom'
    const y = Number(document.getElementById('qYear').value)
    const q = Number(document.getElementById('qNum').value)
    const b = await GetQuarterBounds(kind === 'pick' ? 'pick' : kind, y, q)
    document.getElementById('from').value = b.from
    document.getElementById('to').value = b.to
    document.getElementById('qYear').value = String(b.year)
    document.getElementById('qNum').value = String(b.quarter)
  }
  await applyQuarter()
  document.getElementById('qKind').onchange = () => applyQuarter().catch((e) => { error = e.message; render() })
  document.getElementById('qYear').onchange = () => {
    document.getElementById('qKind').value = 'pick'
    applyQuarter().catch((e) => { error = e.message; render() })
  }
  document.getElementById('qNum').onchange = () => {
    document.getElementById('qKind').value = 'pick'
    applyQuarter().catch((e) => { error = e.message; render() })
  }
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
        document.getElementById('previewBox').innerHTML = packetHTML(
          totals,
          rep.title,
          `Saved ${rep.generatedAt} · snapshot (not live recompute)`,
        )
        wirePrint()
      }
    })
  }
  paintSaved()
  const wirePrint = () => {
    const btn = document.getElementById('printPacket')
    if (btn) {
      btn.onclick = async () => {
        try {
          await PrintReport()
        } catch (e) {
          error = e?.message || String(e)
          await render()
        }
      }
    }
  }
  document.getElementById('preview').onclick = async () => {
    const from = document.getElementById('from').value
    const to = document.getElementById('to').value
    const t = await GetPeriodTotals(from, to)
    document.getElementById('previewBox').innerHTML = packetHTML(t, `Preview ${from} → ${to}`, '')
    wirePrint()
  }
  document.getElementById('save').onclick = async () => {
    error = ''
    try {
      const from = document.getElementById('from').value
      const to = document.getElementById('to').value
      await SavePeriodReport('', periodKind, from, to)
      saved = await ListSavedReports()
      await render()
    } catch (e) {
      error = e?.message || String(e)
      await render()
    }
  }
}

render()
