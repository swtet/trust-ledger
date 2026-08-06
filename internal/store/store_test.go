package store

import (
	"os"
	"path/filepath"
	"testing"

	"trustledger/internal/importdata"
)

func TestImportDedupeAndReport(t *testing.T) {
	dir := t.TempDir()
	st, err := Open(filepath.Join(dir, "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	data, err := os.ReadFile(filepath.Join("..", "..", "examples", "sample-brokerage-transactions.json"))
	if err != nil {
		t.Fatal(err)
	}
	header, txns, err := importdata.ParseJSON(data)
	if err != nil {
		t.Fatal(err)
	}
	b1, err := st.CommitImport("sample.json", header, txns, "2026-08-06", int64Ptr(1_000_000_00), "seed")
	if err != nil {
		t.Fatal(err)
	}
	if b1.Inserted != len(txns) || b1.Skipped != 0 {
		t.Fatalf("first import inserted=%d skipped=%d want inserted=%d", b1.Inserted, b1.Skipped, len(txns))
	}
	b2, err := st.CommitImport("sample.json", header, txns, "", nil, "")
	if err != nil {
		t.Fatal(err)
	}
	if b2.Inserted != 0 || b2.Skipped != len(txns) {
		t.Fatalf("second import inserted=%d skipped=%d", b2.Inserted, b2.Skipped)
	}

	// Overlap fixture: re-import half only (all duplicates)
	half := txns[:len(txns)/2]
	b3, err := st.CommitImport("overlap.json", header, half, "", nil, "")
	if err != nil {
		t.Fatal(err)
	}
	if b3.Inserted != 0 {
		t.Fatalf("overlap expected 0 inserted, got %d", b3.Inserted)
	}

	totals, err := st.PeriodTotals("2026-01-01", "2026-12-31")
	if err != nil {
		t.Fatal(err)
	}
	if totals.IncomeCents <= 0 {
		t.Fatalf("expected income, got %d", totals.IncomeCents)
	}
	if totals.ExpenseCents <= 0 {
		t.Fatalf("expected expenses, got %d", totals.ExpenseCents)
	}
	if totals.TransferCents <= 0 {
		t.Fatalf("expected transfers, got %d", totals.TransferCents)
	}
	if totals.TotalExpenseCents != totals.ExpenseCents+totals.TransferCents {
		t.Fatalf("total expenses %d != expense %d + transfer %d",
			totals.TotalExpenseCents, totals.ExpenseCents, totals.TransferCents)
	}
	rep, err := st.SaveReport("YTD", "year", "2026-01-01", "2026-12-31", totals, nil)
	if err != nil {
		t.Fatal(err)
	}
	got, err := st.GetSavedReport(rep.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Income != totals.Income || got.Expenses != totals.TotalExpenses {
		t.Fatalf("saved snapshot mismatch: income %q/%q expenses %q/%q",
			got.Income, totals.Income, got.Expenses, totals.TotalExpenses)
	}
}

func TestUndoLastImportAndReset(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "t.db")
	st, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()

	data, err := os.ReadFile(filepath.Join("..", "..", "examples", "sample-brokerage-transactions.json"))
	if err != nil {
		t.Fatal(err)
	}
	header, txns, err := importdata.ParseJSON(data)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := st.CommitImport("a.json", header, txns[:5], "", nil, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := st.CommitImport("b.json", header, txns[5:10], "", nil, ""); err != nil {
		t.Fatal(err)
	}
	n, _ := st.CountTransactions()
	if n != 10 {
		t.Fatalf("want 10 txns, got %d", n)
	}
	latest, err := st.LatestImport()
	if err != nil || latest == nil {
		t.Fatalf("latest: %v %#v", err, latest)
	}
	if latest.Filename != "b.json" {
		t.Fatalf("latest filename %s", latest.Filename)
	}
	if err := st.UndoImport(latest.ID); err != nil {
		t.Fatal(err)
	}
	n, _ = st.CountTransactions()
	if n != 5 {
		t.Fatalf("after undo want 5, got %d", n)
	}
	// re-import b rows should work
	if _, err := st.CommitImport("b.json", header, txns[5:10], "", nil, ""); err != nil {
		t.Fatal(err)
	}
	n, _ = st.CountTransactions()
	if n != 10 {
		t.Fatalf("after re-import want 10, got %d", n)
	}
	if _, err := st.SaveReport("t", "custom", "2026-01-01", "2026-12-31", &PeriodTotals{Income: "$1", Expenses: "$1"}, nil); err != nil {
		t.Fatal(err)
	}
	if err := st.ResetAll(); err != nil {
		t.Fatal(err)
	}
	n, _ = st.CountTransactions()
	if n != 0 {
		t.Fatalf("after reset want 0 txns, got %d", n)
	}
	imps, _ := st.ListImports()
	if len(imps) != 0 {
		t.Fatalf("after reset want 0 imports")
	}
	reps, _ := st.ListSavedReports()
	if len(reps) != 0 {
		t.Fatalf("after reset want 0 reports")
	}
	name, _ := st.TrustName()
	if name != "Living Trust" {
		t.Fatalf("trust name %q", name)
	}
}

func int64Ptr(v int64) *int64 { return &v }
