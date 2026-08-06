package classify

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

// Classify maps brokerage Action strings to buckets.
func Classify(action string) Bucket {
	switch action {
	case "Cash Dividend", "Qualified Dividend", "Non-Qualified Div", "Bank Interest":
		return Income
	case "Auto S1 Debit", "Advisor Fee":
		return Expense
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
