package store

import (
	"path/filepath"
	"testing"

	"trustledger/internal/importdata"
)

func TestSchwabCheckExpenseCategoriesDebtsAndQuarter(t *testing.T) {
	dir := t.TempDir()
	st, err := Open(filepath.Join(dir, "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	cats, err := st.ListCategories()
	if err != nil {
		t.Fatal(err)
	}
	if len(cats) < 6 {
		t.Fatalf("seeded categories=%d", len(cats))
	}
	var uncat, insurance int64
	for _, c := range cats {
		if c.Uncategorized {
			uncat = c.ID
		}
		if c.Name == "Insurance" {
			insurance = c.ID
		}
	}
	if uncat == 0 || insurance == 0 {
		t.Fatal("missing Uncategorized or Insurance")
	}

	json := []byte(`{
  "FromDate": "01/01/2026",
  "ToDate": "03/31/2026",
  "TotalTransactionsAmount": "-$150.00",
  "TotalFeesAndCommAmount": "$0.00",
  "BrokerageTransactions": [
    {
      "Date": "02/10/2026",
      "Action": "Funds Paid",
      "Symbol": "",
      "Description": "SCHWAB  ONE  CHECK  441122",
      "Quantity": "",
      "Price": "",
      "Fees & Comm": "",
      "Amount": "-$100.00",
      "AcctgRuleCd": "1"
    },
    {
      "Date": "02/11/2026",
      "Action": "Funds Paid",
      "Symbol": "",
      "Description": "WIRE TO VENDOR",
      "Quantity": "",
      "Price": "",
      "Fees & Comm": "",
      "Amount": "-$50.00",
      "AcctgRuleCd": "1"
    }
  ]
}`)
	header, txns, err := importdata.ParseJSON(json)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.CommitImport("checks.json", header, txns, "2026-03-31", int64Ptr(100_000_00), ""); err != nil {
		t.Fatal(err)
	}

	rows, err := st.ListTransactions("2026-01-01", "2026-03-31", "all")
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 2 {
		t.Fatalf("rows=%d", len(rows))
	}
	var check, wire *Transaction
	for i := range rows {
		if rows[i].Description == "SCHWAB  ONE  CHECK  441122" {
			check = &rows[i]
		}
		if rows[i].Description == "WIRE TO VENDOR" {
			wire = &rows[i]
		}
	}
	if check == nil || check.Bucket != "expense" {
		t.Fatalf("check bucket=%v", check)
	}
	if check.CategoryID != uncat || check.OutlierKind != "uncategorized" {
		t.Fatalf("check category=%d outlier=%s", check.CategoryID, check.OutlierKind)
	}
	if wire == nil || wire.Bucket != "other" || wire.OutlierKind != "unrecognized_funds_paid" {
		t.Fatalf("wire bucket=%v outlier=%s", wire.Bucket, wire.OutlierKind)
	}

	nOut, err := st.CountOutliers()
	if err != nil || nOut != 2 {
		t.Fatalf("outliers=%d err=%v", nOut, err)
	}

	if err := st.UpdateTransaction(check.ID, insurance, "Homeowners policy"); err != nil {
		t.Fatal(err)
	}
	if err := st.UpdateTransaction(wire.ID, 0, "not a check"); err != nil {
		t.Fatal(err)
	}

	nOut, _ = st.CountOutliers()
	if nOut != 1 {
		t.Fatalf("outliers after categorize=%d want 1 (wire only)", nOut)
	}

	if err := st.RenameCategory(insurance, "Insurance premiums"); err != nil {
		t.Fatal(err)
	}
	created, err := st.CreateCategory("Medical")
	if err != nil {
		t.Fatal(err)
	}
	if err := st.DeleteCategory(created.ID); err != nil {
		t.Fatal(err)
	}
	if err := st.DeleteCategory(uncat); err == nil {
		t.Fatal("expected error deleting Uncategorized")
	}

	if _, err := st.CreateDebt("Credit line", 60_000_00, 60_000_00, "2026-01-15", "2026-12-31", "incurred"); err != nil {
		t.Fatal(err)
	}
	debts := mustListDebts(t, st)
	if err := st.AddDebtBalance(debts[0].ID, 40_000_00, "2026-04-15"); err != nil {
		t.Fatal(err)
	}

	q1, err := st.PeriodTotals("2026-01-01", "2026-03-31")
	if err != nil {
		t.Fatal(err)
	}
	if q1.ExpenseCents != 100_00 {
		t.Fatalf("Q1 expenses=%d want 10000 (check only)", q1.ExpenseCents)
	}
	if q1.DebtOutstandingCents != 60_000_00 {
		t.Fatalf("Q1 debts=%d want 6000000 (ignore April update)", q1.DebtOutstandingCents)
	}
	if !q1.HasBalance || q1.BalanceCents != 100_000_00 {
		t.Fatalf("Q1 balance=%d has=%v", q1.BalanceCents, q1.HasBalance)
	}
	if q1.NetAvailableCents != 40_000_00 {
		t.Fatalf("net=%d want 4000000", q1.NetAvailableCents)
	}
	foundIns := false
	for _, c := range q1.ExpenseByCategory {
		if c.Name == "Insurance premiums" && c.Cents == 100_00 {
			foundIns = true
		}
	}
	if !foundIns {
		t.Fatalf("category rollup=%+v", q1.ExpenseByCategory)
	}

	q2, err := st.PeriodTotals("2026-04-01", "2026-06-30")
	if err != nil {
		t.Fatal(err)
	}
	if q2.DebtOutstandingCents != 40_000_00 {
		t.Fatalf("Q2 debts=%d want 4000000", q2.DebtOutstandingCents)
	}

	outliers, err := st.ListTransactions("2026-01-01", "2026-12-31", "outliers")
	if err != nil {
		t.Fatal(err)
	}
	if len(outliers) != 1 || outliers[0].OutlierKind != "unrecognized_funds_paid" {
		t.Fatalf("outlier filter=%+v", outliers)
	}

	loaded, err := st.ListTransactions("2026-01-01", "2026-03-31", "expense")
	if err != nil {
		t.Fatal(err)
	}
	if len(loaded) != 1 || loaded[0].Note != "Homeowners policy" {
		t.Fatalf("note=%q", loaded[0].Note)
	}
}

func mustListDebts(t *testing.T, st *Store) []Debt {
	t.Helper()
	d, err := st.ListDebts()
	if err != nil {
		t.Fatal(err)
	}
	if len(d) == 0 {
		t.Fatal("no debts")
	}
	return d
}
