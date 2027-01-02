'use client'
import { useMemo, useState } from 'react'
import AppShell from '@/components/layout/AppShell'
import { useFinancialStore } from '@/store/financial-store'
import { calcSummary, calcMonthlyData, calcRevenueBySource, calcExpensesByCategory, calcAccountsByMonth, monthColumns, filterByPeriod, formatCurrency } from '@/lib/financial-engine'
import { Printer, TrendingUp, TrendingDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import WaterfallChart from '@/components/charts/WaterfallChart'
import ExportButton from '@/components/ui/ExportButton'
import CodeBadge from '@/components/ui/CodeBadge'
import MonthlyStatementTable, { StatementRow } from '@/components/ui/MonthlyStatementTable'
import StatementViewToggle, { StatementView } from '@/components/ui/StatementViewToggle'

const pctOf = (amount: number, revenue: number) => revenue > 0 ? amount / revenue * 100 : null
const fmtPct = (p: number | null) => p === null ? '—' : `${p.toFixed(1)}%`

function Share({ amount, revenue }: { amount: number; revenue: number }) {
  return <bdi className="inline-block w-16 text-left text-xs font-normal text-gray-500 tabular-nums">{fmtPct(pctOf(amount, revenue))}</bdi>
}

export default function IncomeStatementPage() {
  const { entries, period } = useFinancialStore()
  const filtered = useMemo(() => filterByPeriod(entries, period), [entries, period])
  const s = useMemo(() => calcSummary(filtered), [filtered])
  const monthly = useMemo(() => calcMonthlyData(filtered), [filtered])
  const revSources = useMemo(() => calcRevenueBySource(filtered), [filtered])
  const expCats = useMemo(() => calcExpensesByCategory(filtered), [filtered])

  const [view, setView] = useState<StatementView>('monthly')

  // Columns run from the first to the last month with revenue/expense activity inside the period.
  const { months, rows } = useMemo(() => {
    const pl = filtered.filter(e => e.accountType === 'إيرادات' || e.accountType === 'مصروفات')
    if (pl.length === 0) return { months: [], rows: [] as StatementRow[] }
    const dates = pl.map(e => e.entryDate)
    const months = monthColumns(
      dates.reduce((a, b) => b < a ? b : a),
      dates.reduce((a, b) => b > a ? b : a),
    )
    const keys = months.map(m => m.key)
    const rev = calcAccountsByMonth(pl, 'إيرادات', keys)
    const exp = calcAccountsByMonth(pl, 'مصروفات', keys)
    const sum = (list: typeof rev) => [...keys.map((_, i) => list.reduce((t, r) => t + r.amounts[i], 0)), list.reduce((t, r) => t + r.total, 0)]
    const revTotals = sum(rev)
    const expTotals = sum(exp)
    const net = revTotals.map((r, i) => r - expTotals[i])
    // Every figure as a share of total revenue in the same column (month against month, total against total).
    const share = (values: number[]) => ({ values, percents: values.map((v, i) => pctOf(v, revTotals[i])) })
    const rows: StatementRow[] = [
      { key: 'rev', label: 'الإيرادات', kind: 'heading', values: [] },
      ...rev.map(r => ({ key: `r-${r.code}`, label: r.name, code: r.code, ...share([...r.amounts, r.total]), tone: 'income' as const })),
      { key: 'rev-total', label: 'إجمالي الإيرادات', kind: 'total', ...share(revTotals), tone: 'income' },
      { key: 'exp', label: 'المصروفات', kind: 'heading', values: [] },
      ...exp.map(r => ({ key: `e-${r.code}`, label: r.name, code: r.code, ...share([...r.amounts, r.total]), tone: 'expense' as const })),
      { key: 'exp-total', label: 'إجمالي المصروفات', kind: 'total', ...share(expTotals), tone: 'expense' },
      { key: 'net', label: 'صافي الربح', kind: 'grand', ...share(net), tone: 'income' },
      { key: 'margin', label: 'هامش صافي الربح', values: net.map((n, i) => pctOf(n, revTotals[i])), format: n => `${n.toFixed(1)}%` },
    ]
    return { months, rows }
  }, [filtered])
  const monthHeaders = useMemo(() => [...months.map(m => m.label), 'الإجمالي'], [months])

  const waterfallSteps = useMemo(() => [
    { label: 'الإيرادات', value: s.totalRevenue, type: 'start' as const },
    ...expCats.map(e => ({ label: e.name, value: -e.amount, type: 'negative' as const })),
    { label: 'صافي الربح', value: s.netProfit, type: 'total' as const },
  ], [s, expCats])

  const incomeExcelSheets = useMemo(() => [
    {
      name: 'قائمة الدخل',
      data: [
        ['قائمة الدخل', period.label],
        [],
        ['الإيرادات حسب الحساب', '', '% من الإيراد'],
        ...revSources.map(r => [r.code ? `${r.code} - ${r.name}` : r.name, r.amount, fmtPct(pctOf(r.amount, s.totalRevenue))]),
        ['إجمالي الإيرادات', s.totalRevenue, fmtPct(pctOf(s.totalRevenue, s.totalRevenue))],
        [],
        ['المصروفات حسب الحساب', '', '% من الإيراد'],
        ...expCats.map(e => [e.code ? `${e.code} - ${e.name}` : e.name, e.amount, fmtPct(pctOf(e.amount, s.totalRevenue))]),
        ['إجمالي المصروفات', s.totalExpenses, fmtPct(pctOf(s.totalExpenses, s.totalRevenue))],
        [],
        ['صافي الربح', s.netProfit],
        ['هامش صافي الربح', `${s.netMargin.toFixed(1)}%`],
      ] as (string | number | null)[][]
    },
    {
      name: 'شهر جنب شهر',
      data: [
        ['الحساب', ...monthHeaders.flatMap(h => [h, '% من الإيراد'])],
        ...rows.map(r => [
          r.code ? `${r.code} - ${r.label}` : r.label,
          ...r.values.flatMap((v, i) => [v !== null && r.format ? r.format(v) : v, r.percents ? fmtPct(r.percents[i]) : null]),
        ]),
      ] as (string | number | null)[][]
    },
    {
      name: 'التوزيع الشهري',
      data: [
        ['الشهر', 'الإيرادات', 'المصروفات', 'صافي الربح'],
        ...monthly.map(m => [m.label, m.revenue, m.expenses, m.netProfit]),
        ['الإجمالي', s.totalRevenue, s.totalExpenses, s.netProfit],
      ] as (string | number | null)[][]
    },
  ], [revSources, expCats, monthly, s, period.label, monthHeaders, rows])

  return (
    <AppShell title="قائمة الدخل (أرباح وخسائر)">
      <div className="space-y-6">
        <div id="income-statement-export" className="bg-white rounded-xl border border-gray-100 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-6 print:hidden">
            <div>
              <h2 className="text-lg font-bold text-gray-900">قائمة الدخل</h2>
              <p className="text-gray-400 text-sm">{period.label} · {filtered.length.toLocaleString('ar-EG')} سطر قيد</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <StatementViewToggle view={view} onChange={setView} singleLabel="إجمالي الفترة" />
              <button onClick={() => window.print()} className="flex items-center gap-2 bg-gray-100 hover:bg-gray-200 px-4 py-2 rounded-lg text-sm font-medium transition-colors">
                <Printer className="w-4 h-4" /> طباعة
              </button>
              <ExportButton exportId="income-statement-export" filename={`قائمة-الدخل-${period.label}`} excelSheets={incomeExcelSheets} />
            </div>
          </div>

          {view === 'monthly' ? (
            <>
              {months.length === 1 && (
                <p className="text-xs text-gray-500 mb-2 print:hidden">الفترة المختارة فيها شهر واحد — اختر سنة أو كل الفترات لعرض الشهور جنب بعضها</p>
              )}
              {months.length > 0
                ? <MonthlyStatementTable labelHeader="المبالغ بالجنيه · النسبة من إجمالي إيراد العمود" columns={monthHeaders} rows={rows} />
                : <p className="text-sm text-gray-500 py-8 text-center">لا توجد إيرادات أو مصروفات في الفترة المختارة</p>}
            </>
          ) : <>
          {/* Revenue by account */}
          <div className="mb-6">
            <h3 className="text-sm font-bold text-gray-900 mb-2">الإيرادات</h3>
            <div className="divide-y divide-gray-50">
              {revSources.map((r, i) => (
                <div key={i} className="flex justify-between items-center py-2 pr-2">
                  <span className="text-sm text-gray-600"><CodeBadge code={r.code} />{r.name}</span>
                  <span className="text-sm font-medium text-emerald-600">{formatCurrency(r.amount)}<Share amount={r.amount} revenue={s.totalRevenue} /></span>
                </div>
              ))}
              <div className="flex justify-between items-center py-3 border-t border-gray-200 mt-1">
                <span className="text-sm font-bold text-gray-900">إجمالي الإيرادات</span>
                <span className="text-sm font-bold text-emerald-700">{formatCurrency(s.totalRevenue)}<Share amount={s.totalRevenue} revenue={s.totalRevenue} /></span>
              </div>
            </div>
          </div>

          {/* Expenses by account */}
          <div className="mb-6">
            <h3 className="text-sm font-bold text-gray-900 mb-2">المصروفات</h3>
            <div className="divide-y divide-gray-50">
              {expCats.map((e, i) => (
                <div key={i} className="flex justify-between items-center py-2 pr-2">
                  <span className="text-sm text-gray-600"><CodeBadge code={e.code} />{e.name}</span>
                  <span className="text-sm font-medium text-red-500">({formatCurrency(e.amount)})<Share amount={e.amount} revenue={s.totalRevenue} /></span>
                </div>
              ))}
              <div className="flex justify-between items-center py-3 border-t border-gray-200 mt-1">
                <span className="text-sm font-bold text-gray-900">إجمالي المصروفات</span>
                <span className="text-sm font-bold text-red-600">({formatCurrency(s.totalExpenses)})<Share amount={s.totalExpenses} revenue={s.totalRevenue} /></span>
              </div>
            </div>
          </div>

          {/* Net profit */}
          <div className={cn('flex justify-between items-center py-4 px-3 -mx-3 rounded-lg', s.netProfit >= 0 ? 'bg-emerald-50' : 'bg-red-50')}>
            <span className="text-base font-bold text-gray-900">صافي الربح</span>
            <span className={cn('text-lg font-bold', s.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700')}>{formatCurrency(s.netProfit)}</span>
          </div>
          <div className="flex justify-between items-center py-2 pr-2">
            <span className="text-sm text-gray-500">هامش صافي الربح</span>
            <span className="text-sm text-gray-500">{s.netMargin.toFixed(1)}%</span>
          </div>
          </>}
        </div>

        {/* Waterfall Chart */}
        {s.totalRevenue > 0 && (
          <div className="bg-white rounded-xl border border-gray-100 p-6">
            <h3 className="font-semibold text-gray-900 mb-4">مسار تكوين الربح (Waterfall)</h3>
            <WaterfallChart steps={waterfallSteps} />
            <div className="flex gap-6 mt-3 justify-center text-xs text-gray-500">
              <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-indigo-500 inline-block" /> إيرادات</span>
              <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-red-500 inline-block" /> مصروفات</span>
              <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded bg-sky-500 inline-block" /> صافي الربح</span>
            </div>
          </div>
        )}

        {/* Monthly Breakdown */}
        <div className="bg-white rounded-xl border border-gray-100 p-6">
          <h3 className="font-semibold text-gray-900 mb-4">التوزيع الشهري</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-gray-400 text-xs">
                  <th className="text-right pb-3 font-medium">الشهر</th>
                  <th className="text-left pb-3 font-medium">الإيرادات</th>
                  <th className="text-left pb-3 font-medium">المصروفات</th>
                  <th className="text-left pb-3 font-medium">صافي الربح</th>
                  <th className="text-left pb-3 font-medium">الاتجاه</th>
                </tr>
              </thead>
              <tbody>
                {monthly.map((m, i) => (
                  <tr key={i} className="border-b border-gray-50 hover:bg-gray-50">
                    <td className="py-2.5 font-medium text-gray-700">{m.label}</td>
                    <td className="py-2.5 text-left text-emerald-600">{formatCurrency(m.revenue)}</td>
                    <td className="py-2.5 text-left text-red-500">{formatCurrency(m.expenses)}</td>
                    <td className={cn('py-2.5 text-left font-semibold', m.netProfit >= 0 ? 'text-blue-600' : 'text-red-600')}>
                      {formatCurrency(m.netProfit)}
                    </td>
                    <td className="py-2.5 text-left">
                      {m.netProfit >= 0 ? <TrendingUp className="w-4 h-4 text-emerald-500" /> : <TrendingDown className="w-4 h-4 text-red-500" />}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-gray-50 font-bold">
                  <td className="py-3 text-gray-900">الإجمالي</td>
                  <td className="py-3 text-left text-emerald-700">{formatCurrency(s.totalRevenue)}</td>
                  <td className="py-3 text-left text-red-600">{formatCurrency(s.totalExpenses)}</td>
                  <td className={cn('py-3 text-left', s.netProfit >= 0 ? 'text-blue-700' : 'text-red-700')}>{formatCurrency(s.netProfit)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </AppShell>
  )
}
