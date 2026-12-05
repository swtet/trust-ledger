package store

import (
	"database/sql"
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

func openTestStore(t *testing.T) (*Store, string) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "t.db")
	st, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	return st, path
}

func importJSON(t *testing.T, st *Store, name string, body []byte) {
	t.Helper()
	header, txns, err := importdata.ParseJSON(body)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.CommitImport(name, header, txns, "", nil, ""); err != nil {
		t.Fatal(err)
	}
}

func balanceCount(t *testing.T, st *Store, debtID int64) int {
	t.Helper()
	var n int
	if err := st.db.QueryRow(`SELECT COUNT(1) FROM debt_balances WHERE debt_id=?`, debtID).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func txnFlags(t *testing.T, st *Store, id int64) (bucket string, sticky int, catID int64) {
	t.Helper()
	var cat sql.NullInt64
	if err := st.db.QueryRow(`SELECT bucket, user_expense, category_id FROM transactions WHERE id=?`, id).Scan(&bucket, &sticky, &cat); err != nil {
		t.Fatal(err)
	}
	if cat.Valid {
		catID = cat.Int64
	}
	return bucket, sticky, catID
}

func TestActiveDebtTotalIncludesFutureAndSkipsPaidOff(t *testing.T) {
	st, _ := openTestStore(t)
	defer st.Close()

	active, err := st.CreateDebt("Card", 10_000, 5_000, "2026-12-01", "", "")
	if err != nil {
		t.Fatal(err)
	}
	if err := st.AddDebtBalance(active.ID, 8_000, "2099-01-01"); err != nil {
		t.Fatal(err)
	}
	paid, err := st.CreateDebt("Old loan", 2_000, 2_000, "2026-01-01", "", "")
	if err != nil {
		t.Fatal(err)
	}
	if err := st.MarkDebtPaidOff(paid.ID, "2026-06-01"); err != nil {
		t.Fatal(err)
	}
	total, err := st.CurrentDebtOutstandingCents()
	if err != nil {
		t.Fatal(err)
	}
	if total != 8_000 {
		t.Fatalf("active total=%d want 8000 (future as-of included, paid-off excluded)", total)
	}
	_, asOfTotal, err := st.DebtsAsOf("2026-12-05")
	if err != nil {
		t.Fatal(err)
	}
	if asOfTotal != 5_000 {
		t.Fatalf("DebtsAsOf=%d want 5000 (future balance excluded; paid-off has 0 on 2026-06-01)", asOfTotal)
	}
}

func TestMarkPaidOffAfterFutureBalanceShowsZero(t *testing.T) {
	st, _ := openTestStore(t)
	defer st.Close()
	d, err := st.CreateDebt("Card", 10_000, 5_000, "2026-12-01", "", "")
	if err != nil {
		t.Fatal(err)
	}
	if err := st.AddDebtBalance(d.ID, 9_000, "2099-06-01"); err != nil {
		t.Fatal(err)
	}
	if err := st.MarkDebtPaidOff(d.ID, "2026-12-05"); err != nil {
		t.Fatal(err)
	}
	got := mustListDebts(t, st)[0]
	if got.OutstandingCents != 0 || got.Status != "paid_off" {
		t.Fatalf("after paid off: %+v", got)
	}
	if got.OutstandingAsOf != "2099-06-01" {
		t.Fatalf("as-of=%s want the later future date", got.OutstandingAsOf)
	}
}

func TestUpdateDebtNotesAndSameAmountInsertNoBalance(t *testing.T) {
	st, _ := openTestStore(t)
	defer st.Close()
	d, err := st.CreateDebt("Card", 10_000, 5_000, "2026-12-01", "", "start")
	if err != nil {
		t.Fatal(err)
	}
	before := balanceCount(t, st, d.ID)
	if _, err := st.UpdateDebt(d.ID, "note only", "", ""); err != nil {
		t.Fatal(err)
	}
	if _, err := st.UpdateDebt(d.ID, "same amount", "$50.00", "2026-12-20"); err != nil {
		t.Fatal(err)
	}
	if got := balanceCount(t, st, d.ID); got != before {
		t.Fatalf("balances=%d want %d", got, before)
	}
	listed := mustListDebts(t, st)[0]
	if listed.Notes != "same amount" || listed.OutstandingCents != 5_000 {
		t.Fatalf("debt=%+v", listed)
	}
	if _, err := st.UpdateDebt(d.ID, "lower", "$40.00", "2026-12-20"); err != nil {
		t.Fatal(err)
	}
	if got := balanceCount(t, st, d.ID); got != before+1 {
		t.Fatalf("balances=%d want %d", got, before+1)
	}
	paid, err := st.CreateDebt("Done", 100, 100, "2026-01-01", "", "")
	if err != nil {
		t.Fatal(err)
	}
	if err := st.MarkDebtPaidOff(paid.ID, "2026-02-01"); err != nil {
		t.Fatal(err)
	}
	n := balanceCount(t, st, paid.ID)
	if _, err := st.UpdateDebt(paid.ID, "closed note", "", ""); err != nil {
		t.Fatal(err)
	}
	if balanceCount(t, st, paid.ID) != n {
		t.Fatal("paid-off notes update inserted a balance")
	}
	if _, err := st.UpdateDebt(paid.ID, "nope", "$1.00", "2026-03-01"); err == nil {
		t.Fatal("expected paid-off outstanding change to be rejected")
	}
}

func TestExpenseRuleValidation(t *testing.T) {
	st, _ := openTestStore(t)
	defer st.Close()
	if err := st.CreateExpenseRule("Funds Paid", ""); err == nil {
		t.Fatal("expected action-only Funds Paid to be rejected")
	}
	if err := st.CreateExpenseRule("Journal", ""); err == nil {
		t.Fatal("expected non-other action to be rejected")
	}
	if err := st.CreateExpenseRule("Cash Dividend", ""); err == nil {
		t.Fatal("expected income action to be rejected")
	}
	if err := st.CreateExpenseRule("Funds Paid", "ab"); err == nil {
		t.Fatal("expected short snippet to be rejected")
	}
	if err := st.CreateExpenseRule("Visa Purchase", ""); err != nil {
		t.Fatal(err)
	}
	if err := st.CreateExpenseRule("Visa Purchase", ""); err == nil {
		t.Fatal("expected duplicate action-only rule to be rejected")
	}
	if err := st.CreateExpenseRule("Funds Paid", "Visa"); err != nil {
		t.Fatal(err)
	}
	if err := st.CreateExpenseRule("Funds Paid", "VISA"); err == nil {
		t.Fatal("expected case-insensitive duplicate snippet to be rejected")
	}
}

func TestVisaRuleOnImportAndStickyAfterRemoval(t *testing.T) {
	st, path := openTestStore(t)
	defer func() { _ = st.Close() }()

	if err := st.CreateExpenseRule("Visa Purchase", ""); err != nil {
		t.Fatal(err)
	}
	importJSON(t, st, "visa.json", []byte(`{
	  "FromDate": "11/01/2026",
	  "ToDate": "11/30/2026",
	  "TotalTransactionsAmount": "-$12.97",
	  "BrokerageTransactions": [
	    {
	      "Date": "11/19/2026 as of 11/16/2026",
	      "Action": "Visa Purchase",
	      "Symbol": "",
	      "Description": "FOREFRONT DERMATOLOGY 920-4820670 WI",
	      "Quantity": "",
	      "Price": "",
	      "Fees & Comm": "",
	      "Amount": "-$22.97",
	      "AcctgRuleCd": "1"
	    },
	    {
	      "Date": "11/20/2026",
	      "Action": "Visa Purchase",
	      "Symbol": "",
	      "Description": "REFUND",
	      "Quantity": "",
	      "Price": "",
	      "Fees & Comm": "",
	      "Amount": "$10.00",
	      "AcctgRuleCd": "1"
	    }
	  ]
	}`))
	rows, err := st.ListTransactions("", "", "all")
	if err != nil {
		t.Fatal(err)
	}
	var charge, refund *Transaction
	for i := range rows {
		if rows[i].AmountCents < 0 {
			charge = &rows[i]
		} else {
			refund = &rows[i]
		}
	}
	if charge == nil || refund == nil {
		t.Fatalf("rows=%+v", rows)
	}
	if !charge.CanCountAsExpense && charge.Bucket != "expense" {
		t.Fatalf("charge=%+v", charge)
	}
	bucket, sticky, cat := txnFlags(t, st, charge.ID)
	if bucket != "expense" || sticky != 1 || cat == 0 {
		t.Fatalf("charge bucket=%s sticky=%d cat=%d", bucket, sticky, cat)
	}
	if charge.CategoryName != "Uncategorized" {
		t.Fatalf("category=%q", charge.CategoryName)
	}
	if refund.Bucket != "other" || refund.CanCountAsExpense {
		t.Fatalf("positive visa should stay other: %+v", refund)
	}
	rb, rs, _ := txnFlags(t, st, refund.ID)
	if rb != "other" || rs != 0 {
		t.Fatalf("refund sticky bucket=%s sticky=%d", rb, rs)
	}

	rules, err := st.ListExpenseRules()
	if err != nil {
		t.Fatal(err)
	}
	var ruleID int64
	for _, r := range rules {
		if !r.BuiltIn && r.Action == "Visa Purchase" {
			ruleID = r.ID
		}
	}
	if ruleID == 0 {
		t.Fatal("missing visa rule")
	}
	if err := st.DeleteExpenseRule(ruleID); err != nil {
		t.Fatal(err)
	}
	if err := st.Close(); err != nil {
		t.Fatal(err)
	}
	st, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	reloaded, err := st.ListTransactions("", "", "expense")
	if err != nil {
		t.Fatal(err)
	}
	if len(reloaded) != 1 || reloaded[0].ID != charge.ID {
		t.Fatalf("sticky after reopen=%+v", reloaded)
	}
	importJSON(t, st, "visa2.json", []byte(`{
	  "FromDate": "12/01/2026",
	  "ToDate": "12/31/2026",
	  "TotalTransactionsAmount": "-$5.00",
	  "BrokerageTransactions": [
	    {
	      "Date": "12/02/2026",
	      "Action": "Visa Purchase",
	      "Symbol": "",
	      "Description": "LATER CHARGE",
	      "Quantity": "",
	      "Price": "",
	      "Fees & Comm": "",
	      "Amount": "-$5.00",
	      "AcctgRuleCd": "1"
	    }
	  ]
	}`))
	later, err := st.ListTransactions("2026-12-01", "2026-12-31", "all")
	if err != nil {
		t.Fatal(err)
	}
	if len(later) != 1 || later[0].Bucket != "other" || !later[0].CanCountAsExpense {
		t.Fatalf("new import after rule removal=%+v", later)
	}
	_, laterSticky, _ := txnFlags(t, st, later[0].ID)
	if laterSticky != 0 {
		t.Fatal("new import became sticky")
	}
}

func TestSnippetRuleSkipsSchwabCheckAndResetClearsRules(t *testing.T) {
	st, _ := openTestStore(t)
	defer st.Close()
	if err := st.CreateExpenseRule("Funds Paid", "visa"); err != nil {
		t.Fatal(err)
	}
	importJSON(t, st, "paid.json", []byte(`{
	  "FromDate": "02/01/2026",
	  "ToDate": "02/28/2026",
	  "TotalTransactionsAmount": "-$140.00",
	  "BrokerageTransactions": [
	    {
	      "Date": "02/10/2026",
	      "Action": "Funds Paid",
	      "Symbol": "",
	      "Description": "SCHWAB ONE CHECK 123456",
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
	      "Description": "VISA debit card",
	      "Quantity": "",
	      "Price": "",
	      "Fees & Comm": "",
	      "Amount": "-$40.00",
	      "AcctgRuleCd": "1"
	    }
	  ]
	}`))
	rows, err := st.ListTransactions("", "", "all")
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range rows {
		bucket, sticky, _ := txnFlags(t, st, r.ID)
		if r.Description == "SCHWAB ONE CHECK 123456" {
			if bucket != "expense" || sticky != 0 {
				t.Fatalf("check should be built-in non-sticky: bucket=%s sticky=%d", bucket, sticky)
			}
		}
		if r.Description == "VISA debit card" {
			if bucket != "expense" || sticky != 1 || r.CategoryName != "Uncategorized" {
				t.Fatalf("snippet row=%+v sticky=%d", r, sticky)
			}
		}
	}
	if err := st.ResetAll(); err != nil {
		t.Fatal(err)
	}
	rules, err := st.ListExpenseRules()
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range rules {
		if !r.BuiltIn {
			t.Fatalf("rule survived reset: %+v", r)
		}
	}
	var n int
	if err := st.db.QueryRow(`SELECT COUNT(1) FROM transactions`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 0 {
		t.Fatalf("transactions after reset=%d", n)
	}
}

func TestCountOneTransactionDoesNotCreateRule(t *testing.T) {
	st, path := openTestStore(t)
	defer func() { _ = st.Close() }()
	importJSON(t, st, "one.json", []byte(`{
	  "FromDate": "11/01/2026",
	  "ToDate": "11/30/2026",
	  "TotalTransactionsAmount": "-$22.97",
	  "BrokerageTransactions": [
	    {
	      "Date": "11/19/2026 as of 11/16/2026",
	      "Action": "Visa Purchase",
	      "Symbol": "",
	      "Description": "FOREFRONT DERMATOLOGY 920-4820670 WI",
	      "Quantity": "",
	      "Price": "",
	      "Fees & Comm": "",
	      "Amount": "-$22.97",
	      "AcctgRuleCd": "1"
	    }
	  ]
	}`))
	rows, err := st.ListTransactions("", "", "all")
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 1 || !rows[0].CanCountAsExpense {
		t.Fatalf("eligible row=%+v", rows)
	}
	if rows[0].DescriptionSensitive {
		t.Fatal("Visa Purchase is not description-sensitive")
	}
	if err := st.CountTransactionAsExpense(rows[0].ID); err != nil {
		t.Fatal(err)
	}
	rules, err := st.ListExpenseRules()
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range rules {
		if !r.BuiltIn {
			t.Fatal("per-row count created a rule")
		}
	}
	if err := st.Close(); err != nil {
		t.Fatal(err)
	}
	st, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	again, err := st.ListTransactions("", "", "all")
	if err != nil {
		t.Fatal(err)
	}
	if len(again) != 1 || again[0].Bucket != "expense" || again[0].CanCountAsExpense {
		t.Fatalf("after reopen=%+v", again)
	}
}
