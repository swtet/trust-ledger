package store

import (
	"database/sql"
	"fmt"
	"strings"

	"trustledger/internal/classify"
	"trustledger/internal/money"
)

// TransactionFilter is the Activity query. Attention view ignores dates, hidden buckets, and category.
type TransactionFilter struct {
	View          string   `json:"view"`
	Search        string   `json:"search"`
	ImportBatchID int64    `json:"importBatchId"`
	From          string   `json:"from"`
	To            string   `json:"to"`
	HiddenBuckets []string `json:"hiddenBuckets"`
	CategoryID    int64    `json:"categoryId"`
	Action        string   `json:"action"`
}

// TransactionPage is a capped Activity result.
type TransactionPage struct {
	Rows      []Transaction `json:"rows"`
	Truncated bool          `json:"truncated"`
}

// ActionCount is one not-yet-counted Action on the Needs attention tab.
type ActionCount struct {
	Action               string `json:"action"`
	Count                int    `json:"count"`
	DescriptionSensitive bool   `json:"descriptionSensitive"`
}

func (s *Store) migrateV4() error {
	if _, err := s.db.Exec(`ALTER TABLE transactions ADD COLUMN not_expense INTEGER NOT NULL DEFAULT 0`); err != nil && !strings.Contains(err.Error(), "duplicate column") {
		return err
	}
	_, err := s.db.Exec(`INSERT INTO meta(key, value) VALUES('schema_version', '4') ON CONFLICT(key) DO UPDATE SET value=excluded.value`)
	return err
}

func attentionWhere(alias string) string {
	a := alias
	return fmt.Sprintf(`((%s.bucket = 'other' AND %s.amount_cents < 0 AND COALESCE(%s.not_expense,0) = 0) OR (%s.bucket = 'expense' AND (%s.category_id IS NULL OR %s.category_id = ?)))`, a, a, a, a, a, a)
}

func (s *Store) countAttention(importBatchID int64) (int, error) {
	uid, err := s.uncategorizedID()
	if err != nil {
		return 0, err
	}
	q := `SELECT COUNT(1) FROM transactions t WHERE ` + attentionWhere("t")
	args := []any{uid}
	if importBatchID != 0 {
		q += ` AND t.import_batch_id = ?`
		args = append(args, importBatchID)
	}
	var n int
	err = s.db.QueryRow(q, args...).Scan(&n)
	return n, err
}

func (s *Store) QueryTransactions(f TransactionFilter) (*TransactionPage, error) {
	return s.queryTransactions(f, "")
}

func (s *Store) queryTransactions(f TransactionFilter, exactBucket string) (*TransactionPage, error) {
	uid, err := s.uncategorizedID()
	if err != nil {
		return nil, err
	}
	q := `SELECT t.id, t.trade_date, t.action, COALESCE(t.symbol,''), COALESCE(t.description,''), t.amount_cents, t.bucket,
 COALESCE(t.category_id,0), COALESCE(c.name,''), COALESCE(c.is_uncategorized,0), COALESCE(t.note,''), COALESCE(t.not_expense,0)
 FROM transactions t
 LEFT JOIN expense_categories c ON c.id = t.category_id
 WHERE 1=1`
	args := []any{}
	if f.View == "attention" {
		q += ` AND ` + attentionWhere("t")
		args = append(args, uid)
	} else {
		if f.From != "" {
			q += ` AND t.trade_date >= ?`
			args = append(args, f.From)
		}
		if f.To != "" {
			q += ` AND t.trade_date <= ?`
			args = append(args, f.To)
		}
		if exactBucket != "" {
			q += ` AND t.bucket = ?`
			args = append(args, exactBucket)
		}
		if len(f.HiddenBuckets) > 0 {
			holders := make([]string, len(f.HiddenBuckets))
			for i, b := range f.HiddenBuckets {
				holders[i] = "?"
				args = append(args, b)
			}
			q += ` AND t.bucket NOT IN (` + strings.Join(holders, ",") + `)`
		}
		if f.CategoryID != 0 {
			q += ` AND t.bucket = ? AND (t.category_id = ?`
			args = append(args, string(classify.Expense), f.CategoryID)
			if f.CategoryID == uid {
				q += ` OR t.category_id IS NULL`
			}
			q += `)`
		}
	}
	if f.ImportBatchID != 0 {
		q += ` AND t.import_batch_id = ?`
		args = append(args, f.ImportBatchID)
	}
	search := strings.TrimSpace(f.Search)
	if search != "" {
		q += ` AND (instr(lower(t.description), lower(?)) > 0 OR instr(lower(t.action), lower(?)) > 0)`
		args = append(args, search, search)
	}
	action := strings.TrimSpace(f.Action)
	if action != "" {
		q += ` AND trim(t.action) = ?`
		args = append(args, action)
	}
	q += ` ORDER BY t.trade_date DESC, t.id DESC LIMIT 1001`
	rows, err := s.db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Transaction
	for rows.Next() {
		var t Transaction
		var uncat, notExp int
		if err := rows.Scan(&t.ID, &t.TradeDate, &t.Action, &t.Symbol, &t.Description, &t.AmountCents, &t.Bucket,
			&t.CategoryID, &t.CategoryName, &uncat, &t.Note, &notExp); err != nil {
			return nil, err
		}
		t.Amount = money.Format(money.Cents(t.AmountCents))
		t.NotExpense = notExp == 1
		t.Uncategorized = uncat == 1 || (t.Bucket == string(classify.Expense) && t.CategoryID == 0)
		t.OutlierKind = outlierKind(t.Bucket, t.Uncategorized, t.AmountCents, t.NotExpense)
		t.CanCountAsExpense = t.Bucket == string(classify.Other) && t.AmountCents < 0 && !t.NotExpense
		t.DescriptionSensitive = classify.DescriptionSensitive(t.Action)
		out = append(out, t)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	page := &TransactionPage{Rows: out}
	if len(out) > 1000 {
		page.Truncated = true
		page.Rows = out[:1000]
	}
	if page.Rows == nil {
		page.Rows = []Transaction{}
	}
	return page, nil
}

func (s *Store) UncountedByAction(importBatchID int64) ([]ActionCount, error) {
	q := `SELECT trim(action), COUNT(1) FROM transactions
 WHERE bucket = 'other' AND amount_cents < 0 AND COALESCE(not_expense,0) = 0`
	args := []any{}
	if importBatchID != 0 {
		q += ` AND import_batch_id = ?`
		args = append(args, importBatchID)
	}
	q += ` GROUP BY trim(action) ORDER BY trim(action)`
	rows, err := s.db.Query(q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []ActionCount
	for rows.Next() {
		var a ActionCount
		if err := rows.Scan(&a.Action, &a.Count); err != nil {
			return nil, err
		}
		a.DescriptionSensitive = classify.DescriptionSensitive(a.Action)
		out = append(out, a)
	}
	if out == nil {
		out = []ActionCount{}
	}
	return out, rows.Err()
}

func (s *Store) SetNotExpense(id int64, dismissed bool) error {
	var bucket string
	var amount int64
	err := s.db.QueryRow(`SELECT bucket, amount_cents FROM transactions WHERE id=?`, id).Scan(&bucket, &amount)
	if err == sql.ErrNoRows {
		return fmt.Errorf("transaction %d not found", id)
	}
	if err != nil {
		return err
	}
	if bucket != string(classify.Other) || amount >= 0 {
		return fmt.Errorf("only outflows that are not yet expenses can be marked not an expense")
	}
	flag := 0
	if dismissed {
		flag = 1
	}
	_, err = s.db.Exec(`UPDATE transactions SET not_expense=? WHERE id=?`, flag, id)
	return err
}

var activityBucketSet = map[string]bool{
	"income": true, "inflow": true, "transfer": true, "buy": true, "expense": true, "other": true,
}

func (s *Store) ActivityHiddenBuckets() ([]string, error) {
	var v string
	err := s.db.QueryRow(`SELECT value FROM settings WHERE key='activity_hidden_buckets'`).Scan(&v)
	if err == sql.ErrNoRows || strings.TrimSpace(v) == "" {
		return []string{}, nil
	}
	if err != nil {
		return nil, err
	}
	parts := strings.Split(v, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		p = strings.TrimSpace(p)
		if p != "" {
			out = append(out, p)
		}
	}
	return out, nil
}

func (s *Store) SetActivityHiddenBuckets(buckets []string) error {
	seen := map[string]bool{}
	clean := make([]string, 0, len(buckets))
	for _, b := range buckets {
		b = strings.TrimSpace(b)
		if b == "" || seen[b] {
			continue
		}
		if !activityBucketSet[b] {
			return fmt.Errorf("unknown transaction type %q", b)
		}
		seen[b] = true
		clean = append(clean, b)
	}
	if len(clean) >= len(activityBucketSet) {
		return fmt.Errorf("at least one transaction type must stay visible")
	}
	value := strings.Join(clean, ",")
	_, err := s.db.Exec(`INSERT INTO settings(key,value) VALUES('activity_hidden_buckets',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`, value)
	return err
}
