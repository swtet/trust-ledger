package classify

import "testing"

func TestDescriptionSensitiveAndBuiltInExpenseTypes(t *testing.T) {
	if !DescriptionSensitive(ActionFundsPaid) {
		t.Fatal("Funds Paid is description-sensitive")
	}
	for _, action := range []string{"Visa Purchase", "Auto S1 Debit", "Advisor Fee", "Journal", "Cash Dividend"} {
		if DescriptionSensitive(action) {
			t.Fatalf("%s should not be description-sensitive", action)
		}
	}
	labels := BuiltInExpenseTypes()
	if len(labels) != 3 {
		t.Fatalf("built-in labels=%v", labels)
	}
	checks := []struct {
		action, desc string
	}{
		{"Auto S1 Debit", ""},
		{"Advisor Fee", "quarterly fee"},
		{ActionFundsPaid, "SCHWAB ONE CHECK 100"},
	}
	if len(checks) != len(labels) {
		t.Fatal("label count drifted from built-in checks")
	}
	for _, c := range checks {
		if got := Classify(c.action, c.desc); got != Expense {
			t.Fatalf("%s %q: got %q want expense", c.action, c.desc, got)
		}
	}
}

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
