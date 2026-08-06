package importdata

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"trustledger/internal/classify"
	"trustledger/internal/money"
)

// File is the top-level brokerage export JSON.
type File struct {
	FromDate                 string        `json:"FromDate"`
	ToDate                   string        `json:"ToDate"`
	TotalTransactionsAmount  string        `json:"TotalTransactionsAmount"`
	TotalFeesAndCommAmount   string        `json:"TotalFeesAndCommAmount"`
	BrokerageTransactions    []RawTxn      `json:"BrokerageTransactions"`
}

// RawTxn is one row as exported.
type RawTxn struct {
	Date        string `json:"Date"`
	Action      string `json:"Action"`
	Symbol      string `json:"Symbol"`
	Description string `json:"Description"`
	Quantity    string `json:"Quantity"`
	Price       string `json:"Price"`
	FeesAndComm string `json:"Fees & Comm"`
	Amount      string `json:"Amount"`
	AcctgRuleCd string `json:"AcctgRuleCd"`
}

// Txn is a normalized transaction.
type Txn struct {
	TradeDate   time.Time
	AsOfDate    *time.Time
	Action      string
	Symbol      string
	Description string
	Quantity    string
	PriceCents  money.Cents
	FeesCents   money.Cents
	AmountCents money.Cents
	AcctgRuleCd string
	Bucket      classify.Bucket
	Fingerprint string
	RawDate     string
}

// ParseJSON parses and validates a brokerage export.
func ParseJSON(data []byte) (*File, []Txn, error) {
	var f File
	if err := json.Unmarshal(data, &f); err != nil {
		return nil, nil, fmt.Errorf("parse json: %w", err)
	}
	if f.BrokerageTransactions == nil {
		return nil, nil, fmt.Errorf("missing BrokerageTransactions")
	}
	out := make([]Txn, 0, len(f.BrokerageTransactions))
	var sum money.Cents
	for i, r := range f.BrokerageTransactions {
		t, err := normalize(r)
		if err != nil {
			return nil, nil, fmt.Errorf("row %d: %w", i+1, err)
		}
		sum += t.AmountCents
		out = append(out, t)
	}
	if strings.TrimSpace(f.TotalTransactionsAmount) != "" {
		want, err := money.Parse(f.TotalTransactionsAmount)
		if err != nil {
			return nil, nil, fmt.Errorf("header TotalTransactionsAmount: %w", err)
		}
		if want != sum {
			return nil, nil, fmt.Errorf("header net %s does not match row sum %s", money.Format(want), money.Format(sum))
		}
	}
	return &f, out, nil
}

func normalize(r RawTxn) (Txn, error) {
	trade, asOf, err := parseDateField(r.Date)
	if err != nil {
		return Txn{}, err
	}
	amt, err := money.Parse(r.Amount)
	if err != nil {
		return Txn{}, fmt.Errorf("amount: %w", err)
	}
	price, err := money.Parse(r.Price)
	if err != nil {
		return Txn{}, fmt.Errorf("price: %w", err)
	}
	fees, err := money.Parse(r.FeesAndComm)
	if err != nil {
		return Txn{}, fmt.Errorf("fees: %w", err)
	}
	fp := fingerprint(r)
	return Txn{
		TradeDate:   trade,
		AsOfDate:    asOf,
		Action:      r.Action,
		Symbol:      strings.TrimSpace(r.Symbol),
		Description: r.Description,
		Quantity:    strings.TrimSpace(r.Quantity),
		PriceCents:  price,
		FeesCents:   fees,
		AmountCents: amt,
		AcctgRuleCd: r.AcctgRuleCd,
		Bucket:      classify.Classify(r.Action),
		Fingerprint: fp,
		RawDate:     r.Date,
	}, nil
}

func parseDateField(s string) (time.Time, *time.Time, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return time.Time{}, nil, fmt.Errorf("empty date")
	}
	const layout = "01/02/2006"
	if i := strings.Index(s, " as of "); i >= 0 {
		trade, err := time.Parse(layout, strings.TrimSpace(s[:i]))
		if err != nil {
			return time.Time{}, nil, fmt.Errorf("date %q: %w", s, err)
		}
		asOf, err := time.Parse(layout, strings.TrimSpace(s[i+len(" as of "):]))
		if err != nil {
			return time.Time{}, nil, fmt.Errorf("as-of date %q: %w", s, err)
		}
		return trade, &asOf, nil
	}
	trade, err := time.Parse(layout, s)
	if err != nil {
		return time.Time{}, nil, fmt.Errorf("date %q: %w", s, err)
	}
	return trade, nil, nil
}

func fingerprint(r RawTxn) string {
	parts := []string{
		strings.TrimSpace(r.Date),
		strings.TrimSpace(r.Action),
		strings.TrimSpace(r.Symbol),
		strings.TrimSpace(r.Description),
		strings.TrimSpace(r.Quantity),
		strings.TrimSpace(r.Price),
		strings.TrimSpace(r.FeesAndComm),
		strings.TrimSpace(r.Amount),
		strings.TrimSpace(r.AcctgRuleCd),
	}
	sum := sha256.Sum256([]byte(strings.Join(parts, "|")))
	return hex.EncodeToString(sum[:])
}
