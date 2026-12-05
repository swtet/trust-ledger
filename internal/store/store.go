package store

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"trustledger/internal/classify"
	"trustledger/internal/importdata"
	"trustledger/internal/money"

	_ "modernc.org/sqlite"
)

// Store is the SQLite-backed ledger.
type Store struct {
	db *sql.DB
}

type ImportBatch struct {
	ID         int64  `json:"id"`
	Filename   string `json:"filename"`
	FromDate   string `json:"fromDate"`
	ToDate     string `json:"toDate"`
	Inserted   int    `json:"inserted"`
	Skipped    int    `json:"skipped"`
	ImportedAt string `json:"importedAt"`
}

type BalanceSnapshot struct {
	ID          int64  `json:"id"`
	AsOf        string `json:"asOf"`
	AmountCents int64  `json:"amountCents"`
	Amount      string `json:"amount"`
	Note        string `json:"note"`
	CreatedAt   string `json:"createdAt"`
}

type Transaction struct {
	ID                   int64  `json:"id"`
	TradeDate            string `json:"tradeDate"`
	Action               string `json:"action"`
	Symbol               string `json:"symbol"`
	Description          string `json:"description"`
	AmountCents          int64  `json:"amountCents"`
	Amount               string `json:"amount"`
	Bucket               string `json:"bucket"`
	CategoryID           int64  `json:"categoryId"`
	CategoryName         string `json:"categoryName"`
	Note                 string `json:"note"`
	OutlierKind          string `json:"outlierKind"`
	Uncategorized        bool   `json:"uncategorized"`
	CanCountAsExpense    bool   `json:"canCountAsExpense"`
	DescriptionSensitive bool   `json:"descriptionSensitive"`
}

type CategoryTotal struct {
	ID            int64  `json:"id"`
	Name          string `json:"name"`
	Cents         int64  `json:"cents"`
	Amount        string `json:"amount"`
	Uncategorized bool   `json:"uncategorized"`
}

type PeriodTotals struct {
	FromDate             string          `json:"fromDate"`
	ToDate               string          `json:"toDate"`
	IncomeCents          int64           `json:"incomeCents"`
	ContributionCents    int64           `json:"contributionCents"`
	ExpenseCents         int64           `json:"expenseCents"`
	TransferCents        int64           `json:"transferCents"`
	TotalExpenseCents    int64           `json:"totalExpenseCents"`
	Income               string          `json:"income"`
	Contributions        string          `json:"contributions"`
	Expenses             string          `json:"expenses"`
	Transfers            string          `json:"transfers"`
	TotalExpenses        string          `json:"totalExpenses"`
	ExpenseByCategory    []CategoryTotal `json:"expenseByCategory"`
	DebtOutstandingCents int64           `json:"debtOutstandingCents"`
	DebtOutstanding      string          `json:"debtOutstanding"`
	Debts                []DebtSnapshot  `json:"debts"`
	NetAvailableCents    int64           `json:"netAvailableCents"`
	NetAvailable         string          `json:"netAvailable"`
	HasBalance           bool            `json:"hasBalance"`
	BalanceCents         int64           `json:"balanceCents"`
	Balance              string          `json:"balance"`
	BalanceAsOf          string          `json:"balanceAsOf"`
	TxnCount             int             `json:"txnCount"`
	OutlierCount         int             `json:"outlierCount,omitempty"`
}

type SavedReport struct {
	ID          int64  `json:"id"`
	Title       string `json:"title"`
	PeriodKind  string `json:"periodKind"`
	FromDate    string `json:"fromDate"`
	ToDate      string `json:"toDate"`
	GeneratedAt string `json:"generatedAt"`
	Income      string `json:"income"`
	Expenses    string `json:"expenses"`
	Balance     string `json:"balance"`
	BalanceAsOf string `json:"balanceAsOf"`
	PayloadJSON string `json:"payloadJson,omitempty"`
}

// Open opens (or creates) the DB at path and migrates.
func Open(path string) (*Store, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, err
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	s := &Store{db: db}
	if err := s.migrate(); err != nil {
		_ = db.Close()
		return nil, err
	}
	return s, nil
}

func (s *Store) Close() error { return s.db.Close() }

func (s *Store) migrate() error {
	_, err := s.db.Exec(`
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS import_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  filename TEXT NOT NULL,
  from_date TEXT,
  to_date TEXT,
  inserted INTEGER NOT NULL,
  skipped INTEGER NOT NULL,
  imported_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fingerprint TEXT NOT NULL UNIQUE,
  trade_date TEXT NOT NULL,
  as_of_date TEXT,
  action TEXT NOT NULL,
  symbol TEXT,
  description TEXT,
  quantity TEXT,
  price_cents INTEGER NOT NULL DEFAULT 0,
  fees_cents INTEGER NOT NULL DEFAULT 0,
  amount_cents INTEGER NOT NULL,
  acctg_rule TEXT,
  bucket TEXT NOT NULL,
  import_batch_id INTEGER,
  FOREIGN KEY(import_batch_id) REFERENCES import_batches(id)
);
CREATE TABLE IF NOT EXISTS balance_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  as_of TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS saved_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  period_kind TEXT NOT NULL,
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  generated_at TEXT NOT NULL,
  income_cents INTEGER NOT NULL,
  expense_cents INTEGER NOT NULL,
  balance_cents INTEGER NOT NULL,
  balance_as_of TEXT,
  payload_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
INSERT OR IGNORE INTO settings(key, value) VALUES('trust_name', 'Living Trust');
INSERT OR IGNORE INTO meta(key, value) VALUES('schema_version', '1');
`)
	if err != nil {
		return err
	}
	if err := s.migrateV2(); err != nil {
		return err
	}
	if err := s.migrateV3(); err != nil {
		return err
	}
	if err := s.reclassifyBuckets(); err != nil {
		return err
	}
	return s.assignDefaultExpenseCategories()
}

func (s *Store) migrateV2() error {
	for _, stmt := range []string{
		`ALTER TABLE transactions ADD COLUMN category_id INTEGER`,
		`ALTER TABLE transactions ADD COLUMN note TEXT`,
	} {
		if _, err := s.db.Exec(stmt); err != nil && !strings.Contains(err.Error(), "duplicate column") {
			return err
		}
	}
	_, err := s.db.Exec(`
CREATE TABLE IF NOT EXISTS expense_categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_uncategorized INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS debts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  original_cents INTEGER NOT NULL DEFAULT 0,
  due_date TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS debt_balances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  debt_id INTEGER NOT NULL,
  as_of TEXT NOT NULL,
  outstanding_cents INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY(debt_id) REFERENCES debts(id)
);
`)
	if err != nil {
		return err
	}
	if err := s.seedCategories(); err != nil {
		return err
	}
	_, err = s.db.Exec(`INSERT INTO meta(key, value) VALUES('schema_version', '2') ON CONFLICT(key) DO UPDATE SET value=excluded.value`)
	return err
}

// reclassifyBuckets refreshes bucket from the built-in classifier, sticky flags, and trustee rules.
func (s *Store) reclassifyBuckets() error {
	rules, err := s.loadExpenseRules()
	if err != nil {
		return err
	}
	rows, err := s.db.Query(`SELECT id, action, COALESCE(description,''), amount_cents, COALESCE(user_expense,0), bucket FROM transactions`)
	if err != nil {
		return err
	}
	defer rows.Close()
	type row struct {
		id     int64
		bucket string
		sticky int
	}
	var updates []row
	for rows.Next() {
		var id, amt int64
		var action, desc, bucket string
		var sticky int
		if err := rows.Scan(&id, &action, &desc, &amt, &sticky, &bucket); err != nil {
			return err
		}
		wantBucket, wantSticky := resolveBucket(action, desc, amt, sticky, rules)
		if bucket != wantBucket || sticky != wantSticky {
			updates = append(updates, row{id: id, bucket: wantBucket, sticky: wantSticky})
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for _, u := range updates {
		if _, err := s.db.Exec(`UPDATE transactions SET bucket = ?, user_expense = ? WHERE id = ?`, u.bucket, u.sticky, u.id); err != nil {
			return err
		}
	}
	return nil
}

// PreviewImport returns how many rows would be new vs duplicates.
func (s *Store) PreviewImport(txns []importdata.Txn) (newCount, dupCount int, err error) {
	for _, t := range txns {
		var n int
		err = s.db.QueryRow(`SELECT COUNT(1) FROM transactions WHERE fingerprint = ?`, t.Fingerprint).Scan(&n)
		if err != nil {
			return 0, 0, err
		}
		if n > 0 {
			dupCount++
		} else {
			newCount++
		}
	}
	return newCount, dupCount, nil
}

// CommitImport inserts new rows and optional balance. Returns batch summary.
func (s *Store) CommitImport(filename string, header *importdata.File, txns []importdata.Txn, balanceAsOf string, balanceCents *int64, note string) (*ImportBatch, error) {
	rules, err := s.loadExpenseRules()
	if err != nil {
		return nil, err
	}
	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()

	now := time.Now().UTC().Format(time.RFC3339)
	res, err := tx.Exec(
		`INSERT INTO import_batches(filename, from_date, to_date, inserted, skipped, imported_at) VALUES(?,?,?,?,?,?)`,
		filename, header.FromDate, header.ToDate, 0, 0, now,
	)
	if err != nil {
		return nil, err
	}
	batchID, _ := res.LastInsertId()
	uncatID, err := s.uncategorizedIDTx(tx)
	if err != nil {
		return nil, err
	}
	inserted, skipped := 0, 0
	for _, t := range txns {
		var existing int
		if err := tx.QueryRow(`SELECT COUNT(1) FROM transactions WHERE fingerprint = ?`, t.Fingerprint).Scan(&existing); err != nil {
			return nil, err
		}
		if existing > 0 {
			skipped++
			continue
		}
		asOf := ""
		if t.AsOfDate != nil {
			asOf = t.AsOfDate.Format("2006-01-02")
		}
		bucket, sticky := resolveBucket(t.Action, t.Description, int64(t.AmountCents), 0, rules)
		var catID any
		if bucket == string(classify.Expense) {
			catID = uncatID
		}
		_, err := tx.Exec(`
INSERT INTO transactions(
  fingerprint, trade_date, as_of_date, action, symbol, description, quantity,
  price_cents, fees_cents, amount_cents, acctg_rule, bucket, import_batch_id, category_id, note, user_expense
) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
			t.Fingerprint,
			t.TradeDate.Format("2006-01-02"),
			nullStr(asOf),
			t.Action,
			t.Symbol,
			t.Description,
			t.Quantity,
			int64(t.PriceCents),
			int64(t.FeesCents),
			int64(t.AmountCents),
			t.AcctgRuleCd,
			bucket,
			batchID,
			catID,
			"",
			sticky,
		)
		if err != nil {
			return nil, err
		}
		inserted++
	}
	_, err = tx.Exec(`UPDATE import_batches SET inserted=?, skipped=? WHERE id=?`, inserted, skipped, batchID)
	if err != nil {
		return nil, err
	}
	if balanceCents != nil && strings.TrimSpace(balanceAsOf) != "" {
		asOf, err := normalizeAsOf(balanceAsOf)
		if err != nil {
			return nil, err
		}
		_, err = tx.Exec(
			`INSERT INTO balance_snapshots(as_of, amount_cents, note, created_at) VALUES(?,?,?,?)`,
			asOf, *balanceCents, note, now,
		)
		if err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return &ImportBatch{
		ID: batchID, Filename: filename, FromDate: header.FromDate, ToDate: header.ToDate,
		Inserted: inserted, Skipped: skipped, ImportedAt: now,
	}, nil
}

func nullStr(s string) any {
	if s == "" {
		return nil
	}
	return s
}

func normalizeAsOf(s string) (string, error) {
	s = strings.TrimSpace(s)
	if t, err := time.Parse("2006-01-02", s); err == nil {
		return t.Format("2006-01-02"), nil
	}
	if t, err := time.Parse("01/02/2006", s); err == nil {
		return t.Format("2006-01-02"), nil
	}
	return "", fmt.Errorf("invalid as-of date %q (use YYYY-MM-DD or MM/DD/YYYY)", s)
}

func (s *Store) ListImports() ([]ImportBatch, error) {
	rows, err := s.db.Query(`SELECT id, filename, from_date, to_date, inserted, skipped, imported_at FROM import_batches ORDER BY id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []ImportBatch
	for rows.Next() {
		var b ImportBatch
		if err := rows.Scan(&b.ID, &b.Filename, &b.FromDate, &b.ToDate, &b.Inserted, &b.Skipped, &b.ImportedAt); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

// LatestImport returns the most recent import batch, or nil if none.
func (s *Store) LatestImport() (*ImportBatch, error) {
	row := s.db.QueryRow(`SELECT id, filename, from_date, to_date, inserted, skipped, imported_at FROM import_batches ORDER BY id DESC LIMIT 1`)
	var b ImportBatch
	err := row.Scan(&b.ID, &b.Filename, &b.FromDate, &b.ToDate, &b.Inserted, &b.Skipped, &b.ImportedAt)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &b, nil
}

// UndoImport deletes transactions inserted by the batch, then the batch row.
// Balance snapshots and saved reports are left unchanged.
func (s *Store) UndoImport(batchID int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	var n int
	if err := tx.QueryRow(`SELECT COUNT(1) FROM import_batches WHERE id = ?`, batchID).Scan(&n); err != nil {
		return err
	}
	if n == 0 {
		return fmt.Errorf("import batch %d not found", batchID)
	}
	if _, err := tx.Exec(`DELETE FROM transactions WHERE import_batch_id = ?`, batchID); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM import_batches WHERE id = ?`, batchID); err != nil {
		return err
	}
	return tx.Commit()
}

// ResetAll truncates ledger data and restores default settings (keeps schema).
func (s *Store) ResetAll() error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	for _, q := range []string{
		`DELETE FROM debt_balances`,
		`DELETE FROM debts`,
		`DELETE FROM transactions`,
		`DELETE FROM import_batches`,
		`DELETE FROM balance_snapshots`,
		`DELETE FROM saved_reports`,
		`DELETE FROM classification_rules`,
		`DELETE FROM expense_categories`,
		`DELETE FROM settings`,
		`INSERT INTO settings(key, value) VALUES('trust_name', 'Living Trust')`,
	} {
		if _, err := tx.Exec(q); err != nil {
			return fmt.Errorf("reset: %w", err)
		}
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	return s.seedCategories()
}

func (s *Store) LatestBalance() (*BalanceSnapshot, error) {
	row := s.db.QueryRow(`SELECT id, as_of, amount_cents, COALESCE(note,''), created_at FROM balance_snapshots ORDER BY as_of DESC, id DESC LIMIT 1`)
	var b BalanceSnapshot
	err := row.Scan(&b.ID, &b.AsOf, &b.AmountCents, &b.Note, &b.CreatedAt)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	b.Amount = money.Format(money.Cents(b.AmountCents))
	return &b, nil
}

func (s *Store) BalanceAsOf(asOf string) (*BalanceSnapshot, error) {
	asOfN, err := normalizeAsOf(asOf)
	if err != nil {
		return nil, err
	}
	row := s.db.QueryRow(`SELECT id, as_of, amount_cents, COALESCE(note,''), created_at FROM balance_snapshots WHERE as_of <= ? ORDER BY as_of DESC, id DESC LIMIT 1`, asOfN)
	var b BalanceSnapshot
	err = row.Scan(&b.ID, &b.AsOf, &b.AmountCents, &b.Note, &b.CreatedAt)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	b.Amount = money.Format(money.Cents(b.AmountCents))
	return &b, nil
}

func (s *Store) SetBalance(asOf string, amountCents int64, note string) error {
	asOfN, err := normalizeAsOf(asOf)
	if err != nil {
		return err
	}
	_, err = s.db.Exec(
		`INSERT INTO balance_snapshots(as_of, amount_cents, note, created_at) VALUES(?,?,?,?)`,
		asOfN, amountCents, note, time.Now().UTC().Format(time.RFC3339),
	)
	return err
}

func (s *Store) TrustName() (string, error) {
	var v string
	err := s.db.QueryRow(`SELECT value FROM settings WHERE key='trust_name'`).Scan(&v)
	return v, err
}

func (s *Store) SetTrustName(name string) error {
	_, err := s.db.Exec(`INSERT INTO settings(key,value) VALUES('trust_name',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, name)
	return err
}

func (s *Store) ListTransactions(from, to, bucket string) ([]Transaction, error) {
	q := `SELECT t.id, t.trade_date, t.action, COALESCE(t.symbol,''), COALESCE(t.description,''), t.amount_cents, t.bucket,
 COALESCE(t.category_id,0), COALESCE(c.name,''), COALESCE(c.is_uncategorized,0), COALESCE(t.note,'')
 FROM transactions t
 LEFT JOIN expense_categories c ON c.id = t.category_id
 WHERE 1=1`
	args := []any{}
	if from != "" {
		q += ` AND t.trade_date >= ?`
		args = append(args, from)
	}
	if to != "" {
		q += ` AND t.trade_date <= ?`
		args = append(args, to)
	}
	if bucket == "outliers" {
		uid, err := s.uncategorizedID()
		if err != nil {
			return nil, err
		}
		q += ` AND ((t.action = ? AND t.bucket = ?) OR (t.bucket = ? AND (t.category_id IS NULL OR t.category_id = ?)))`
		args = append(args, classify.ActionFundsPaid, string(classify.Other), string(classify.Expense), uid)
	} else if bucket != "" && bucket != "all" {
		q += ` AND t.bucket = ?`
		args = append(args, bucket)
	}
	q += ` ORDER BY t.trade_date DESC, t.id DESC`
	rows, err := s.db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Transaction
	for rows.Next() {
		var t Transaction
		var uncat int
		if err := rows.Scan(&t.ID, &t.TradeDate, &t.Action, &t.Symbol, &t.Description, &t.AmountCents, &t.Bucket,
			&t.CategoryID, &t.CategoryName, &uncat, &t.Note); err != nil {
			return nil, err
		}
		t.Amount = money.Format(money.Cents(t.AmountCents))
		t.Uncategorized = uncat == 1 || (t.Bucket == string(classify.Expense) && t.CategoryID == 0)
		t.OutlierKind = outlierKind(t.Action, t.Bucket, t.Uncategorized)
		t.CanCountAsExpense = t.Bucket == string(classify.Other) && t.AmountCents < 0
		t.DescriptionSensitive = classify.DescriptionSensitive(t.Action)
		out = append(out, t)
	}
	return out, rows.Err()
}

func (s *Store) PeriodTotals(from, to string) (*PeriodTotals, error) {
	rows, err := s.db.Query(`
SELECT t.bucket, t.amount_cents, COALESCE(t.category_id,0), COALESCE(c.name,''), COALESCE(c.is_uncategorized,0)
FROM transactions t
LEFT JOIN expense_categories c ON c.id = t.category_id
WHERE t.trade_date >= ? AND t.trade_date <= ?`, from, to)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var income, expense, transfer int64
	count := 0
	catMap := map[int64]*CategoryTotal{}
	for rows.Next() {
		var b string
		var amt, catID int64
		var catName string
		var uncat int
		if err := rows.Scan(&b, &amt, &catID, &catName, &uncat); err != nil {
			return nil, err
		}
		count++
		switch classify.Bucket(b) {
		case classify.Income:
			income += amt
		case classify.Expense:
			mag := absCents(amt)
			expense += mag
			if catID == 0 {
				catName = "Uncategorized"
			}
			ct := catMap[catID]
			if ct == nil {
				ct = &CategoryTotal{ID: catID, Name: catName, Uncategorized: uncat == 1 || catID == 0}
				catMap[catID] = ct
			}
			ct.Cents += mag
		case classify.Transfer:
			transfer += absCents(amt)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	contribution, err := s.lifetimeContributionCents()
	if err != nil {
		return nil, err
	}
	bal, err := s.BalanceAsOf(to)
	if err != nil {
		return nil, err
	}
	debts, debtTotal, err := s.DebtsAsOf(to)
	if err != nil {
		return nil, err
	}
	if debts == nil {
		debts = []DebtSnapshot{}
	}
	byCat := make([]CategoryTotal, 0, len(catMap))
	for _, ct := range catMap {
		ct.Amount = money.Format(money.Cents(ct.Cents))
		byCat = append(byCat, *ct)
	}
	sort.Slice(byCat, func(i, j int) bool {
		if byCat[i].Uncategorized != byCat[j].Uncategorized {
			return !byCat[i].Uncategorized
		}
		return byCat[i].Name < byCat[j].Name
	})
	totalExpense := expense + transfer
	pt := &PeriodTotals{
		FromDate: from, ToDate: to,
		IncomeCents: income, ContributionCents: contribution,
		ExpenseCents: expense, TransferCents: transfer, TotalExpenseCents: totalExpense,
		Income:               money.Format(money.Cents(income)),
		Contributions:        money.Format(money.Cents(contribution)),
		Expenses:             money.Format(money.Cents(expense)),
		Transfers:            money.Format(money.Cents(transfer)),
		TotalExpenses:        money.Format(money.Cents(totalExpense)),
		ExpenseByCategory:    byCat,
		DebtOutstandingCents: debtTotal,
		DebtOutstanding:      money.Format(money.Cents(debtTotal)),
		Debts:                debts,
		TxnCount:             count,
	}
	if bal != nil {
		pt.HasBalance = true
		pt.BalanceCents = bal.AmountCents
		pt.Balance = bal.Amount
		pt.BalanceAsOf = bal.AsOf
		pt.NetAvailableCents = bal.AmountCents - debtTotal
		pt.NetAvailable = money.Format(money.Cents(pt.NetAvailableCents))
	} else {
		pt.Balance = "—"
		pt.NetAvailable = "—"
	}
	return pt, nil
}

func (s *Store) SaveReport(title, periodKind, from, to string, totals *PeriodTotals, detail any) (*SavedReport, error) {
	payload, err := json.Marshal(map[string]any{
		"totals": totals,
		"detail": detail,
	})
	if err != nil {
		return nil, err
	}
	now := time.Now().UTC().Format(time.RFC3339)
	res, err := s.db.Exec(`
INSERT INTO saved_reports(title, period_kind, from_date, to_date, generated_at, income_cents, expense_cents, balance_cents, balance_as_of, payload_json)
VALUES(?,?,?,?,?,?,?,?,?,?)`,
		title, periodKind, from, to, now, totals.IncomeCents, totals.TotalExpenseCents, totals.BalanceCents, totals.BalanceAsOf, string(payload),
	)
	if err != nil {
		return nil, err
	}
	id, _ := res.LastInsertId()
	return &SavedReport{
		ID: id, Title: title, PeriodKind: periodKind, FromDate: from, ToDate: to, GeneratedAt: now,
		Income: totals.Income, Expenses: totals.TotalExpenses, Balance: totals.Balance, BalanceAsOf: totals.BalanceAsOf,
		PayloadJSON: string(payload),
	}, nil
}

func (s *Store) ListSavedReports() ([]SavedReport, error) {
	rows, err := s.db.Query(`SELECT id, title, period_kind, from_date, to_date, generated_at, income_cents, expense_cents, balance_cents, COALESCE(balance_as_of,''), '' FROM saved_reports ORDER BY id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []SavedReport
	for rows.Next() {
		var r SavedReport
		var inc, exp, bal int64
		if err := rows.Scan(&r.ID, &r.Title, &r.PeriodKind, &r.FromDate, &r.ToDate, &r.GeneratedAt, &inc, &exp, &bal, &r.BalanceAsOf, &r.PayloadJSON); err != nil {
			return nil, err
		}
		r.Income = money.Format(money.Cents(inc))
		r.Expenses = money.Format(money.Cents(exp))
		r.Balance = money.Format(money.Cents(bal))
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Store) GetSavedReport(id int64) (*SavedReport, error) {
	row := s.db.QueryRow(`SELECT id, title, period_kind, from_date, to_date, generated_at, income_cents, expense_cents, balance_cents, COALESCE(balance_as_of,''), payload_json FROM saved_reports WHERE id=?`, id)
	var r SavedReport
	var inc, exp, bal int64
	err := row.Scan(&r.ID, &r.Title, &r.PeriodKind, &r.FromDate, &r.ToDate, &r.GeneratedAt, &inc, &exp, &bal, &r.BalanceAsOf, &r.PayloadJSON)
	if err != nil {
		return nil, err
	}
	r.Income = money.Format(money.Cents(inc))
	r.Expenses = money.Format(money.Cents(exp))
	r.Balance = money.Format(money.Cents(bal))
	return &r, nil
}

func (s *Store) CountTransactions() (int, error) {
	var n int
	err := s.db.QueryRow(`SELECT COUNT(1) FROM transactions`).Scan(&n)
	return n, err
}

func absCents(amt int64) int64 {
	if amt < 0 {
		return -amt
	}
	return amt
}

func (s *Store) lifetimeContributionCents() (int64, error) {
	rows, err := s.db.Query(`SELECT amount_cents FROM transactions WHERE bucket = ?`, string(classify.Inflow))
	if err != nil {
		return 0, err
	}
	defer rows.Close()
	var total int64
	for rows.Next() {
		var amt int64
		if err := rows.Scan(&amt); err != nil {
			return 0, err
		}
		total += amt
	}
	return total, rows.Err()
}
