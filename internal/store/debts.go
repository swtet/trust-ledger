package store

import (
	"database/sql"
	"fmt"
	"strings"
	"time"

	"trustledger/internal/money"
)

type Debt struct {
	ID               int64  `json:"id"`
	Name             string `json:"name"`
	OriginalCents    int64  `json:"originalCents"`
	Original         string `json:"original"`
	OutstandingCents int64  `json:"outstandingCents"`
	Outstanding      string `json:"outstanding"`
	OutstandingAsOf  string `json:"outstandingAsOf"`
	DueDate          string `json:"dueDate"`
	Notes            string `json:"notes"`
	Status           string `json:"status"`
	CreatedAt        string `json:"createdAt"`
}

// DebtSnapshot is outstanding as of a report date.
type DebtSnapshot struct {
	ID               int64  `json:"id"`
	Name             string `json:"name"`
	OriginalCents    int64  `json:"originalCents"`
	Original         string `json:"original"`
	OutstandingCents int64  `json:"outstandingCents"`
	Outstanding      string `json:"outstanding"`
	OutstandingAsOf  string `json:"outstandingAsOf"`
	DueDate          string `json:"dueDate"`
	Notes            string `json:"notes"`
	Status           string `json:"status"`
}

func (s *Store) ListDebts() ([]Debt, error) {
	rows, err := s.db.Query(`
SELECT d.id, d.name, d.original_cents, COALESCE(d.due_date,''), COALESCE(d.notes,''), d.status, d.created_at,
  (SELECT outstanding_cents FROM debt_balances b WHERE b.debt_id=d.id ORDER BY b.as_of DESC, b.id DESC LIMIT 1),
  (SELECT as_of FROM debt_balances b WHERE b.debt_id=d.id ORDER BY b.as_of DESC, b.id DESC LIMIT 1)
FROM debts d
ORDER BY d.status ASC, d.name ASC, d.id ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []Debt
	for rows.Next() {
		var d Debt
		var outCents sql.NullInt64
		var asOf sql.NullString
		if err := rows.Scan(&d.ID, &d.Name, &d.OriginalCents, &d.DueDate, &d.Notes, &d.Status, &d.CreatedAt, &outCents, &asOf); err != nil {
			return nil, err
		}
		d.Original = money.Format(money.Cents(d.OriginalCents))
		if outCents.Valid {
			d.OutstandingCents = outCents.Int64
			d.Outstanding = money.Format(money.Cents(outCents.Int64))
		} else {
			d.Outstanding = "—"
		}
		if asOf.Valid {
			d.OutstandingAsOf = asOf.String
		}
		out = append(out, d)
	}
	return out, rows.Err()
}

func (s *Store) CreateDebt(name string, originalCents, outstandingCents int64, asOf, dueDate, notes string) (*Debt, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return nil, fmt.Errorf("debt name is required")
	}
	asOfN, err := normalizeAsOf(asOf)
	if err != nil {
		return nil, fmt.Errorf("as-of: %w", err)
	}
	due := strings.TrimSpace(dueDate)
	if due != "" {
		due, err = normalizeAsOf(due)
		if err != nil {
			return nil, fmt.Errorf("due date: %w", err)
		}
	}
	now := time.Now().UTC().Format(time.RFC3339)
	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	res, err := tx.Exec(
		`INSERT INTO debts(name, original_cents, due_date, notes, status, created_at) VALUES(?,?,?,?, 'active', ?)`,
		name, originalCents, nullStr(due), strings.TrimSpace(notes), now,
	)
	if err != nil {
		return nil, err
	}
	id, _ := res.LastInsertId()
	if _, err := tx.Exec(
		`INSERT INTO debt_balances(debt_id, as_of, outstanding_cents, created_at) VALUES(?,?,?,?)`,
		id, asOfN, outstandingCents, now,
	); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return s.getDebt(id)
}

func (s *Store) getDebt(id int64) (*Debt, error) {
	list, err := s.ListDebts()
	if err != nil {
		return nil, err
	}
	for i := range list {
		if list[i].ID == id {
			return &list[i], nil
		}
	}
	return nil, fmt.Errorf("debt %d not found", id)
}

func (s *Store) AddDebtBalance(id int64, outstandingCents int64, asOf string) error {
	asOfN, err := normalizeAsOf(asOf)
	if err != nil {
		return err
	}
	var n int
	if err := s.db.QueryRow(`SELECT COUNT(1) FROM debts WHERE id=?`, id).Scan(&n); err != nil {
		return err
	}
	if n == 0 {
		return fmt.Errorf("debt %d not found", id)
	}
	_, err = s.db.Exec(
		`INSERT INTO debt_balances(debt_id, as_of, outstanding_cents, created_at) VALUES(?,?,?,?)`,
		id, asOfN, outstandingCents, time.Now().UTC().Format(time.RFC3339),
	)
	return err
}

func (s *Store) MarkDebtPaidOff(id int64, asOf string) error {
	asOfN, err := normalizeAsOf(asOf)
	if err != nil {
		return err
	}
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	res, err := tx.Exec(`UPDATE debts SET status='paid_off' WHERE id=?`, id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return fmt.Errorf("debt %d not found", id)
	}
	var latestAsOf sql.NullString
	err = tx.QueryRow(`SELECT as_of FROM debt_balances WHERE debt_id=? ORDER BY as_of DESC, id DESC LIMIT 1`, id).Scan(&latestAsOf)
	if err != nil && err != sql.ErrNoRows {
		return err
	}
	writeAsOf := asOfN
	if latestAsOf.Valid && latestAsOf.String > writeAsOf {
		writeAsOf = latestAsOf.String
	}
	if _, err := tx.Exec(
		`INSERT INTO debt_balances(debt_id, as_of, outstanding_cents, created_at) VALUES(?,?,0,?)`,
		id, writeAsOf, time.Now().UTC().Format(time.RFC3339),
	); err != nil {
		return err
	}
	return tx.Commit()
}

// UpdateDebt saves notes and, for an active debt, appends a balance only when the amount changed.
func (s *Store) UpdateDebt(id int64, notes, outstandingAmount, asOf string) (*Debt, error) {
	notes = strings.TrimSpace(notes)
	tx, err := s.db.Begin()
	if err != nil {
		return nil, err
	}
	defer func() { _ = tx.Rollback() }()
	var status string
	err = tx.QueryRow(`SELECT status FROM debts WHERE id=?`, id).Scan(&status)
	if err == sql.ErrNoRows {
		return nil, fmt.Errorf("debt %d not found", id)
	}
	if err != nil {
		return nil, err
	}
	var latestCents sql.NullInt64
	err = tx.QueryRow(
		`SELECT outstanding_cents FROM debt_balances WHERE debt_id=? ORDER BY as_of DESC, id DESC LIMIT 1`,
		id,
	).Scan(&latestCents)
	if err != nil && err != sql.ErrNoRows {
		return nil, err
	}
	if _, err := tx.Exec(`UPDATE debts SET notes=? WHERE id=?`, notes, id); err != nil {
		return nil, err
	}
	amount := strings.TrimSpace(outstandingAmount)
	if status == "paid_off" {
		if amount != "" {
			c, err := money.Parse(amount)
			if err != nil {
				return nil, fmt.Errorf("outstanding amount: %w", err)
			}
			if !latestCents.Valid || int64(c) != latestCents.Int64 {
				return nil, fmt.Errorf("outstanding amount: paid-off debts can only update notes")
			}
		}
		if err := tx.Commit(); err != nil {
			return nil, err
		}
		return s.getDebt(id)
	}
	if amount == "" {
		if err := tx.Commit(); err != nil {
			return nil, err
		}
		return s.getDebt(id)
	}
	c, err := money.Parse(amount)
	if err != nil {
		return nil, fmt.Errorf("outstanding amount: %w", err)
	}
	asOfN, err := normalizeAsOf(asOf)
	if err != nil {
		return nil, fmt.Errorf("as-of: %w", err)
	}
	if !latestCents.Valid || int64(c) != latestCents.Int64 {
		if _, err := tx.Exec(
			`INSERT INTO debt_balances(debt_id, as_of, outstanding_cents, created_at) VALUES(?,?,?,?)`,
			id, asOfN, int64(c), time.Now().UTC().Format(time.RFC3339),
		); err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return s.getDebt(id)
}

func (s *Store) DeleteDebt(id int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	if _, err := tx.Exec(`DELETE FROM debt_balances WHERE debt_id=?`, id); err != nil {
		return err
	}
	res, err := tx.Exec(`DELETE FROM debts WHERE id=?`, id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return fmt.Errorf("debt %d not found", id)
	}
	return tx.Commit()
}

func (s *Store) DebtsAsOf(asOf string) ([]DebtSnapshot, int64, error) {
	asOfN, err := normalizeAsOf(asOf)
	if err != nil {
		return nil, 0, err
	}
	rows, err := s.db.Query(`
SELECT d.id, d.name, d.original_cents, COALESCE(d.due_date,''), COALESCE(d.notes,''), d.status,
  b.outstanding_cents, b.as_of
FROM debts d
JOIN debt_balances b ON b.id = (
  SELECT id FROM debt_balances x
  WHERE x.debt_id = d.id AND x.as_of <= ?
  ORDER BY x.as_of DESC, x.id DESC LIMIT 1
)
ORDER BY d.name, d.id`, asOfN)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	var out []DebtSnapshot
	var total int64
	for rows.Next() {
		var d DebtSnapshot
		if err := rows.Scan(&d.ID, &d.Name, &d.OriginalCents, &d.DueDate, &d.Notes, &d.Status, &d.OutstandingCents, &d.OutstandingAsOf); err != nil {
			return nil, 0, err
		}
		d.Original = money.Format(money.Cents(d.OriginalCents))
		d.Outstanding = money.Format(money.Cents(d.OutstandingCents))
		total += d.OutstandingCents
		out = append(out, d)
	}
	return out, total, rows.Err()
}

// CurrentDebtOutstandingCents is the latest balance of every active debt, with no date window.
// Paid-off debts and debts with no balance contribute 0. A future as-of is included.
func (s *Store) CurrentDebtOutstandingCents() (int64, error) {
	var total int64
	err := s.db.QueryRow(`
SELECT COALESCE(SUM(COALESCE((
  SELECT outstanding_cents FROM debt_balances b
  WHERE b.debt_id = d.id
  ORDER BY b.as_of DESC, b.id DESC LIMIT 1
), 0)), 0)
FROM debts d
WHERE d.status = 'active'`).Scan(&total)
	return total, err
}
