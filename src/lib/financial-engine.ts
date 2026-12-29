import {
  JournalLine, Account, AccountType, FinancialSummary, MonthlyData, CategoryBreakdown,
  PeriodFilter, BalanceSheetLine, BalanceSheetSection, CashFlowLine, CashFlowSection, IndirectCashFlow,
} from './types'

const ARABIC_MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'
]

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}`
}

// Standard double-entry net movement for an account, based on its type's normal balance side —
// أصول/مصروفات are debit-normal, خصوم/حقوق ملكية/إيرادات are credit-normal. This is the one and
// only formula used anywhere in this file; there is no per-category judgment call layered on top.
function netMovement(type: AccountType, debit: number, credit: number): number {
  return (type === 'أصول' || type === 'مصروفات') ? debit - credit : credit - debit
}

function sumByType(entries: JournalLine[], type: AccountType): number {
  return entries.filter(e => e.accountType === type).reduce((s, e) => s + netMovement(type, e.debit, e.credit), 0)
}

export function filterByPeriod(entries: JournalLine[], period: PeriodFilter): JournalLine[] {
  return entries.filter(e => e.entryDate >= period.startDate && e.entryDate <= period.endDate)
}

export function calcMonthlyData(entries: JournalLine[]): MonthlyData[] {
  // MonthlyData is a P&L-only view (revenue/expenses/netProfit) — a month with only
  // balance-sheet-only activity (e.g. an opening-balance entry that just sets up asset/equity
  // accounts) has nothing to show here and shouldn't appear as a phantom all-zero row.
  const plEntries = entries.filter(e => e.accountType === 'إيرادات' || e.accountType === 'مصروفات')
  const keys = new Set(plEntries.map(e => monthKey(e.entryDate)))

  const result: MonthlyData[] = Array.from(keys).map(key => {
    const [yearStr, monthStr] = key.split('-')
    const year = Number(yearStr)
    const month = Number(monthStr)
    const inMonth = entries.filter(e => monthKey(e.entryDate) === key)
    const revenue = sumByType(inMonth, 'إيرادات')
    const expenses = sumByType(inMonth, 'مصروفات')

    return {
      month: `${year}-${String(month).padStart(2, '0')}`,
      label: `${ARABIC_MONTHS[month - 1]} ${year}`,
      revenue, expenses, netProfit: revenue - expenses,
    }
  })

  return result.sort((a, b) => a.month.localeCompare(b.month))
}

export function calcSummary(entries: JournalLine[]): FinancialSummary {
  const totalRevenue = sumByType(entries, 'إيرادات')
  const totalExpenses = sumByType(entries, 'مصروفات')
  const netProfit = totalRevenue - totalExpenses
  const netMargin = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0
  return { totalRevenue, totalExpenses, netProfit, netMargin }
}

// One row per account (by code — two accounts can share a name like "أخرى"), labelled with its own
// literal name from دليل الحسابات — never an invented bucket.
function byAccount(entries: JournalLine[], type: AccountType): CategoryBreakdown[] {
  const relevant = entries.filter(e => e.accountType === type)
  const map = new Map<number, { amount: number; count: number; name: string }>()
  for (const e of relevant) {
    const cur = map.get(e.accountCode) ?? { amount: 0, count: 0, name: e.accountName }
    cur.amount += netMovement(type, e.debit, e.credit)
    cur.count += 1
    map.set(e.accountCode, cur)
  }
  const total = Array.from(map.values()).reduce((s, v) => s + v.amount, 0)

  return Array.from(map.entries())
    .filter(([, v]) => v.amount !== 0)
    .map(([code, v]) => ({ name: v.name, code, amount: v.amount, percentage: total > 0 ? (v.amount / total) * 100 : 0, count: v.count }))
    .sort((a, b) => b.amount - a.amount)
}

export function calcRevenueBySource(entries: JournalLine[]): CategoryBreakdown[] {
  return byAccount(entries, 'إيرادات')
}

export function calcExpensesByCategory(entries: JournalLine[]): CategoryBreakdown[] {
  return byAccount(entries, 'مصروفات')
}

// مركز التكلفة is a literal column on every journal line — grouping by it (for expense accounts
// only, since assets/revenue/liabilities/equity touching a cost center aren't "costs") is a
// direct groupby on real data, not an invented dimension.
export function calcCostCenters(entries: JournalLine[]): CategoryBreakdown[] {
  const relevant = entries.filter(e => e.accountType === 'مصروفات' && e.costCenter)
  const map = new Map<string, { amount: number; count: number }>()
  for (const e of relevant) {
    const cur = map.get(e.costCenter) ?? { amount: 0, count: 0 }
    cur.amount += netMovement('مصروفات', e.debit, e.credit)
    cur.count += 1
    map.set(e.costCenter, cur)
  }
  const total = Array.from(map.values()).reduce((s, v) => s + v.amount, 0)

  return Array.from(map.entries())
    .filter(([, v]) => v.amount !== 0)
    .map(([name, v]) => ({ name, amount: v.amount, percentage: total > 0 ? (v.amount / total) * 100 : 0, count: v.count }))
    .sort((a, b) => b.amount - a.amount)
}

// No sales-rep/agent dimension exists in the journal-entry format either — always empty.
export function calcRevenueByAnalytical(_entries?: JournalLine[]): CategoryBreakdown[] {
  return []
}
export function calcExpensesByAnalytical(_entries?: JournalLine[]): CategoryBreakdown[] {
  return []
}

export function calcParetoAnalysis(items: CategoryBreakdown[]): CategoryBreakdown[] {
  const total = items.reduce((s, i) => s + i.amount, 0)
  let cumulative = 0
  return items.map(item => {
    cumulative += item.amount
    return { ...item, percentage: total > 0 ? (cumulative / total) * 100 : 0 }
  })
}

export function calcHorizontalAnalysis(
  current: MonthlyData[],
  previous: MonthlyData[]
): Array<{ label: string; currentRevenue: number; prevRevenue: number; revenueChange: number; revenueChangePct: number | null; currentExpenses: number; prevExpenses: number; expensesChange: number; currentNetProfit: number; prevNetProfit: number; netProfitChange: number; netProfitChangePct: number | null }> {
  const prevMap = new Map(previous.map(m => [m.month.slice(5), m]))
  // Months that only have data in the previous year still belong in the comparison (current = 0).
  const currentKeys = new Set(current.map(m => m.month.slice(5)))
  const previousOnly = previous.filter(m => !currentKeys.has(m.month.slice(5)))
    .map(m => ({ ...m, revenue: 0, expenses: 0, netProfit: 0 }))
  const months = [...current, ...previousOnly].sort((a, b) => a.month.slice(5).localeCompare(b.month.slice(5)))
  return months.map(m => {
    const p = prevMap.get(m.month.slice(5))
    const prevRevenue = p?.revenue ?? 0
    const prevExpenses = p?.expenses ?? 0
    const prevNetProfit = p?.netProfit ?? 0
    return {
      label: m.label.split(' ')[0],
      currentRevenue: m.revenue,
      prevRevenue,
      revenueChange: m.revenue - prevRevenue,
      revenueChangePct: prevRevenue > 0 ? ((m.revenue - prevRevenue) / prevRevenue) * 100 : null,
      currentExpenses: m.expenses,
      prevExpenses,
      expensesChange: m.expenses - prevExpenses,
      currentNetProfit: m.netProfit,
      prevNetProfit,
      netProfitChange: m.netProfit - prevNetProfit,
      netProfitChangePct: prevNetProfit !== 0 ? ((m.netProfit - prevNetProfit) / Math.abs(prevNetProfit)) * 100 : null,
    }
  })
}

// Builds the balance sheet strictly from دليل الحسابات's own hierarchy (level/parentCode) and
// each account's running balance up to asOfDate — group/root labels and subtotal groupings are
// the source file's own account-tree structure, not an invented classification.
export function calcBalanceSheet(entries: JournalLine[], accounts: Account[], asOfDate: Date): BalanceSheetLine[] {
  const upTo = entries.filter(e => e.entryDate <= asOfDate)
  const byCode = new Map<number, number>()
  for (const e of upTo) {
    const account = accounts.find(a => a.code === e.accountCode)
    if (!account) continue
    byCode.set(account.code, (byCode.get(account.code) ?? 0) + netMovement(account.type, e.debit, e.credit))
  }

  const lines: BalanceSheetLine[] = []
  const rootTypes: { type: AccountType; section: BalanceSheetSection }[] = [
    { type: 'أصول', section: 'assets' },
    { type: 'خصوم', section: 'liabilities' },
    { type: 'حقوق ملكية', section: 'equity' },
  ]

  const rootTotals: Partial<Record<BalanceSheetSection, number>> = {}

  for (const { type, section } of rootTypes) {
    const root = accounts.find(a => a.level === 1 && a.type === type)
    if (!root) continue

    const visited = new Set<number>([root.code])

    // Walks the account tree to any depth (1000 › 1100 › 1110 العملاء › 11101 AR/ايرجنت): an account
    // with no sub-accounts is a plain line (e.g. equity accounts sitting directly under the root); one
    // with sub-accounts gets their lines followed by a مجموع subtotal. Anything posted directly to a
    // parent rather than to its sub-accounts still gets its own line inside that subtotal, so no
    // balance is ever dropped just because the account has children.
    const emit = (account: Account, depth: number): number => {
      const own = byCode.get(account.code) ?? 0
      const children = accounts
        .filter(a => a.parentCode === account.code && !visited.has(a.code))
        .sort((a, b) => a.code - b.code)
      children.forEach(c => visited.add(c.code))

      if (children.length === 0) {
        lines.push({ id: `acct-${account.code}`, label: account.name, code: String(account.code), section, isTotal: false, amount: own, asOfDate, depth })
        return own
      }

      let total = 0
      if (Math.abs(own) > 0.005) {
        lines.push({ id: `acct-${account.code}`, label: `${account.name} (رصيد مباشر)`, code: String(account.code), section, isTotal: false, amount: own, asOfDate, depth: depth + 1 })
        total += own
      }
      for (const child of children) total += emit(child, depth + 1)
      lines.push({ id: `grp-${account.code}`, label: `مجموع ${account.name}`, code: String(account.code), section, isTotal: true, amount: total, asOfDate, depth })
      return total
    }

    let rootTotal = 0
    const rootOwn = byCode.get(root.code) ?? 0
    if (Math.abs(rootOwn) > 0.005) {
      lines.push({ id: `acct-${root.code}`, label: `${root.name} (رصيد مباشر)`, code: String(root.code), section, isTotal: false, amount: rootOwn, asOfDate, depth: 1 })
      rootTotal += rootOwn
    }
    const topLevel = accounts.filter(a => a.parentCode === root.code && a.code !== root.code).sort((a, b) => a.code - b.code)
    topLevel.forEach(a => visited.add(a.code))
    for (const account of topLevel) rootTotal += emit(account, 1)

    // Standard interim-reporting convention: current-period net income sits in equity until a
    // formal closing entry moves it into retained earnings. Without this line the balance sheet
    // would show a real (not invented) gap of exactly Revenue-Expenses for the period, since the
    // ledger itself hasn't posted that closing entry yet. The figure is the same non-discretionary
    // Revenue-Expenses formula used everywhere else — not a new judgment call.
    if (type === 'حقوق ملكية') {
      const periodProfit = sumByType(upTo, 'إيرادات') - sumByType(upTo, 'مصروفات')
      lines.push({ id: 'equity-period-profit', label: 'أرباح (خسائر) الفترة الحالية — غير مُقفلة', code: null, section, isTotal: false, amount: periodProfit, asOfDate, depth: 1 })
      rootTotal += periodProfit
    }

    lines.push({ id: `root-${root.code}`, label: `إجمالي ${root.name}`, code: String(root.code), section, isTotal: true, amount: rootTotal, asOfDate, depth: 0 })
    rootTotals[section] = rootTotal
  }

  const combined = (rootTotals.liabilities ?? 0) + (rootTotals.equity ?? 0)
  lines.push({ id: 'combined-liab-equity', label: 'إجمالي الالتزامات وحقوق الملكية', code: null, section: 'liabilities', isTotal: true, amount: combined, asOfDate, depth: 0 })

  return lines
}

// The balance sheet at several dates, lined up row by row. A "(رصيد مباشر)" line only exists on dates
// where that parent account has its own balance, so rows are matched by id, and one that first shows
// up at a later date is slotted in after the row that precedes it there.
export function calcBalanceSheetByDates(entries: JournalLine[], accounts: Account[], dates: Date[]): { line: BalanceSheetLine; amounts: number[] }[] {
  const rows: { line: BalanceSheetLine; amounts: number[] }[] = []
  dates.forEach((date, i) => {
    let prev = -1
    for (const line of calcBalanceSheet(entries, accounts, date)) {
      let at = rows.findIndex(r => r.line.id === line.id)
      if (at === -1) {
        at = prev + 1
        rows.splice(at, 0, { line, amounts: dates.map(() => 0) })
      }
      rows[at].amounts[i] = line.amount
      prev = at
    }
  })
  return rows
}

export interface MonthColumn { key: string; label: string; endDate: Date }

// Every calendar month from `from` to `to` (inclusive, no gaps). The last month ends at `to`.
export function monthColumns(from: Date, to: Date): MonthColumn[] {
  const cols: MonthColumn[] = []
  for (let d = new Date(from.getFullYear(), from.getMonth(), 1); d <= to; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59)
    cols.push({ key: monthKey(d), label: `${ARABIC_MONTHS[d.getMonth()]} ${d.getFullYear()}`, endDate: end < to ? end : to })
  }
  return cols
}

// Each revenue/expense account's movement per month (`months` = MonthColumn keys). Unlike byAccount,
// an account that nets to zero over the whole period still shows if any single month moved.
export function calcAccountsByMonth(entries: JournalLine[], type: AccountType, months: string[]): { name: string; code: number; amounts: number[]; total: number }[] {
  const index = new Map(months.map((m, i) => [m, i]))
  const map = new Map<number, { name: string; code: number; amounts: number[]; total: number }>()
  for (const e of entries) {
    const i = index.get(monthKey(e.entryDate))
    if (e.accountType !== type || i === undefined) continue
    const row = map.get(e.accountCode) ?? { name: e.accountName, code: e.accountCode, amounts: months.map(() => 0), total: 0 }
    const amount = netMovement(type, e.debit, e.credit)
    row.amounts[i] += amount
    row.total += amount
    map.set(e.accountCode, row)
  }
  return Array.from(map.values())
    .filter(r => r.amounts.some(a => Math.abs(a) > 0.005))
    .sort((a, b) => b.total - a.total)
}

export const OPENING_BALANCE_DOC_TYPE = 'رصيد افتتاحي'

// The opening-balance entry only sets up starting balances — it is never a cash receipt/payment
// or a balance change for the period, no matter which date inside the period it carries.
export function isOpeningBalanceLine(e: JournalLine): boolean {
  return e.docType === OPENING_BALANCE_DOC_TYPE
}

// Lines that make up the starting position for a period: everything before it, plus the
// opening-balance entry if it falls on or before the period end.
export function linesBeforePeriod(entries: JournalLine[], period: PeriodFilter): JournalLine[] {
  return entries.filter(e => e.entryDate < period.startDate || (isOpeningBalanceLine(e) && e.entryDate <= period.endDate))
}

// Real movements inside the period (opening-balance entry excluded).
export function flowLinesInPeriod(entries: JournalLine[], period: PeriodFilter): JournalLine[] {
  return entries.filter(e => e.entryDate >= period.startDate && e.entryDate <= period.endDate && !isOpeningBalanceLine(e))
}

// قائمة التدفقات النقدية — الطريقة غير المباشرة. Starts from صافي الربح and explains where it went
// via each balance-sheet account's change. Sections and line groupings come from دليل الحسابات's
// own tree: under الأصول/الخصوم, a level-2 group named "...المتداولة" is working capital (operating),
// any other group is investing (assets) / financing (liabilities); حقوق الملكية is financing. Each
// line is the group's direct child (e.g. 1110 العملاء) with its sub-accounts listed under it.
// Double entry guarantees net profit + every non-cash account's change = the change in cash.
export function calcIndirectCashFlow(
  entries: JournalLine[], accounts: Account[], period: PeriodFilter, cashCodes: Set<number>,
): IndirectCashFlow {
  const byCode = new Map(accounts.map(a => [a.code, a]))
  const ancestry = (code: number): Account[] => {
    const chain: Account[] = []
    let cur = byCode.get(code)
    for (let guard = 0; cur && guard < 20; guard++) {
      chain.unshift(cur)
      cur = cur.parentCode !== null ? byCode.get(cur.parentCode) : undefined
    }
    return chain // [root, level-2 group, ..., account]
  }

  const classify = (code: number): { section: CashFlowSection; group: Account } | null => {
    const chain = ancestry(code)
    const account = chain[chain.length - 1]
    if (!account) return null
    if (account.type === 'حقوق ملكية') return { section: 'financing', group: chain[1] ?? account }
    const groupOf = chain[1]
    // A leaf sitting directly under the root (e.g. an account auto-added from the opening-balance
    // file) has no group to read — treated as working capital.
    const isUngroupedLeaf = chain.length <= 2 && !accounts.some(a => a.parentCode === account.code)
    const isCurrent = !groupOf || isUngroupedLeaf
      || (groupOf.name.includes('متداول') && !groupOf.name.includes('غير'))
    const section: CashFlowSection = isCurrent ? 'operating' : account.type === 'أصول' ? 'investing' : 'financing'
    return { section, group: chain[2] ?? account }
  }

  const flows = flowLinesInPeriod(entries, period)
  const before = linesBeforePeriod(entries, period)

  const cashDelta = (lines: JournalLine[]) =>
    lines.filter(e => cashCodes.has(e.accountCode)).reduce((s, e) => s + e.debit - e.credit, 0)
  const openingCash = cashDelta(before)
  const closingCash = openingCash + cashDelta(flows)

  const plFlows = flows.filter(e => e.accountType === 'إيرادات' || e.accountType === 'مصروفات')
  const netProfit = sumByType(plFlows, 'إيرادات') - sumByType(plFlows, 'مصروفات')

  // Depreciation-type entries: an expense debited against a non-current (investing) asset in the
  // same entry. That part of the asset's decrease is a non-cash expense, so it's added back under
  // operating and taken out of the investing line — otherwise it would look like cash from selling assets.
  const depByCode = new Map<number, number>()
  let depreciation = 0
  const byEntry = new Map<number, JournalLine[]>()
  for (const e of flows) byEntry.set(e.entryNumber, [...(byEntry.get(e.entryNumber) ?? []), e])
  for (const lines of byEntry.values()) {
    const expenseDebit = lines.filter(e => e.accountType === 'مصروفات').reduce((s, e) => s + e.debit, 0)
    const assetCredits = lines.filter(e => e.accountType === 'أصول' && e.credit > 0 && !cashCodes.has(e.accountCode)
      && classify(e.accountCode)?.section === 'investing')
    const assetCredit = assetCredits.reduce((s, e) => s + e.credit, 0)
    const dep = Math.min(expenseDebit, assetCredit)
    if (dep <= 0) continue
    depreciation += dep
    for (const e of assetCredits) depByCode.set(e.accountCode, (depByCode.get(e.accountCode) ?? 0) + dep * e.credit / assetCredit)
  }

  // Cash effect of each non-cash balance-sheet account: credit − debit (an asset going up uses
  // cash, a liability/equity going up provides it), minus any depreciation already added back.
  const effectByCode = new Map<number, number>()
  for (const e of flows) {
    if (cashCodes.has(e.accountCode) || e.accountType === 'إيرادات' || e.accountType === 'مصروفات') continue
    effectByCode.set(e.accountCode, (effectByCode.get(e.accountCode) ?? 0) + e.credit - e.debit)
  }
  for (const [code, dep] of depByCode) effectByCode.set(code, (effectByCode.get(code) ?? 0) - dep)

  const sections: Record<CashFlowSection, Map<number, CashFlowLine>> = { operating: new Map(), investing: new Map(), financing: new Map() }
  for (const [code, amount] of effectByCode) {
    if (Math.abs(amount) < 0.005) continue
    const c = classify(code)
    const account = byCode.get(code)
    if (!c || !account) continue
    const line = sections[c.section].get(c.group.code)
      ?? { code: c.group.code, name: c.group.name, accountType: c.group.type, amount: 0, children: [] }
    line.amount += amount
    line.children.push({ code, name: account.name, amount })
    sections[c.section].set(c.group.code, line)
  }

  const finish = (m: Map<number, CashFlowLine>) => Array.from(m.values())
    .filter(l => Math.abs(l.amount) >= 0.005 || l.children.length > 0)
    .map(l => ({ ...l, children: l.children.length > 1 || l.children.some(ch => ch.code !== l.code) ? l.children.sort((a, b) => a.code - b.code) : [] }))
    .sort((a, b) => a.code - b.code)
  const operating = finish(sections.operating)
  const investing = finish(sections.investing)
  const financing = finish(sections.financing)
  const total = (ls: CashFlowLine[]) => ls.reduce((s, l) => s + l.amount, 0)

  const operatingTotal = netProfit + depreciation + total(operating)
  const investingTotal = total(investing)
  const financingTotal = total(financing)

  return {
    netProfit, depreciation, operating, investing, financing,
    operatingTotal, investingTotal, financingTotal,
    netChange: operatingTotal + investingTotal + financingTotal,
    openingCash, closingCash,
  }
}

export function formatNumber(amount: number): string {
  return new Intl.NumberFormat('ar-EG', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount)
}

export function formatCurrency(amount: number): string {
  return formatNumber(amount) + ' ج.م'
}

export function buildFinancialContext(entries: JournalLine[], period: PeriodFilter): string {
  const filtered = filterByPeriod(entries, period)
  const summary = calcSummary(filtered)
  const monthly = calcMonthlyData(filtered)
  const revSources = calcRevenueBySource(filtered).slice(0, 15)
  const expCats = calcExpensesByCategory(filtered).slice(0, 15)
  const costCenters = calcCostCenters(filtered).slice(0, 10)

  const bestMonth = monthly.reduce((best, m) => m.netProfit > best.netProfit ? m : best, monthly[0] ?? { label: '-', netProfit: 0 })
  const worstMonth = monthly.reduce((worst, m) => m.netProfit < worst.netProfit ? m : worst, monthly[0] ?? { label: '-', netProfit: 0 })

  const expenseRatio = summary.totalRevenue > 0 ? (summary.totalExpenses / summary.totalRevenue * 100).toFixed(1) : '0'
  const profitableMonths = monthly.filter(m => m.netProfit > 0).length
  const lossMonths = monthly.filter(m => m.netProfit < 0).length

  const topSourceName = revSources.length > 0 ? revSources[0].name : '-'
  const topSourcePct = revSources.length > 0 ? revSources[0].percentage.toFixed(1) : '0'

  const monthlyDetail = monthly.map(m =>
    `${m.label}: إيرادات ${formatCurrency(m.revenue)} | مصروفات ${formatCurrency(m.expenses)} | صافي ${formatCurrency(m.netProfit)}`
  ).join('\n')

  return `
البيانات المالية للفترة: ${period.label}
====================================
هذه الأرقام مُجمّعة مباشرة من دفتر اليومية (قيود اليومية) بالحساب المحاسبي المعتاد
(مدين/دائن حسب نوع كل حساب) — بدون أي تصنيف أو تقدير إضافي.

## ملخص قائمة الدخل
إجمالي الإيرادات: ${formatCurrency(summary.totalRevenue)}
إجمالي المصروفات: ${formatCurrency(summary.totalExpenses)} (${expenseRatio}% من الإيرادات)
صافي الربح: ${formatCurrency(summary.netProfit)} | هامش صافي الربح: ${summary.netMargin.toFixed(1)}%

## الإيرادات حسب الحساب
${revSources.map((s, i) => `${i + 1}. ${s.name}: ${formatCurrency(s.amount)} (${s.percentage.toFixed(1)}%)`).join('\n')}
المصدر الأول "${topSourceName}" يمثل ${topSourcePct}% من إجمالي الإيرادات

## المصروفات حسب الحساب
${expCats.map((e, i) => `${i + 1}. ${e.name}: ${formatCurrency(e.amount)} (${e.percentage.toFixed(1)}%)`).join('\n')}

## حسب مركز التكلفة
${costCenters.length > 0 ? costCenters.map((c, i) => `${i + 1}. ${c.name}: ${formatCurrency(c.amount)} (${c.percentage.toFixed(1)}%)`).join('\n') : 'لا يوجد أكثر من مركز تكلفة واحد في البيانات'}

## الأداء الشهري
${monthlyDetail}

## ملخص الأداء
- إجمالي الأشهر: ${monthly.length} | مربحة: ${profitableMonths} | خاسرة: ${lossMonths}
- أفضل شهر: ${bestMonth.label} (${formatCurrency(bestMonth.netProfit)})
- أسوأ شهر: ${worstMonth.label} (${formatCurrency(worstMonth.netProfit)})
`
}
