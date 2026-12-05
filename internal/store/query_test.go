package store

import (
	"strings"
	"testing"

	"trustledger/internal/importdata"
)

func TestActivityFiltersAttentionAndDismiss(t *testing.T) {
	st, _ := openTestStore(t)
	defer st.Close()
	importJSON(t, st, "mix.json", []byte(`{
	  "FromDate": "01/01/2026",
	  "ToDate": "12/31/2026",
	  "TotalTransactionsAmount": "-$30.00",
	  "BrokerageTransactions": [
	    {"Date":"03/01/2026","Action":"Visa Purchase","Symbol":"","Description":"FOREFRONT DERMATOLOGY","Quantity":"","Price":"","Fees & Comm":"","Amount":"-$22.97","AcctgRuleCd":"1"},
	    {"Date":"03/02/2026","Action":"Visa Purchase","Symbol":"","Description":"REFUND","Quantity":"","Price":"","Fees & Comm":"","Amount":"$10.00","AcctgRuleCd":"1"},
	    {"Date":"03/03/2026","Action":"Auto S1 Credit","Symbol":"","Description":"credit","Quantity":"","Price":"","Fees & Comm":"","Amount":"$5.00","AcctgRuleCd":"1"},
	    {"Date":"03/04/2026","Action":"Cash Dividend","Symbol":"","Description":"ACME","Quantity":"","Price":"","Fees & Comm":"","Amount":"$20.00","AcctgRuleCd":"1"},
	    {"Date":"03/05/2026","Action":"Funds Paid","Symbol":"","Description":"SCHWAB ONE CHECK 9","Quantity":"","Price":"","Fees & Comm":"","Amount":"-$42.03","AcctgRuleCd":"1"}
	  ]
	}`))
	page, err := st.QueryTransactions(TransactionFilter{View: "attention", From: "2026-01-01", To: "2026-01-31", HiddenBuckets: []string{"other"}, CategoryID: 1})
	if err != nil {
		t.Fatal(err)
	}
	if len(page.Rows) != 2 {
		t.Fatalf("attention rows=%d want charge + uncategorized check (dates and hidden types ignored)", len(page.Rows))
	}
	n, err := st.CountOutliers()
	if err != nil || n != len(page.Rows) {
		t.Fatalf("count=%d rows=%d err=%v", n, len(page.Rows), err)
	}
	var chargeID int64
	for _, r := range page.Rows {
		if r.AmountCents > 0 {
			t.Fatalf("positive row in attention: %+v", r)
		}
		if r.Action == "Visa Purchase" {
			chargeID = r.ID
			if r.OutlierKind != "not_counted" || !r.CanCountAsExpense {
				t.Fatalf("charge=%+v", r)
			}
		}
	}
	if err := st.SetNotExpense(chargeID, true); err != nil {
		t.Fatal(err)
	}
	if err := st.CreateExpenseRule("Visa Purchase", ""); err != nil {
		t.Fatal(err)
	}
	dismissed, err := st.ListTransactions("", "", "all")
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range dismissed {
		if r.ID == chargeID {
			if r.Bucket != "other" || !r.NotExpense || r.CanCountAsExpense {
				t.Fatalf("dismissed should stay other: %+v", r)
			}
		}
	}
	if err := st.CountTransactionAsExpense(chargeID); err == nil {
		t.Fatal("expected per-row count to reject a dismissed row")
	}
	if err := st.SetNotExpense(chargeID, false); err != nil {
		t.Fatal(err)
	}
	again, err := st.QueryTransactions(TransactionFilter{View: "attention", Search: "dermatology"})
	if err != nil {
		t.Fatal(err)
	}
	if len(again.Rows) != 1 || !strings.Contains(strings.ToLower(again.Rows[0].Description), "dermatology") {
		t.Fatalf("search=%+v", again.Rows)
	}
	pct, err := st.QueryTransactions(TransactionFilter{View: "all", Search: "100%"})
	if err != nil {
		t.Fatal(err)
	}
	if len(pct.Rows) != 0 {
		t.Fatalf("percent should be literal, got %+v", pct.Rows)
	}
	groups, err := st.UncountedByAction(0)
	if err != nil {
		t.Fatal(err)
	}
	if len(groups) != 1 || groups[0].Action != "Visa Purchase" || groups[0].Count != 1 || groups[0].DescriptionSensitive {
		t.Fatalf("groups=%+v", groups)
	}
}

func TestHiddenBucketsAndReset(t *testing.T) {
	st, _ := openTestStore(t)
	defer st.Close()
	if err := st.SetActivityHiddenBuckets([]string{"income", "nope"}); err == nil {
		t.Fatal("expected unknown type to be rejected")
	}
	if err := st.SetActivityHiddenBuckets([]string{"income", "inflow", "transfer", "buy", "expense", "other"}); err == nil {
		t.Fatal("expected hiding every type to be rejected")
	}
	if err := st.SetActivityHiddenBuckets([]string{"income", "buy"}); err != nil {
		t.Fatal(err)
	}
	got, err := st.ActivityHiddenBuckets()
	if err != nil {
		t.Fatal(err)
	}
	if strings.Join(got, ",") != "income,buy" {
		t.Fatalf("hidden=%v", got)
	}
	if err := st.ResetAll(); err != nil {
		t.Fatal(err)
	}
	got, err = st.ActivityHiddenBuckets()
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 0 {
		t.Fatalf("hidden after reset=%v", got)
	}
}

func TestImportNeedsAttentionCount(t *testing.T) {
	st, _ := openTestStore(t)
	defer st.Close()
	header, txns, err := importdata.ParseJSON([]byte(`{
	  "FromDate": "03/01/2026",
	  "ToDate": "03/31/2026",
	  "TotalTransactionsAmount": "-$22.97",
	  "BrokerageTransactions": [
	    {"Date":"03/01/2026","Action":"Visa Purchase","Symbol":"","Description":"CLINIC","Quantity":"","Price":"","Fees & Comm":"","Amount":"-$22.97","AcctgRuleCd":"1"}
	  ]
	}`))
	if err != nil {
		t.Fatal(err)
	}
	batch, err := st.CommitImport("one.json", header, txns, "", nil, "")
	if err != nil {
		t.Fatal(err)
	}
	if batch.NeedsAttention != 1 || batch.Inserted != 1 {
		t.Fatalf("batch=%+v", batch)
	}
	listed, err := st.ListImports()
	if err != nil {
		t.Fatal(err)
	}
	if len(listed) != 1 || listed[0].NeedsAttention != 0 {
		t.Fatalf("list should not compute needsAttention: %+v", listed)
	}
}
