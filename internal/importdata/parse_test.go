package importdata

import (
	"os"
	"path/filepath"
	"testing"
)

func TestParseSample(t *testing.T) {
	p := filepath.Join("..", "..", "examples", "sample-brokerage-transactions.json")
	data, err := os.ReadFile(p)
	if err != nil {
		t.Fatal(err)
	}
	header, txns, err := ParseJSON(data)
	if err != nil {
		t.Fatal(err)
	}
	if len(txns) == 0 {
		t.Fatal("expected rows")
	}
	if header.FromDate == "" || header.ToDate == "" {
		t.Fatal("missing header dates")
	}
	seen := map[string]bool{}
	for _, txn := range txns {
		if txn.Fingerprint == "" {
			t.Fatal("empty fingerprint")
		}
		if seen[txn.Fingerprint] {
			t.Fatalf("duplicate fingerprint in fixture: %s", txn.Fingerprint)
		}
		seen[txn.Fingerprint] = true
	}
	// as-of row present
	foundAsOf := false
	for _, txn := range txns {
		if txn.AsOfDate != nil {
			foundAsOf = true
			break
		}
	}
	if !foundAsOf {
		t.Fatal("expected an as-of date row in sample")
	}
}
