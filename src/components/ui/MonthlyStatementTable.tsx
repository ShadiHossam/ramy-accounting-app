import { cn } from '@/lib/utils'
import { formatNumber } from '@/lib/financial-engine'
import CodeBadge from './CodeBadge'

export interface StatementRow {
  key: string
  label: string
  code?: string | number | null
  // null = no figure for that column (e.g. a margin with no revenue)
  values: (number | null)[]
  // Shown small under each value, e.g. its share of that column's revenue
  percents?: (number | null)[]
  kind?: 'line' | 'heading' | 'total' | 'grand'
  indent?: number
  format?: (n: number) => string
  tone?: 'income' | 'expense'
}

// One statement with a column per month. The label column stays pinned while the months scroll.
export default function MonthlyStatementTable({ labelHeader, columns, rows }: { labelHeader: string; columns: string[]; rows: StatementRow[] }) {
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <style>{'@media print { @page { size: landscape } }'}</style>
      <table className="w-full text-sm print:text-[9px]">
        <thead>
          <tr className="border-b border-gray-200 text-gray-500 text-xs">
            <th className="sticky right-0 bg-white text-right py-3 pl-4 font-medium print:static">{labelHeader}</th>
            {columns.map(c => <th key={c} className="text-left py-3 px-3 font-medium whitespace-nowrap print:px-1 print:text-[9px]">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map(row => {
            const bold = row.kind === 'total' || row.kind === 'grand'
            const bg = row.kind === 'grand' ? 'bg-gray-50' : 'bg-white'
            return (
              <tr key={row.key} className={cn('border-b', bold ? 'border-gray-200' : 'border-gray-50', bg)}>
                <td className={cn('sticky right-0 py-2 pl-4 min-w-[150px] sm:min-w-[240px] print:static print:min-w-0', bg,
                  row.kind === 'heading' ? 'pt-5 font-bold text-gray-900' : bold ? 'font-bold text-gray-900' : 'text-gray-600')}
                  style={{ paddingInlineStart: `${(row.indent ?? 0) * 16}px` }}>
                  <CodeBadge code={row.code} />{row.label}
                </td>
                {row.kind === 'heading' ? <td colSpan={columns.length} /> : row.values.map((v, i) => (
                  <td key={i} className={cn('py-2 px-3 print:px-1 text-left whitespace-nowrap tabular-nums', bold ? 'font-bold' : 'font-medium',
                    v !== null && v < 0 ? 'text-red-600' : row.tone === 'income' ? 'text-emerald-700' : row.tone === 'expense' ? 'text-red-500' : 'text-gray-900')}>
                    {v === null ? '—' : <bdi>{(row.format ?? formatNumber)(v)}</bdi>}
                    {row.percents?.[i] != null && <bdi className="block text-[11px] print:text-[8px] font-normal text-gray-500">{row.percents[i]!.toFixed(1)}%</bdi>}
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
