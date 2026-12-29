'use client'
import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import AppShell from '@/components/layout/AppShell'
import { useFinancialStore } from '@/store/financial-store'
import { formatCurrency, calcBalanceSheet, calcBalanceSheetByDates, monthColumns } from '@/lib/financial-engine'
import { Printer, AlertCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import CodeBadge from '@/components/ui/CodeBadge'
import MonthlyStatementTable, { StatementRow } from '@/components/ui/MonthlyStatementTable'
import StatementViewToggle, { StatementView } from '@/components/ui/StatementViewToggle'
import { BalanceSheetLine, BalanceSheetSection } from '@/lib/types'

export default function BalanceSheetPage() {
  const router = useRouter()
  const { entries, accounts, period } = useFinancialStore()

  // A balance sheet is a position at a point in time, so only the END of the selected period
  // matters: every account's running balance (opening balance included) up to that date. Capped at
  // the latest transaction so the page never claims a date the ledger doesn't reach yet.
  const asOfDate = useMemo(() => {
    if (entries.length === 0) return null
    const latest = entries.reduce((max, e) => e.entryDate > max ? e.entryDate : max, entries[0].entryDate)
    return period.endDate < latest ? period.endDate : latest
  }, [entries, period])

  const hasEntries = useMemo(() => asOfDate !== null && entries.some(e => e.entryDate <= asOfDate), [entries, asOfDate])

  const lines = useMemo(() =>
    asOfDate ? calcBalanceSheet(entries, accounts, asOfDate) : [],
    [entries, accounts, asOfDate]
  )

  const [view, setView] = useState<StatementView>('monthly')

  // One column per month-end inside the period (from the first month that has entries): the full
  // position at 31/8, 30/9, ... — the last column is asOfDate, same figures as the single view.
  const { columns, rows, unbalanced } = useMemo(() => {
    if (!asOfDate || !hasEntries) return { columns: [], rows: [] as StatementRow[], unbalanced: [] as string[] }
    const first = entries.reduce((min, e) => e.entryDate < min ? e.entryDate : min, entries[0].entryDate)
    const from = period.startDate > first ? period.startDate : first
    const dates = monthColumns(from < asOfDate ? from : asOfDate, asOfDate).map(m => m.endDate)
    const columns = dates.map(d => d.toLocaleDateString('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }))
    const data = calcBalanceSheetByDates(entries, accounts, dates)
    const toRow = ({ line, amounts }: typeof data[number]): StatementRow => ({
      key: line.id, label: line.label, code: line.code, values: amounts, indent: Math.max(line.depth - 1, 0),
      kind: line.id.startsWith('root-') || line.id === 'combined-liab-equity' ? 'grand' : line.isTotal ? 'total' : 'line',
    })
    const combined = data.filter(r => r.line.id === 'combined-liab-equity')
    const of = (section: BalanceSheetSection) => data.filter(r => r.line.section === section && !combined.includes(r)).map(toRow)
    const rows: StatementRow[] = [
      { key: 'h-assets', label: 'الأصول', kind: 'heading', values: [] },
      ...of('assets'),
      { key: 'h-liab', label: 'الالتزامات وحقوق الملكية', kind: 'heading', values: [] },
      ...of('liabilities'), ...of('equity'), ...combined.map(toRow),
    ]
    const assets = data.find(r => r.line.section === 'assets' && r.line.id.startsWith('root-'))
    const unbalanced = assets && combined[0]
      ? dates.flatMap((_, i) => {
          const diff = Math.abs(assets.amounts[i] - combined[0].amounts[i])
          return diff > 1 ? [`${columns[i]}: ${formatCurrency(diff)}`] : []
        })
      : []
    return { columns, rows, unbalanced }
  }, [entries, accounts, period, asOfDate, hasEntries])

  const bySection = (section: BalanceSheetSection) => lines.filter(l => l.section === section)

  // calcBalanceSheet tags every root-level grand-total line with id "root-<code>" and every
  // subtotal-group line with id "grp-<code>" — matching by that id prefix is exact and doesn't
  // depend on which Arabic spelling of "إجمالي/اجمالي" a label happens to use.
  const totalAssetsLine = useMemo(() =>
    bySection('assets').find(l => l.id.startsWith('root-')),
    [lines]
  )
  const totalLiabEquityLine = useMemo(() =>
    lines.find(l => l.id === 'combined-liab-equity'),
    [lines]
  )

  const diff = (totalAssetsLine?.amount ?? 0) - (totalLiabEquityLine?.amount ?? 0)

  if (lines.length === 0) {
    return (
      <AppShell title="الميزانية العمومية">
        <div className="flex flex-col items-center justify-center h-96 text-gray-400 bg-white rounded-xl border border-gray-100">
          <AlertCircle className="w-16 h-16 mb-4 opacity-50" />
          <p className="text-xl font-medium mb-2">لا توجد بيانات ميزانية</p>
          <p className="text-sm mb-6">ارفع ملف Excel يحتوي على شيتَي &quot;دليل الحسابات&quot; و&quot;قيود اليومية&quot;</p>
          <button onClick={() => router.push('/upload')} className="bg-emerald-600 text-white px-6 py-2.5 rounded-lg font-medium hover:bg-emerald-700">
            رفع ملف
          </button>
        </div>
      </AppShell>
    )
  }

  if (!hasEntries) {
    return (
      <AppShell title="الميزانية العمومية">
        <div className="flex flex-col items-center justify-center h-96 text-gray-400 bg-white rounded-xl border border-gray-100">
          <AlertCircle className="w-16 h-16 mb-4 opacity-50" />
          <p className="text-xl font-medium mb-2">لا توجد قيود حتى {asOfDate!.toLocaleDateString('ar-EG')}</p>
          <p className="text-sm">اختر فترة تنتهي في تاريخ أحدث</p>
        </div>
      </AppShell>
    )
  }

  return (
    <AppShell title="الميزانية العمومية">
      <div className="space-y-4">
        <div className="bg-white rounded-xl border border-gray-100 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-gray-500 text-sm">كما في {asOfDate!.toLocaleDateString('ar-EG')} — الأرصدة التراكمية حتى نهاية الفترة المختارة</p>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <StatementViewToggle view={view} onChange={setView} singleLabel="نهاية الفترة فقط" />
            <button onClick={() => window.print()} className="flex items-center gap-2 bg-gray-100 hover:bg-gray-200 px-4 py-2 rounded-lg text-sm font-medium transition-colors">
              <Printer className="w-4 h-4" /> طباعة الميزانية
            </button>
          </div>
        </div>

        {view === 'monthly' ? (
          <div className="bg-white rounded-xl border border-gray-100 p-6">
            {columns.length === 1 && (
              <p className="text-xs text-gray-500 mb-2 print:hidden">الفترة المختارة فيها شهر واحد — اختر سنة أو كل الفترات لعرض الشهور جنب بعضها</p>
            )}
            <MonthlyStatementTable labelHeader="المبالغ بالجنيه" columns={columns} rows={rows} />
            {unbalanced.length > 0 ? (
              <div className="mt-4 bg-red-50 border border-red-200 rounded-lg p-3 text-red-600 text-sm font-medium">
                <p>فرق الميزانية — البيانات في الملف الأصلي غير متوازنة:</p>
                {unbalanced.map(u => <p key={u}>{u}</p>)}
              </div>
            ) : (
              <div className="mt-4 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                <p className="text-emerald-600 text-sm font-medium">✓ الميزانية متوازنة في كل الشهور</p>
              </div>
            )}
          </div>
        ) : (

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Assets */}
          <div className="bg-white rounded-xl border border-gray-100 p-6">
            <h3 className="font-bold text-gray-900 text-base mb-4 pb-2 border-b">الأصول</h3>
            <div className="space-y-1">
              {bySection('assets').map((l, i) => <BalRow key={i} line={l} />)}
            </div>
          </div>

          {/* Liabilities & Equity */}
          <div className="bg-white rounded-xl border border-gray-100 p-6">
            <h3 className="font-bold text-gray-900 text-base mb-4 pb-2 border-b">الالتزامات وحقوق الملكية</h3>
            <div className="space-y-1">
              {bySection('liabilities').map((l, i) => <BalRow key={i} line={l} />)}
              {bySection('equity').map((l, i) => <BalRow key={i} line={l} />)}
            </div>

            {totalAssetsLine && totalLiabEquityLine && (
              Math.abs(diff) > 1 ? (
                <div className="mt-4 bg-red-50 border border-red-200 rounded-lg p-3">
                  <p className="text-red-600 text-sm font-medium">
                    فرق الميزانية: {formatCurrency(Math.abs(diff))} — البيانات في الملف الأصلي غير متوازنة
                  </p>
                </div>
              ) : (
                <div className="mt-4 bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                  <p className="text-emerald-600 text-sm font-medium">✓ الميزانية متوازنة</p>
                </div>
              )
            )}
          </div>
        </div>
        )}
      </div>
    </AppShell>
  )
}

function BalRow({ line }: { line: BalanceSheetLine }) {
  return (
    <div className={cn('flex justify-between items-center py-2', line.isTotal ? 'font-bold border-t border-gray-100 mt-1 pt-2' : '')}>
      <span className={cn('text-sm text-gray-700', line.isTotal ? 'font-bold' : '')} style={{ paddingInlineStart: `${Math.max(line.depth - 1, 0) * 16}px` }}>
        <CodeBadge code={line.code} />{line.label}
      </span>
      <span className={cn('text-sm font-medium min-w-[140px] text-left', line.amount >= 0 ? 'text-gray-900' : 'text-red-600')}>
        {formatCurrency(line.amount)}
      </span>
    </div>
  )
}
