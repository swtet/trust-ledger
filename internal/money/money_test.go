package money

import "testing"

func TestParseFormat(t *testing.T) {
	cases := []struct {
		in   string
		want Cents
	}{
		{"$68.95", 6895},
		{"-$2,004.13", -200413},
		{"$0.34", 34},
		{"", 0},
		{"$92.315", 9231}, // truncate to cents
	}
	for _, tc := range cases {
		got, err := Parse(tc.in)
		if err != nil {
			t.Fatalf("Parse(%q): %v", tc.in, err)
		}
		if got != tc.want {
			t.Fatalf("Parse(%q)=%d want %d", tc.in, got, tc.want)
		}
	}
	if Format(6895) != "$68.95" {
		t.Fatalf("Format: %s", Format(6895))
	}
	if Format(-200413) != "-$2,004.13" {
		t.Fatalf("Format neg: %s", Format(-200413))
	}
}
