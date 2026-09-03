package period

import (
	"testing"
	"time"
)

func TestCalendarQuarter(t *testing.T) {
	from, to, err := CalendarQuarter(2026, 1)
	if err != nil {
		t.Fatal(err)
	}
	if from != "2026-01-01" || to != "2026-03-31" {
		t.Fatalf("Q1 got %s → %s", from, to)
	}
	from, to, err = CalendarQuarter(2026, 2)
	if err != nil {
		t.Fatal(err)
	}
	if from != "2026-04-01" || to != "2026-06-30" {
		t.Fatalf("Q2 got %s → %s", from, to)
	}
	from, to, err = CalendarQuarter(2026, 4)
	if err != nil {
		t.Fatal(err)
	}
	if from != "2026-10-01" || to != "2026-12-31" {
		t.Fatalf("Q4 got %s → %s", from, to)
	}
	if _, _, err := CalendarQuarter(2026, 5); err == nil {
		t.Fatal("expected error for Q5")
	}
}

func TestCurrentAndPreviousQuarter(t *testing.T) {
	tm := time.Date(2026, 5, 15, 0, 0, 0, 0, time.UTC)
	from, to, y, q, err := CurrentQuarter(tm)
	if err != nil {
		t.Fatal(err)
	}
	if y != 2026 || q != 2 || from != "2026-04-01" || to != "2026-06-30" {
		t.Fatalf("current %d Q%d %s → %s", y, q, from, to)
	}
	from, to, y, q, err = PreviousQuarter(tm)
	if err != nil {
		t.Fatal(err)
	}
	if y != 2026 || q != 1 || from != "2026-01-01" || to != "2026-03-31" {
		t.Fatalf("previous %d Q%d %s → %s", y, q, from, to)
	}
	tm = time.Date(2026, 2, 1, 0, 0, 0, 0, time.UTC)
	from, to, y, q, err = PreviousQuarter(tm)
	if err != nil {
		t.Fatal(err)
	}
	if y != 2025 || q != 4 || from != "2025-10-01" || to != "2025-12-31" {
		t.Fatalf("prev from Q1: %d Q%d %s → %s", y, q, from, to)
	}
}
