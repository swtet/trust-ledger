package money

import (
	"fmt"
	"strings"
)

// Cents is an integer amount in USD cents (can be negative).
type Cents int64

// Parse converts brokerage-style strings like "$1,234.56" or "-$12.00" into cents.
// Empty or whitespace-only returns (0, nil).
func Parse(s string) (Cents, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return 0, nil
	}
	neg := false
	if strings.HasPrefix(s, "-") {
		neg = true
		s = strings.TrimPrefix(s, "-")
	}
	s = strings.TrimSpace(s)
	s = strings.TrimPrefix(s, "$")
	s = strings.ReplaceAll(s, ",", "")
	s = strings.TrimSpace(s)
	if s == "" {
		return 0, nil
	}
	parts := strings.Split(s, ".")
	var dollars int64
	var centsPart int64
	var err error
	if _, err = fmt.Sscanf(parts[0], "%d", &dollars); err != nil {
		return 0, fmt.Errorf("parse money dollars %q: %w", s, err)
	}
	if len(parts) == 2 {
		frac := parts[1]
		if len(frac) == 1 {
			frac += "0"
		}
		if len(frac) > 2 {
			frac = frac[:2]
		}
		if _, err = fmt.Sscanf(frac, "%d", &centsPart); err != nil {
			return 0, fmt.Errorf("parse money cents %q: %w", s, err)
		}
	} else if len(parts) > 2 {
		return 0, fmt.Errorf("invalid money %q", s)
	}
	total := dollars*100 + centsPart
	if neg {
		total = -total
	}
	return Cents(total), nil
}

// Format renders cents as "$1,234.56" or "-$1.00".
func Format(c Cents) string {
	neg := c < 0
	if neg {
		c = -c
	}
	dollars := c / 100
	cents := c % 100
	body := fmt.Sprintf("$%d.%02d", dollars, cents)
	// insert commas
	parts := strings.Split(body, ".")
	d := parts[0][1:] // without $
	var b strings.Builder
	b.WriteByte('$')
	for i, ch := range d {
		if i > 0 && (len(d)-i)%3 == 0 {
			b.WriteByte(',')
		}
		b.WriteRune(ch)
	}
	b.WriteByte('.')
	b.WriteString(parts[1])
	out := b.String()
	if neg {
		return "-" + out
	}
	return out
}
