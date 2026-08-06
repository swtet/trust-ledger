package classify

import "testing"

func TestClassifyFundsReceivedVsAutoS1Credit(t *testing.T) {
	if got := Classify("Funds Received"); got != Inflow {
		t.Fatalf("Funds Received: got %q want %q", got, Inflow)
	}
	if got := Classify("Auto S1 Credit"); got != Other {
		t.Fatalf("Auto S1 Credit: got %q want %q", got, Other)
	}
	if got := Classify("Cash Dividend"); got != Income {
		t.Fatalf("Cash Dividend: got %q want %q", got, Income)
	}
}
