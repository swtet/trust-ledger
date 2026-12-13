package main

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"trustledger/internal/importdata"
	"trustledger/internal/money"
	"trustledger/internal/period"
	"trustledger/internal/store"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// App is the Wails-bound application.
type App struct {
	ctx    context.Context
	store  *store.Store
	dbPath string
}

func NewApp() *App {
	return &App{}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	dir, err := os.UserConfigDir()
	if err != nil {
		dir = "."
	}
	dataDir := filepath.Join(dir, "trust-ledger")
	_ = os.MkdirAll(dataDir, 0o755)
	a.dbPath = filepath.Join(dataDir, "trust-ledger.db")
	st, err := store.Open(a.dbPath)
	if err != nil {
		runtime.LogError(ctx, "open store: "+err.Error())
		return
	}
	a.store = st
}

func (a *App) shutdown(ctx context.Context) {
	if a.store != nil {
		_ = a.store.Close()
	}
}

func (a *App) requireStore() error {
	if a.store == nil {
		return fmt.Errorf("database not open")
	}
	return nil
}

// GetStatus returns dashboard basics.
func (a *App) GetStatus() (map[string]any, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	name, err := a.store.TrustName()
	if err != nil {
		return nil, err
	}
	n, err := a.store.CountTransactions()
	if err != nil {
		return nil, err
	}
	bal, err := a.store.LatestBalance()
	if err != nil {
		return nil, err
	}
	outliers, err := a.store.CountOutliers()
	if err != nil {
		return nil, err
	}
	debtCents, err := a.store.CurrentDebtOutstandingCents()
	if err != nil {
		return nil, err
	}
	y := time.Now().Year()
	from := fmt.Sprintf("%d-01-01", y)
	to := time.Now().Format("2006-01-02")
	totals, err := a.store.PeriodTotals(from, to)
	if err != nil {
		return nil, err
	}
	out := map[string]any{
		"trustName":            name,
		"dbPath":               a.dbPath,
		"transactionCount":     n,
		"ytd":                  totals,
		"outlierCount":         outliers,
		"debtOutstanding":      money.Format(money.Cents(debtCents)),
		"debtOutstandingCents": debtCents,
		"netAvailable":         "—",
	}
	if bal != nil {
		out["balance"] = bal
		net := bal.AmountCents - debtCents
		out["netAvailableCents"] = net
		out["netAvailable"] = money.Format(money.Cents(net))
	}
	return out, nil
}

func (a *App) SetTrustName(name string) error {
	if err := a.requireStore(); err != nil {
		return err
	}
	return a.store.SetTrustName(strings.TrimSpace(name))
}

// PickImportFile opens a file dialog and returns the path.
func (a *App) PickImportFile() (string, error) {
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Import brokerage JSON",
		Filters: []runtime.FileFilter{
			{DisplayName: "JSON", Pattern: "*.json"},
		},
	})
}

type ImportPreviewResult struct {
	Filename  string `json:"filename"`
	FromDate  string `json:"fromDate"`
	ToDate    string `json:"toDate"`
	RowCount  int    `json:"rowCount"`
	NewCount  int    `json:"newCount"`
	DupCount  int    `json:"dupCount"`
	HeaderNet string `json:"headerNet"`
	Path      string `json:"path"`
}

func (a *App) PreviewImportPath(path string) (*ImportPreviewResult, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	header, txns, err := importdata.ParseJSON(data)
	if err != nil {
		return nil, err
	}
	newN, dupN, err := a.store.PreviewImport(txns)
	if err != nil {
		return nil, err
	}
	return &ImportPreviewResult{
		Filename:  filepath.Base(path),
		FromDate:  header.FromDate,
		ToDate:    header.ToDate,
		RowCount:  len(txns),
		NewCount:  newN,
		DupCount:  dupN,
		HeaderNet: header.TotalTransactionsAmount,
		Path:      path,
	}, nil
}

// CommitImport commits a previously previewed file. balanceAmount may be empty.
func (a *App) CommitImport(path, balanceAmount, balanceAsOf, note string) (*store.ImportBatch, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	header, txns, err := importdata.ParseJSON(data)
	if err != nil {
		return nil, err
	}
	var balPtr *int64
	if strings.TrimSpace(balanceAmount) != "" {
		c, err := money.Parse(balanceAmount)
		if err != nil {
			return nil, fmt.Errorf("balance amount: %w", err)
		}
		v := int64(c)
		balPtr = &v
		if strings.TrimSpace(balanceAsOf) == "" {
			return nil, fmt.Errorf("balance as-of date required when amount is set")
		}
	}
	return a.store.CommitImport(filepath.Base(path), header, txns, balanceAsOf, balPtr, note)
}

func (a *App) ListImports() ([]store.ImportBatch, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	return a.store.ListImports()
}

// UndoLastImport removes the newest import batch and its transactions.
func (a *App) UndoLastImport() (*store.ImportBatch, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	latest, err := a.store.LatestImport()
	if err != nil {
		return nil, err
	}
	if latest == nil {
		return nil, fmt.Errorf("no imports to undo")
	}
	if err := a.store.UndoImport(latest.ID); err != nil {
		return nil, err
	}
	return latest, nil
}

// ResetDatabase wipes all ledger data and restores defaults.
func (a *App) ResetDatabase() error {
	if err := a.requireStore(); err != nil {
		return err
	}
	return a.store.ResetAll()
}

func (a *App) SetBalance(amount, asOf, note string) error {
	if err := a.requireStore(); err != nil {
		return err
	}
	c, err := money.Parse(amount)
	if err != nil {
		return err
	}
	return a.store.SetBalance(asOf, int64(c), note)
}

func (a *App) ListTransactions(from, to, bucket string) ([]store.Transaction, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	return a.store.ListTransactions(from, to, bucket)
}

func (a *App) GetPeriodTotals(from, to string) (*store.PeriodTotals, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	return a.store.PeriodTotals(from, to)
}

func (a *App) SavePeriodReport(title, periodKind, from, to string) (*store.SavedReport, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	totals, err := a.store.PeriodTotals(from, to)
	if err != nil {
		return nil, err
	}
	txns, err := a.store.ListTransactions(from, to, "all")
	if err != nil {
		return nil, err
	}
	if title == "" {
		name, _ := a.store.TrustName()
		title = fmt.Sprintf("%s %s → %s", name, from, to)
	}
	return a.store.SaveReport(title, periodKind, from, to, totals, txns)
}

// PrintReport opens the system print dialog for the on-screen report.
// The Mac web view ignores window.print(), so the button must call this.
func (a *App) PrintReport() {
	if a.ctx == nil {
		return
	}
	runtime.WindowPrint(a.ctx)
}

func (a *App) ListSavedReports() ([]store.SavedReport, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	return a.store.ListSavedReports()
}

func (a *App) GetSavedReport(id int64) (*store.SavedReport, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	return a.store.GetSavedReport(id)
}

func (a *App) ListCategories() ([]store.ExpenseCategory, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	return a.store.ListCategories()
}

func (a *App) CreateCategory(name string) (*store.ExpenseCategory, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	return a.store.CreateCategory(name)
}

func (a *App) RenameCategory(id int64, name string) error {
	if err := a.requireStore(); err != nil {
		return err
	}
	return a.store.RenameCategory(id, name)
}

func (a *App) DeleteCategory(id int64) error {
	if err := a.requireStore(); err != nil {
		return err
	}
	return a.store.DeleteCategory(id)
}

func (a *App) UpdateTransaction(id, categoryId int64, note string) error {
	if err := a.requireStore(); err != nil {
		return err
	}
	return a.store.UpdateTransaction(id, categoryId, note)
}

func (a *App) ListDebts() ([]store.Debt, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	return a.store.ListDebts()
}

func (a *App) CreateDebt(name, originalAmount, outstandingAmount, asOf, dueDate, notes string) (*store.Debt, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	orig, err := money.Parse(originalAmount)
	if err != nil {
		return nil, fmt.Errorf("original amount: %w", err)
	}
	outst, err := money.Parse(outstandingAmount)
	if err != nil {
		return nil, fmt.Errorf("outstanding amount: %w", err)
	}
	return a.store.CreateDebt(name, int64(orig), int64(outst), asOf, dueDate, notes)
}

func (a *App) AddDebtBalance(id int64, outstandingAmount, asOf string) error {
	if err := a.requireStore(); err != nil {
		return err
	}
	c, err := money.Parse(outstandingAmount)
	if err != nil {
		return fmt.Errorf("outstanding amount: %w", err)
	}
	return a.store.AddDebtBalance(id, int64(c), asOf)
}

func (a *App) MarkDebtPaidOff(id int64, asOf string) error {
	if err := a.requireStore(); err != nil {
		return err
	}
	if strings.TrimSpace(asOf) == "" {
		asOf = time.Now().Format("2006-01-02")
	}
	return a.store.MarkDebtPaidOff(id, asOf)
}

func (a *App) DeleteDebt(id int64) error {
	if err := a.requireStore(); err != nil {
		return err
	}
	return a.store.DeleteDebt(id)
}

func (a *App) UpdateDebt(id int64, notes, outstandingAmount, asOf string) (*store.Debt, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	return a.store.UpdateDebt(id, notes, outstandingAmount, asOf)
}

func (a *App) ListExpenseRules() ([]store.ExpenseRule, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	return a.store.ListExpenseRules()
}

func (a *App) CountExpenseRuleMatches(action, snippet string) (int, error) {
	if err := a.requireStore(); err != nil {
		return 0, err
	}
	return a.store.CountExpenseRuleMatches(action, snippet)
}

func (a *App) CreateExpenseRule(action, snippet string) error {
	if err := a.requireStore(); err != nil {
		return err
	}
	return a.store.CreateExpenseRule(action, snippet)
}

func (a *App) DeleteExpenseRule(id int64) error {
	if err := a.requireStore(); err != nil {
		return err
	}
	return a.store.DeleteExpenseRule(id)
}

func (a *App) CountTransactionAsExpense(id int64) error {
	if err := a.requireStore(); err != nil {
		return err
	}
	return a.store.CountTransactionAsExpense(id)
}

func (a *App) QueryTransactions(f store.TransactionFilter) (*store.TransactionPage, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	return a.store.QueryTransactions(f)
}

func (a *App) CountNeedsAttention() (int, error) {
	if err := a.requireStore(); err != nil {
		return 0, err
	}
	return a.store.CountOutliers()
}

func (a *App) SetNotExpense(id int64, dismissed bool) error {
	if err := a.requireStore(); err != nil {
		return err
	}
	return a.store.SetNotExpense(id, dismissed)
}

func (a *App) UncountedByAction(importBatchID int64) ([]store.ActionCount, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	return a.store.UncountedByAction(importBatchID)
}

func (a *App) GetActivityHiddenBuckets() ([]string, error) {
	if err := a.requireStore(); err != nil {
		return nil, err
	}
	return a.store.ActivityHiddenBuckets()
}

func (a *App) SetActivityHiddenBuckets(buckets []string) error {
	if err := a.requireStore(); err != nil {
		return err
	}
	return a.store.SetActivityHiddenBuckets(buckets)
}

type QuarterBounds struct {
	From    string `json:"from"`
	To      string `json:"to"`
	Year    int    `json:"year"`
	Quarter int    `json:"quarter"`
	Label   string `json:"label"`
}

func (a *App) GetQuarterBounds(kind string, year, q int) (*QuarterBounds, error) {
	now := time.Now()
	var from, to string
	var y, qq int
	var err error
	switch kind {
	case "previous":
		from, to, y, qq, err = period.PreviousQuarter(now)
	case "pick":
		from, to, err = period.CalendarQuarter(year, q)
		y, qq = year, q
	default:
		from, to, y, qq, err = period.CurrentQuarter(now)
	}
	if err != nil {
		return nil, err
	}
	return &QuarterBounds{
		From: from, To: to, Year: y, Quarter: qq,
		Label: fmt.Sprintf("Q%d %d", qq, y),
	}, nil
}
