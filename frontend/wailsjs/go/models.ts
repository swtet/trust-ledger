export namespace main {
	
	export class ImportPreviewResult {
	    filename: string;
	    fromDate: string;
	    toDate: string;
	    rowCount: number;
	    newCount: number;
	    dupCount: number;
	    headerNet: string;
	    path: string;
	
	    static createFrom(source: any = {}) {
	        return new ImportPreviewResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.filename = source["filename"];
	        this.fromDate = source["fromDate"];
	        this.toDate = source["toDate"];
	        this.rowCount = source["rowCount"];
	        this.newCount = source["newCount"];
	        this.dupCount = source["dupCount"];
	        this.headerNet = source["headerNet"];
	        this.path = source["path"];
	    }
	}
	export class QuarterBounds {
	    from: string;
	    to: string;
	    year: number;
	    quarter: number;
	    label: string;
	
	    static createFrom(source: any = {}) {
	        return new QuarterBounds(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.from = source["from"];
	        this.to = source["to"];
	        this.year = source["year"];
	        this.quarter = source["quarter"];
	        this.label = source["label"];
	    }
	}

}

export namespace store {
	
	export class ActionCount {
	    action: string;
	    count: number;
	    descriptionSensitive: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ActionCount(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.action = source["action"];
	        this.count = source["count"];
	        this.descriptionSensitive = source["descriptionSensitive"];
	    }
	}
	export class CategoryTotal {
	    id: number;
	    name: string;
	    cents: number;
	    amount: string;
	    uncategorized: boolean;
	
	    static createFrom(source: any = {}) {
	        return new CategoryTotal(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.cents = source["cents"];
	        this.amount = source["amount"];
	        this.uncategorized = source["uncategorized"];
	    }
	}
	export class Debt {
	    id: number;
	    name: string;
	    originalCents: number;
	    original: string;
	    outstandingCents: number;
	    outstanding: string;
	    outstandingAsOf: string;
	    dueDate: string;
	    notes: string;
	    status: string;
	    createdAt: string;
	
	    static createFrom(source: any = {}) {
	        return new Debt(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.originalCents = source["originalCents"];
	        this.original = source["original"];
	        this.outstandingCents = source["outstandingCents"];
	        this.outstanding = source["outstanding"];
	        this.outstandingAsOf = source["outstandingAsOf"];
	        this.dueDate = source["dueDate"];
	        this.notes = source["notes"];
	        this.status = source["status"];
	        this.createdAt = source["createdAt"];
	    }
	}
	export class DebtSnapshot {
	    id: number;
	    name: string;
	    originalCents: number;
	    original: string;
	    outstandingCents: number;
	    outstanding: string;
	    outstandingAsOf: string;
	    dueDate: string;
	    notes: string;
	    status: string;
	
	    static createFrom(source: any = {}) {
	        return new DebtSnapshot(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.originalCents = source["originalCents"];
	        this.original = source["original"];
	        this.outstandingCents = source["outstandingCents"];
	        this.outstanding = source["outstanding"];
	        this.outstandingAsOf = source["outstandingAsOf"];
	        this.dueDate = source["dueDate"];
	        this.notes = source["notes"];
	        this.status = source["status"];
	    }
	}
	export class ExpenseCategory {
	    id: number;
	    name: string;
	    sortOrder: number;
	    uncategorized: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ExpenseCategory(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.sortOrder = source["sortOrder"];
	        this.uncategorized = source["uncategorized"];
	    }
	}
	export class ExpenseRule {
	    id: number;
	    action: string;
	    descriptionContains: string;
	    label: string;
	    builtIn: boolean;
	
	    static createFrom(source: any = {}) {
	        return new ExpenseRule(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.action = source["action"];
	        this.descriptionContains = source["descriptionContains"];
	        this.label = source["label"];
	        this.builtIn = source["builtIn"];
	    }
	}
	export class ImportBatch {
	    id: number;
	    filename: string;
	    fromDate: string;
	    toDate: string;
	    inserted: number;
	    skipped: number;
	    importedAt: string;
	    needsAttention: number;
	
	    static createFrom(source: any = {}) {
	        return new ImportBatch(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.filename = source["filename"];
	        this.fromDate = source["fromDate"];
	        this.toDate = source["toDate"];
	        this.inserted = source["inserted"];
	        this.skipped = source["skipped"];
	        this.importedAt = source["importedAt"];
	        this.needsAttention = source["needsAttention"];
	    }
	}
	export class PeriodTotals {
	    fromDate: string;
	    toDate: string;
	    incomeCents: number;
	    contributionCents: number;
	    expenseCents: number;
	    transferCents: number;
	    totalExpenseCents: number;
	    income: string;
	    contributions: string;
	    expenses: string;
	    transfers: string;
	    totalExpenses: string;
	    expenseByCategory: CategoryTotal[];
	    debtOutstandingCents: number;
	    debtOutstanding: string;
	    debts: DebtSnapshot[];
	    netAvailableCents: number;
	    netAvailable: string;
	    hasBalance: boolean;
	    balanceCents: number;
	    balance: string;
	    balanceAsOf: string;
	    txnCount: number;
	    outlierCount?: number;
	
	    static createFrom(source: any = {}) {
	        return new PeriodTotals(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.fromDate = source["fromDate"];
	        this.toDate = source["toDate"];
	        this.incomeCents = source["incomeCents"];
	        this.contributionCents = source["contributionCents"];
	        this.expenseCents = source["expenseCents"];
	        this.transferCents = source["transferCents"];
	        this.totalExpenseCents = source["totalExpenseCents"];
	        this.income = source["income"];
	        this.contributions = source["contributions"];
	        this.expenses = source["expenses"];
	        this.transfers = source["transfers"];
	        this.totalExpenses = source["totalExpenses"];
	        this.expenseByCategory = this.convertValues(source["expenseByCategory"], CategoryTotal);
	        this.debtOutstandingCents = source["debtOutstandingCents"];
	        this.debtOutstanding = source["debtOutstanding"];
	        this.debts = this.convertValues(source["debts"], DebtSnapshot);
	        this.netAvailableCents = source["netAvailableCents"];
	        this.netAvailable = source["netAvailable"];
	        this.hasBalance = source["hasBalance"];
	        this.balanceCents = source["balanceCents"];
	        this.balance = source["balance"];
	        this.balanceAsOf = source["balanceAsOf"];
	        this.txnCount = source["txnCount"];
	        this.outlierCount = source["outlierCount"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SavedReport {
	    id: number;
	    title: string;
	    periodKind: string;
	    fromDate: string;
	    toDate: string;
	    generatedAt: string;
	    income: string;
	    expenses: string;
	    balance: string;
	    balanceAsOf: string;
	    payloadJson?: string;
	
	    static createFrom(source: any = {}) {
	        return new SavedReport(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.periodKind = source["periodKind"];
	        this.fromDate = source["fromDate"];
	        this.toDate = source["toDate"];
	        this.generatedAt = source["generatedAt"];
	        this.income = source["income"];
	        this.expenses = source["expenses"];
	        this.balance = source["balance"];
	        this.balanceAsOf = source["balanceAsOf"];
	        this.payloadJson = source["payloadJson"];
	    }
	}
	export class Transaction {
	    id: number;
	    tradeDate: string;
	    action: string;
	    symbol: string;
	    description: string;
	    amountCents: number;
	    amount: string;
	    bucket: string;
	    categoryId: number;
	    categoryName: string;
	    note: string;
	    outlierKind: string;
	    uncategorized: boolean;
	    canCountAsExpense: boolean;
	    descriptionSensitive: boolean;
	    notExpense: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Transaction(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.tradeDate = source["tradeDate"];
	        this.action = source["action"];
	        this.symbol = source["symbol"];
	        this.description = source["description"];
	        this.amountCents = source["amountCents"];
	        this.amount = source["amount"];
	        this.bucket = source["bucket"];
	        this.categoryId = source["categoryId"];
	        this.categoryName = source["categoryName"];
	        this.note = source["note"];
	        this.outlierKind = source["outlierKind"];
	        this.uncategorized = source["uncategorized"];
	        this.canCountAsExpense = source["canCountAsExpense"];
	        this.descriptionSensitive = source["descriptionSensitive"];
	        this.notExpense = source["notExpense"];
	    }
	}
	export class TransactionFilter {
	    view: string;
	    search: string;
	    importBatchId: number;
	    from: string;
	    to: string;
	    hiddenBuckets: string[];
	    categoryId: number;
	    action: string;
	
	    static createFrom(source: any = {}) {
	        return new TransactionFilter(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.view = source["view"];
	        this.search = source["search"];
	        this.importBatchId = source["importBatchId"];
	        this.from = source["from"];
	        this.to = source["to"];
	        this.hiddenBuckets = source["hiddenBuckets"];
	        this.categoryId = source["categoryId"];
	        this.action = source["action"];
	    }
	}
	export class TransactionPage {
	    rows: Transaction[];
	    truncated: boolean;
	
	    static createFrom(source: any = {}) {
	        return new TransactionPage(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.rows = this.convertValues(source["rows"], Transaction);
	        this.truncated = source["truncated"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

}

