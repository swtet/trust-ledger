package store

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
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
	ID          int64  `json:"id"`
	TradeDate   string `json:"tradeDate"`
	Action      string `json:"action"`
	Symbol      string `json:"symbol"`
	Description string `json:"description"`
	AmountCents int64  `json:"amountCents"`
	Amount      string `json:"amount"`
	Bucket      string `json:"bucket"`
}

type PeriodTotals struct {
	FromDate          string `json:"fromDate"`
	ToDate            string `json:"toDate"`
	IncomeCents       int64  `json:"incomeCents"`
	ContributionCents int64  `json:"contributionCents"`
	ExpenseCents      int64  `json:"expenseCents"`
	TransferCents     int64  `json:"transferCents"`
	TotalExpenseCents int64  `json:"totalExpenseCents"`
	Income            string `json:"income"`
	Contributions     string `json:"contributions"`
	Expenses          string `json:"expenses"`
	Transfers         string `json:"transfers"`
	TotalExpenses     string `json:"totalExpenses"`
	BalanceCents      int64  `json:"balanceCents"`
	Balance           string `json:"balance"`
	BalanceAsOf       string `json:"balanceAsOf"`
	TxnCount          int    `json:"txnCount"`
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
	return s.reclassifyBuckets()
}

// reclassifyBuckets refreshes bucket from Action so classify rule changes apply to existing rows.
func (s *Store) reclassifyBuckets() error {
	rows, err := s.db.Query(`SELECT id, action, bucket FROM transactions`)
	if err != nil {
		return err
	}
	defer rows.Close()
	type row struct {
		id     int64
		action string
		bucket string
	}
	var updates []row
	for rows.Next() {
		var r row
		if err := rows.Scan(&r.id, &r.action, &r.bucket); err != nil {
			return err
		}
		want := string(classify.Classify(r.action))
		if r.bucket != want {
			updates = append(updates, row{id: r.id, action: r.action, bucket: want})
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for _, u := range updates {
		if _, err := s.db.Exec(`UPDATE transactions SET bucket = ? WHERE id = ?`, u.bucket, u.id); err != nil {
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
		_, err := tx.Exec(`
INSERT INTO transactions(
  fingerprint, trade_date, as_of_date, action, symbol, description, quantity,
  price_cents, fees_cents, amount_cents, acctg_rule, bucket, import_batch_id
) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`,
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
			string(t.Bucket),
			batchID,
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
		`DELETE FROM transactions`,
		`DELETE FROM import_batches`,
		`DELETE FROM balance_snapshots`,
		`DELETE FROM saved_reports`,
		`DELETE FROM settings`,
		`INSERT INTO settings(key, value) VALUES('trust_name', 'Living Trust')`,
	} {
		if _, err := tx.Exec(q); err != nil {
			return fmt.Errorf("reset: %w", err)
		}
	}
	return tx.Commit()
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
	q := `SELECT id, trade_date, action, COALESCE(symbol,''), COALESCE(description,''), amount_cents, bucket FROM transactions WHERE 1=1`
	args := []any{}
	if from != "" {
		q += ` AND trade_date >= ?`
		args = append(args, from)
	}
	if to != "" {
		q += ` AND trade_date <= ?`
		args = append(args, to)
	}
	if bucket != "" && bucket != "all" {
		q += ` AND bucket = ?`
		args = append(args, bucket)
	}
	q += ` ORDER BY trade_date DESC, id DESC`
	rows, err := s.db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Transaction
	for rows.Next() {
		var t Transaction
		if err := rows.Scan(&t.ID, &t.TradeDate, &t.Action, &t.Symbol, &t.Description, &t.AmountCents, &t.Bucket); err != nil {
			return nil, err
		}
		t.Amount = money.Format(money.Cents(t.AmountCents))
		out = append(out, t)
	}
	return out, rows.Err()
}

func (s *Store) PeriodTotals(from, to string) (*PeriodTotals, error) {
	rows, err := s.db.Query(`SELECT bucket, amount_cents FROM transactions WHERE trade_date >= ? AND trade_date <= ?`, from, to)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var income, expense, transfer int64
	count := 0
	for rows.Next() {
		var b string
		var amt int64
		if err := rows.Scan(&b, &amt); err != nil {
			return nil, err
		}
		count++
		switch classify.Bucket(b) {
		case classify.Income:
			income += amt
		case classify.Expense:
			expense += absCents(amt)
		case classify.Transfer:
			transfer += absCents(amt)
		}
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	// Contributions are always lifetime (external capital into the trust), not period-scoped.
	contribution, err := s.lifetimeContributionCents()
	if err != nil {
		return nil, err
	}
	bal, err := s.LatestBalance()
	if err != nil {
		return nil, err
	}
	totalExpense := expense + transfer
	pt := &PeriodTotals{
		FromDate: from, ToDate: to,
		IncomeCents: income, ContributionCents: contribution,
		ExpenseCents: expense, TransferCents: transfer, TotalExpenseCents: totalExpense,
		Income:        money.Format(money.Cents(income)),
		Contributions: money.Format(money.Cents(contribution)),
		Expenses:      money.Format(money.Cents(expense)),
		Transfers:     money.Format(money.Cents(transfer)),
		TotalExpenses: money.Format(money.Cents(totalExpense)),
		TxnCount:      count,
	}
	if bal != nil {
		pt.BalanceCents = bal.AmountCents
		pt.Balance = bal.Amount
		pt.BalanceAsOf = bal.AsOf
	} else {
		pt.Balance = "—"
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
