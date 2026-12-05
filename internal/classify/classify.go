package classify

import "regexp"

// Bucket is the reporting classification for an Action.
type Bucket string

const (
	Income   Bucket = "income"
	Expense  Bucket = "expense"
	Transfer Bucket = "transfer"
	Buy      Bucket = "buy"
	Inflow   Bucket = "inflow"
	Other    Bucket = "other"
)

const ActionFundsPaid = "Funds Paid"

// schwabOneCheck matches Schwab One check descriptions with flexible whitespace and case.
// Extra surrounding text is allowed as long as schwab + one + check + digits appear in order.
var schwabOneCheck = regexp.MustCompile(`(?i)schwab\s+one\s+check\s+\d+`)

// IsSchwabOneCheck reports whether description looks like a Schwab One check.
func IsSchwabOneCheck(description string) bool {
	return schwabOneCheck.MatchString(description)
}

// IsUnrecognizedFundsPaid is Funds Paid that is not a Schwab One check.
func IsUnrecognizedFundsPaid(action, description string) bool {
	return action == ActionFundsPaid && !IsSchwabOneCheck(description)
}

// DescriptionSensitive reports whether the built-in bucket for action depends on the description.
// Today that is Funds Paid only (Schwab One check vs everything else).
func DescriptionSensitive(action string) bool {
	return action == ActionFundsPaid
}

// BuiltInExpenseTypes are the labels shown for classifier-owned expense types.
// Trustee rules do not replace these.
func BuiltInExpenseTypes() []string {
	return []string{
		"Auto S1 Debit",
		"Advisor Fee",
		"Funds Paid · Schwab One check",
	}
}

// Classify maps brokerage Action strings (and description, for Funds Paid) to buckets.
func Classify(action, description string) Bucket {
	switch action {
	case "Cash Dividend", "Qualified Dividend", "Non-Qualified Div", "Bank Interest":
		return Income
	case "Auto S1 Debit", "Advisor Fee":
		return Expense
	case ActionFundsPaid:
		if IsSchwabOneCheck(description) {
			return Expense
		}
		return Other
	case "Journal":
		return Transfer
	case "Buy":
		return Buy
	case "Funds Received":
		// External money into the trust (contributions) — not trust-generated income.
		return Inflow
	case "Auto S1 Credit":
		// Other cash credit; not reported as contributions.
		return Other
	default:
		return Other
	}
}
