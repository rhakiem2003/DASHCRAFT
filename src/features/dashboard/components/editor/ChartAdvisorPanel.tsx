import { useState } from 'react'
import { Check, ChevronDown, Sparkles, TriangleAlert } from 'lucide-react'
import type { ChartWidgetConfig } from '@/domain/dashboard.types'
import type { DatasetColumn } from '@/domain/dataset.types'
import { cn } from '@/lib/utils'
import {
  adviceIdForSpec,
  adviseChartTypes,
  applyAdvice,
  describeColumnRole,
} from '@/services/chart-advisor.service'

const TOP_SUGGESTIONS = 4

export function ChartAdvisorPanel({
  widget,
  columns,
  rowCount,
  onChange,
}: {
  widget: ChartWidgetConfig
  columns: DatasetColumn[]
  rowCount: number
  onChange: (widget: ChartWidgetConfig) => void
}) {
  const [showRejected, setShowRejected] = useState(false)
  const category = columns.find((column) => column.id === widget.categoryFieldId)
  if (!category) return null

  const advice = adviseChartTypes(widget, columns, rowCount)
  const currentId = adviceIdForSpec(widget)
  const current = advice.find((item) => item.id === currentId)
  const suggestions = advice.filter((item) => item.suitable).slice(0, TOP_SUGGESTIONS)
  const rejected = advice.filter((item) => !item.suitable)

  return (
    <section className="space-y-2.5 rounded-lg border border-brand/20 bg-brand-soft/40 p-3">
      <div className="flex items-center gap-1.5">
        <Sparkles className="size-3.5 text-brand" />
        <p className="text-xs font-semibold">Rekomendasi visual</p>
      </div>
      <p className="text-[11px] text-muted-foreground">
        <span className="font-medium text-foreground">{category.displayName}</span> terbaca
        sebagai {describeColumnRole(category, rowCount).toLowerCase()}.
      </p>

      {current && !current.suitable ? (
        <div className="flex gap-2 rounded-md border border-warning/30 bg-warning-soft px-2.5 py-2 text-[11px]">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
          <p>
            <span className="font-medium">{current.label} kurang cocok:</span> {current.reason}
          </p>
        </div>
      ) : null}

      <div className="space-y-1.5">
        {suggestions.map((item, index) => {
          const active = item.id === currentId
          return (
            <button
              key={item.id}
              type="button"
              disabled={active}
              onClick={() => onChange({ ...applyAdvice(widget, item), description: item.reason })}
              className={cn(
                'w-full rounded-md border bg-card px-2.5 py-2 text-left transition-colors',
                active
                  ? 'border-brand/50 ring-1 ring-brand/30'
                  : 'hover:border-brand/40 hover:bg-secondary/60',
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium">
                  {item.label}
                  {index === 0 ? (
                    <span className="ml-1.5 rounded bg-brand px-1.5 py-0.5 text-[10px] font-medium text-white">
                      Terbaik
                    </span>
                  ) : null}
                </span>
                {active ? (
                  <span className="flex items-center gap-0.5 text-[10px] font-medium text-brand">
                    <Check className="size-3" />
                    Dipakai
                  </span>
                ) : (
                  <span className="text-[10px] text-muted-foreground">Pakai</span>
                )}
              </span>
              <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                {item.reason}
              </span>
            </button>
          )
        })}
      </div>

      {rejected.length > 0 ? (
        <div>
          <button
            type="button"
            onClick={() => setShowRejected((open) => !open)}
            className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
          >
            <ChevronDown
              className={cn('size-3 transition-transform', showRejected && 'rotate-180')}
            />
            Tidak disarankan ({rejected.length})
          </button>
          {showRejected ? (
            <ul className="mt-1.5 space-y-1">
              {rejected.map((item) => (
                <li key={item.id} className="text-[11px] leading-snug text-muted-foreground">
                  <span className="font-medium text-foreground">{item.label}:</span> {item.reason}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
