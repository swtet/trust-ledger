package store

import (
	"database/sql"
	"fmt"
	"strings"
	"time"

	"trustledger/internal/classify"
)

type ExpenseCategory struct {
	ID            int64  `json:"id"`
	Name          string `json:"name"`
	SortOrder     int    `json:"sortOrder"`
	Uncategorized bool   `json:"uncategorized"`
}

func (s *Store) seedCategories() error {
	now := time.Now().UTC().Format(time.RFC3339)
	seeds := []struct {
		name  string
		order int
		uncat int
	}{
		{"Uncategorized", 0, 1},
		{"Insurance", 1, 0},
		{"Taxes", 2, 0},
		{"Gas", 3, 0},
		{"Electric", 4, 0},
		{"Utilities (Other)", 5, 0},
	}
	for _, c := range seeds {
		_, err := s.db.Exec(
			`INSERT INTO expense_categories(name, sort_order, is_uncategorized, created_at)
			 VALUES(?,?,?,?)
			 ON CONFLICT(name) DO UPDATE SET is_uncategorized=excluded.is_uncategorized`,
			c.name, c.order, c.uncat, now,
		)
		if err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) uncategorizedID() (int64, error) {
	var id int64
	err := s.db.QueryRow(`SELECT id FROM expense_categories WHERE is_uncategorized=1 LIMIT 1`).Scan(&id)
	return id, err
}

func (s *Store) uncategorizedIDTx(tx *sql.Tx) (int64, error) {
	var id int64
	err := tx.QueryRow(`SELECT id FROM expense_categories WHERE is_uncategorized=1 LIMIT 1`).Scan(&id)
	return id, err
}

func (s *Store) assignDefaultExpenseCategories() error {
	id, err := s.uncategorizedID()
	if err != nil {
		return err
	}
	_, err = s.db.Exec(
		`UPDATE transactions SET category_id=? WHERE bucket=? AND category_id IS NULL`,
		id, string(classify.Expense),
	)
	return err
}

func (s *Store) ListCategories() ([]ExpenseCategory, error) {
	rows, err := s.db.Query(`SELECT id, name, sort_order, is_uncategorized FROM expense_categories ORDER BY sort_order, id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []ExpenseCategory
	for rows.Next() {
		var c ExpenseCategory
		var uncat int
		if err := rows.Scan(&c.ID, &c.Name, &c.SortOrder, &uncat); err != nil {
			return nil, err
		}
		c.Uncategorized = uncat == 1
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) CreateCategory(name string) (*ExpenseCategory, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil, fmt.Errorf("category name is required")
	}
	now := time.Now().UTC().Format(time.RFC3339)
	var maxOrd int
	_ = s.db.QueryRow(`SELECT COALESCE(MAX(sort_order),0) FROM expense_categories`).Scan(&maxOrd)
	res, err := s.db.Exec(
		`INSERT INTO expense_categories(name, sort_order, is_uncategorized, created_at) VALUES(?,?,0,?)`,
		name, maxOrd+1, now,
	)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			return nil, fmt.Errorf("a category named %q already exists", name)
		}
		return nil, err
	}
	id, _ := res.LastInsertId()
	return &ExpenseCategory{ID: id, Name: name, SortOrder: maxOrd + 1}, nil
}

func (s *Store) RenameCategory(id int64, name string) error {
	name = strings.TrimSpace(name)
	if name == "" {
		return fmt.Errorf("category name is required")
	}
	res, err := s.db.Exec(`UPDATE expense_categories SET name=? WHERE id=?`, name, id)
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			return fmt.Errorf("a category named %q already exists", name)
		}
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return fmt.Errorf("category %d not found", id)
	}
	return nil
}

func (s *Store) DeleteCategory(id int64) error {
	var uncat int
	err := s.db.QueryRow(`SELECT is_uncategorized FROM expense_categories WHERE id=?`, id).Scan(&uncat)
	if err == sql.ErrNoRows {
		return fmt.Errorf("category %d not found", id)
	}
	if err != nil {
		return err
	}
	if uncat == 1 {
		return fmt.Errorf("Uncategorized cannot be deleted")
	}
	uid, err := s.uncategorizedID()
	if err != nil {
		return err
	}
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.Exec(`UPDATE transactions SET category_id=? WHERE category_id=?`, uid, id); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM expense_categories WHERE id=?`, id); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) UpdateTransaction(id int64, categoryID int64, note string) error {
	var bucket string
	err := s.db.QueryRow(`SELECT bucket FROM transactions WHERE id=?`, id).Scan(&bucket)
	if err == sql.ErrNoRows {
		return fmt.Errorf("transaction %d not found", id)
	}
	if err != nil {
		return err
	}
	note = strings.TrimSpace(note)
	if classify.Bucket(bucket) != classify.Expense {
		_, err = s.db.Exec(`UPDATE transactions SET note=? WHERE id=?`, note, id)
		return err
	}
	if categoryID == 0 {
		uid, err := s.uncategorizedID()
		if err != nil {
			return err
		}
		categoryID = uid
	}
	var n int
	if err := s.db.QueryRow(`SELECT COUNT(1) FROM expense_categories WHERE id=?`, categoryID).Scan(&n); err != nil {
		return err
	}
	if n == 0 {
		return fmt.Errorf("category %d not found", categoryID)
	}
	_, err = s.db.Exec(`UPDATE transactions SET category_id=?, note=? WHERE id=?`, categoryID, note, id)
	return err
}

func (s *Store) CountOutliers() (int, error) {
	uid, err := s.uncategorizedID()
	if err != nil {
		return 0, err
	}
	var n int
	err = s.db.QueryRow(`
SELECT COUNT(1) FROM transactions
WHERE (action=? AND bucket=?)
   OR (bucket=? AND (category_id IS NULL OR category_id=?))`,
		classify.ActionFundsPaid, string(classify.Other),
		string(classify.Expense), uid,
	).Scan(&n)
	return n, err
}

func outlierKind(action, bucket string, uncat bool) string {
	if action == classify.ActionFundsPaid && bucket == string(classify.Other) {
		return "unrecognized_funds_paid"
	}
	if bucket == string(classify.Expense) && uncat {
		return "uncategorized"
	}
	return ""
}
