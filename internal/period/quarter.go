package period

import (
	"fmt"
	"time"
)

// CalendarQuarter returns inclusive from/to dates (YYYY-MM-DD) for a calendar quarter.
// q is 1–4.
func CalendarQuarter(year, q int) (from, to string, err error) {
	if q < 1 || q > 4 {
		return "", "", fmt.Errorf("quarter must be 1–4, got %d", q)
	}
	if year < 1 {
		return "", "", fmt.Errorf("invalid year %d", year)
	}
	startMonth := time.Month((q-1)*3 + 1)
	fromT := time.Date(year, startMonth, 1, 0, 0, 0, 0, time.UTC)
	toT := fromT.AddDate(0, 3, 0).AddDate(0, 0, -1)
	return fromT.Format("2006-01-02"), toT.Format("2006-01-02"), nil
}

// QuarterContaining returns year and quarter (1–4) for a date.
func QuarterContaining(tm time.Time) (year, q int) {
	m := int(tm.Month())
	return tm.Year(), (m-1)/3 + 1
}

// CurrentQuarter bounds for tm.
func CurrentQuarter(tm time.Time) (from, to string, year, q int, err error) {
	year, q = QuarterContaining(tm)
	from, to, err = CalendarQuarter(year, q)
	return from, to, year, q, err
}

// PreviousQuarter bounds relative to tm.
func PreviousQuarter(tm time.Time) (from, to string, year, q int, err error) {
	y, qq := QuarterContaining(tm)
	qq--
	if qq < 1 {
		qq = 4
		y--
	}
	from, to, err = CalendarQuarter(y, qq)
	return from, to, y, qq, err
}
