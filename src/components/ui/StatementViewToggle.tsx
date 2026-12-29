import { cn } from '@/lib/utils'

export type StatementView = 'monthly' | 'single'

export default function StatementViewToggle({ view, onChange, singleLabel }: { view: StatementView; onChange: (v: StatementView) => void; singleLabel: string }) {
  return (
    <div className="flex bg-gray-100 rounded-lg p-1 print:hidden">
      {([['monthly', 'شهر جنب شهر'], ['single', singleLabel]] as const).map(([key, label]) => (
        <button key={key} onClick={() => onChange(key)}
          className={cn('px-3 py-1.5 rounded-md text-sm font-medium transition-colors', view === key ? 'bg-white text-emerald-700 shadow-sm' : 'text-gray-500 hover:text-gray-700')}>
          {label}
        </button>
      ))}
    </div>
  )
}
