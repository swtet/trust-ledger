package classify

import "testing"

func TestClassifyFundsReceivedVsAutoS1Credit(t *testing.T) {
	if got := Classify("Funds Received", ""); got != Inflow {
		t.Fatalf("Funds Received: got %q want %q", got, Inflow)
	}
	if got := Classify("Auto S1 Credit", ""); got != Other {
		t.Fatalf("Auto S1 Credit: got %q want %q", got, Other)
	}
	if got := Classify("Cash Dividend", "ACME CORP"); got != Income {
		t.Fatalf("Cash Dividend: got %q want %q", got, Income)
	}
}

func TestClassifySchwabOneChecks(t *testing.T) {
	cases := []struct {
		desc string
		want Bucket
	}{
		{"SCHWAB ONE CHECK 123456", Expense},
		{"schwab one check 441122", Expense},
		{"  SCHWAB  ONE   CHECK   99  ", Expense},
		{"Bill pay SCHWAB ONE CHECK 000111 extra", Expense},
		{"SCHWAB ONE CHECKING 12", Other}, // "checking" is not "check" + digits as required token
		{"WIRE TO BANK", Other},
		{"", Other},
	}
	for _, tc := range cases {
		got := Classify(ActionFundsPaid, tc.desc)
		if got != tc.want {
			t.Fatalf("Funds Paid %q: got %q want %q", tc.desc, got, tc.want)
		}
	}
	if Classify("Funds Paid", "SCHWAB ONE CHECKING 88") != Other {
		t.Fatal("CHECKING should not match check pattern")
	}
	if IsUnrecognizedFundsPaid(ActionFundsPaid, "WIRE OUT") != true {
		t.Fatal("wire should be unrecognized Funds Paid")
	}
	if IsUnrecognizedFundsPaid(ActionFundsPaid, "SCHWAB ONE CHECK 1") {
		t.Fatal("check should not be unrecognized")
	}
}
