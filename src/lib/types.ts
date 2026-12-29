export type AccountType = 'أصول' | 'خصوم' | 'حقوق ملكية' | 'إيرادات' | 'مصروفات'

// دليل الحسابات (chart of accounts) — the source of truth for what each account code means.
export interface Account {
  code: number
  name: string
  type: AccountType
  parentCode: number | null
  level: number
}

// One row of قيود اليومية (the journal). This is the raw ledger — every figure shown anywhere
// in the app must trace back to a sum/filter over these rows, never an invented bucket.
export interface JournalLine {
  id: string
  entryNumber: number
  entryDate: Date
  postingDate: Date
  refNumber: string
  docType: string
  description: string
  accountCode: number
  accountName: string
  accountType: AccountType
  costCenter: string
  debit: number
  credit: number
  approvalStatus: string
}

export type BalanceSheetSection = 'assets' | 'liabilities' | 'equity'

export interface BalanceSheetLine {
  id: string
  label: string
  code: string | null
  section: BalanceSheetSection
  isTotal: boolean
  amount: number
  asOfDate: Date
  // Nesting depth under the root account (0 = root total) — the chart can go any number of levels
  // deep (e.g. 1000 › 1100 › 1110 العملاء › 11101 AR/ايرجنت), so rows are indented by this.
  depth: number
}

// Only the standard, non-discretionary formula: Net Profit = Revenue - Expenses.
// No gross-profit/selling/admin/operating split — that would require deciding which expense
// account belongs to which bucket, a judgment call the source data doesn't make.
export interface FinancialSummary {
  totalRevenue: number
  totalExpenses: number
  netProfit: number
  netMargin: number // % — netProfit / totalRevenue
}

export interface MonthlyData {
  month: string // 'YYYY-MM'
  label: string // 'يناير 2026'
  revenue: number
  expenses: number
  netProfit: number
}

export interface CategoryBreakdown {
  name: string
  amount: number
  percentage: number
  count: number
  // Account code from دليل الحسابات — set only when the breakdown is per-account (not per cost center).
  code?: number
}

export type CashFlowSection = 'operating' | 'investing' | 'financing'

// One grouped line of the indirect cash flow statement — a node of دليل الحسابات (e.g. 1110 العملاء)
// with its sub-accounts' cash effects rolled up. amount > 0 = cash in, < 0 = cash out.
export interface CashFlowLine {
  code: number
  name: string
  accountType: AccountType
  amount: number
  children: { code: number; name: string; amount: number }[]
}

export interface IndirectCashFlow {
  netProfit: number
  // Non-cash expenses (e.g. الإهلاك) — expense debits whose credit side is a non-current asset.
  depreciation: number
  operating: CashFlowLine[]
  investing: CashFlowLine[]
  financing: CashFlowLine[]
  operatingTotal: number
  investingTotal: number
  financingTotal: number
  netChange: number
  openingCash: number
  // Closing cash read straight off the selected cash accounts — compared against
  // openingCash + netChange so any unbalanced entry in the source file shows up as a difference.
  closingCash: number
}

export interface PeriodFilter {
  type: 'day' | 'month' | 'year' | 'quarter' | 'custom'
  startDate: Date
  endDate: Date
  label: string
}

export interface Budget {
  category: string
  subCategory: string
  budgetAmount: number
}

export interface SmartInsightKpi {
  name: string
  value: string
  status: 'good' | 'warning' | 'danger'
  comment: string
}

export interface SmartInsights {
  period?: string
  summary?: string
  alerts?: string[]
  kpis?: SmartInsightKpi[]
  problems: string[]
  suggestions: string[]
  opportunities: string[]
  generatedAt: Date
  forPeriod: string // label of the period the report was generated for
}
