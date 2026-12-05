package store

import (
	"database/sql"
	"fmt"
	"strings"
	"time"

	"trustledger/internal/classify"
)

// ExpenseRule is a trustee rule or a built-in expense type shown on Activity.
type ExpenseRule struct {
	ID                  int64  `json:"id"`
	Action              string `json:"action"`
	DescriptionContains string `json:"descriptionContains"`
	Label               string `json:"label"`
	BuiltIn             bool   `json:"builtIn"`
}

type classRule struct {
	Action  string
	Snippet string
}

func (s *Store) migrateV3() error {
	if _, err := s.db.Exec(`ALTER TABLE transactions ADD COLUMN user_expense INTEGER NOT NULL DEFAULT 0`); err != nil && !strings.Contains(err.Error(), "duplicate column") {
		return err
	}
	_, err := s.db.Exec(`
CREATE TABLE IF NOT EXISTS classification_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  description_contains TEXT,
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS classification_rules_unique
  ON classification_rules(action, ifnull(description_contains, ''));
`)
	if err != nil {
		return err
	}
	_, err = s.db.Exec(`INSERT INTO meta(key, value) VALUES('schema_version', '3') ON CONFLICT(key) DO UPDATE SET value=excluded.value`)
	return err
}

func (s *Store) loadExpenseRules() ([]classRule, error) {
	rows, err := s.db.Query(`SELECT action, COALESCE(description_contains, '') FROM classification_rules`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []classRule
	for rows.Next() {
		var r classRule
		if err := rows.Scan(&r.Action, &r.Snippet); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func normalizeNewRule(action, snippet string) (string, string, error) {
	action = strings.TrimSpace(action)
	if action == "" {
		return "", "", fmt.Errorf("action is required")
	}
	if classify.Classify(action, "") != classify.Other {
		return "", "", fmt.Errorf("rules only apply to actions the built-in classifier leaves as other")
	}
	snippet = strings.ToLower(strings.TrimSpace(snippet))
	if classify.DescriptionSensitive(action) && snippet == "" {
		return "", "", fmt.Errorf("action-only rule is not allowed for %q; add a description snippet", action)
	}
	if snippet != "" && len([]rune(snippet)) < 3 {
		return "", "", fmt.Errorf("description snippet must be at least 3 characters")
	}
	return action, snippet, nil
}

func eligibleForExpenseRule(action, description string, amountCents int64) bool {
	return classify.Classify(action, description) == classify.Other && amountCents < 0
}

func (r classRule) matches(action, description string) bool {
	if strings.TrimSpace(action) != r.Action {
		return false
	}
	if r.Snippet == "" {
		return true
	}
	return strings.Contains(strings.ToLower(description), r.Snippet)
}

func matchAny(action, description string, rules []classRule) bool {
	for _, r := range rules {
		if r.matches(action, description) {
			return true
		}
	}
	return false
}

// resolveBucket applies built-in classification, then sticky flags and trustee rules.
// sticky is 1 only when a trustee choice or rule counted the row. Built-ins are never sticky.
// A dismissed row (notExpense = 1) stays other and is not counted by a rule.
func resolveBucket(action, description string, amountCents int64, userExpense, notExpense int, rules []classRule) (bucket string, sticky int) {
	b := classify.Classify(action, description)
	if b != classify.Other {
		return string(b), 0
	}
	if amountCents >= 0 {
		return string(classify.Other), 0
	}
	if notExpense == 1 {
		return string(classify.Other), 0
	}
	if userExpense == 1 {
		return string(classify.Expense), 1
	}
	if matchAny(action, description, rules) {
		return string(classify.Expense), 1
	}
	return string(classify.Other), 0
}

func ruleLabel(action, snippet string) string {
	if snippet == "" {
		return action
	}
	return fmt.Sprintf("%s · contains %q", action, snippet)
}

func (s *Store) ListExpenseRules() ([]ExpenseRule, error) {
	out := make([]ExpenseRule, 0, 8)
	for _, label := range classify.BuiltInExpenseTypes() {
		out = append(out, ExpenseRule{Label: label, BuiltIn: true})
	}
	rows, err := s.db.Query(`SELECT id, action, COALESCE(description_contains, '') FROM classification_rules ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var r ExpenseRule
		if err := rows.Scan(&r.ID, &r.Action, &r.DescriptionContains); err != nil {
			return nil, err
		}
		r.Label = ruleLabel(r.Action, r.DescriptionContains)
		out = append(out, r)
	}
	return out, rows.Err()
}

// CountExpenseRuleMatches is how many existing rows a rule would newly count (all dates).
// Snippets shorter than 3 characters count as zero so the form can update while typing.
func (s *Store) CountExpenseRuleMatches(action, snippet string) (int, error) {
	action = strings.TrimSpace(action)
	snippet = strings.ToLower(strings.TrimSpace(snippet))
	if action == "" || (snippet != "" && len([]rune(snippet)) < 3) {
		return 0, nil
	}
	rule := classRule{Action: action, Snippet: snippet}
	rows, err := s.db.Query(`SELECT action, COALESCE(description,''), amount_cents, COALESCE(user_expense,0), COALESCE(not_expense,0) FROM transactions`)
	if err != nil {
		return 0, err
	}
	defer rows.Close()
	n := 0
	for rows.Next() {
		var act, desc string
		var amt int64
		var sticky, notExpense int
		if err := rows.Scan(&act, &desc, &amt, &sticky, &notExpense); err != nil {
			return 0, err
		}
		if sticky == 1 || notExpense == 1 || !eligibleForExpenseRule(act, desc, amt) || !rule.matches(act, desc) {
			continue
		}
		n++
	}
	return n, rows.Err()
}

func (s *Store) CreateExpenseRule(action, snippet string) error {
	action, snippet, err := normalizeNewRule(action, snippet)
	if err != nil {
		return err
	}
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	var n int
	if err := tx.QueryRow(
		`SELECT COUNT(1) FROM classification_rules WHERE action = ? AND ifnull(description_contains, '') = ?`,
		action, snippet,
	).Scan(&n); err != nil {
		return err
	}
	if n > 0 {
		return fmt.Errorf("a rule for %s already exists", ruleLabel(action, snippet))
	}
	var snippetVal any
	if snippet != "" {
		snippetVal = snippet
	}
	if _, err := tx.Exec(
		`INSERT INTO classification_rules(action, description_contains, created_at) VALUES(?,?,?)`,
		action, snippetVal, time.Now().UTC().Format(time.RFC3339),
	); err != nil {
		return err
	}
	if err := applyRuleTx(tx, classRule{Action: action, Snippet: snippet}); err != nil {
		return err
	}
	return tx.Commit()
}

func applyRuleTx(tx *sql.Tx, rule classRule) error {
	uncat, err := uncategorizedIDQuery(tx)
	if err != nil {
		return err
	}
	rows, err := tx.Query(`SELECT id, action, COALESCE(description,''), amount_cents, COALESCE(user_expense,0), COALESCE(not_expense,0) FROM transactions`)
	if err != nil {
		return err
	}
	var ids []int64
	for rows.Next() {
		var id, amt int64
		var act, desc string
		var sticky, notExpense int
		if err := rows.Scan(&id, &act, &desc, &amt, &sticky, &notExpense); err != nil {
			rows.Close()
			return err
		}
		if sticky == 1 || notExpense == 1 || !eligibleForExpenseRule(act, desc, amt) || !rule.matches(act, desc) {
			continue
		}
		ids = append(ids, id)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return err
	}
	rows.Close()
	for _, id := range ids {
		if _, err := tx.Exec(
			`UPDATE transactions SET bucket = ?, user_expense = 1, category_id = COALESCE(category_id, ?) WHERE id = ?`,
			string(classify.Expense), uncat, id,
		); err != nil {
			return err
		}
	}
	return nil
}

func uncategorizedIDQuery(q interface {
	QueryRow(string, ...any) *sql.Row
}) (int64, error) {
	var id int64
	err := q.QueryRow(`SELECT id FROM expense_categories WHERE is_uncategorized=1 LIMIT 1`).Scan(&id)
	return id, err
}

func (s *Store) DeleteExpenseRule(id int64) error {
	res, err := s.db.Exec(`DELETE FROM classification_rules WHERE id = ?`, id)
	if err != nil {
		return err
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return fmt.Errorf("expense rule %d not found", id)
	}
	return nil
}

// CountTransactionAsExpense marks one eligible row as a sticky expense and does not create a rule.
func (s *Store) CountTransactionAsExpense(id int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback() }()
	var action, description string
	var amount int64
	var sticky, notExpense int
	err = tx.QueryRow(
		`SELECT action, COALESCE(description,''), amount_cents, COALESCE(user_expense,0), COALESCE(not_expense,0) FROM transactions WHERE id = ?`,
		id,
	).Scan(&action, &description, &amount, &sticky, &notExpense)
	if err == sql.ErrNoRows {
		return fmt.Errorf("transaction %d not found", id)
	}
	if err != nil {
		return err
	}
	if notExpense == 1 {
		return fmt.Errorf("this row was marked not an expense")
	}
	if !eligibleForExpenseRule(action, description, amount) {
		return fmt.Errorf("only outflows the built-in classifier leaves as other can be counted as expenses")
	}
	if sticky == 0 {
		uncat, err := uncategorizedIDQuery(tx)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(
			`UPDATE transactions SET bucket = ?, user_expense = 1, category_id = COALESCE(category_id, ?) WHERE id = ?`,
			string(classify.Expense), uncat, id,
		); err != nil {
			return err
		}
	}
	return tx.Commit()
}
