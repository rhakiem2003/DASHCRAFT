import { useMemo, useState } from 'react'
import { CalendarDays, ChevronDown, RotateCcw } from 'lucide-react'
import { Popover as PopoverPrimitive } from 'radix-ui'
import type { DatasetRow } from '@/domain/dataset.types'
import type { ActiveFilterState, DashboardFilterConfig, TimelineLevel, TimelinePeriod } from '@/domain/filter.types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { getTimelinePeriods, withoutFieldFilters } from '@/services/filter.service'

const LEVELS: Array<{ value: TimelineLevel; label: string }> = [
  { value: 'year', label: 'Tahun' },
  { value: 'quarter', label: 'Kuartal' },
  { value: 'month', label: 'Bulan' },
]

export function TimelineSlicer({ filter, rows, state, onChange }: {
  filter: DashboardFilterConfig
  rows: DatasetRow[]
  state: ActiveFilterState
  onChange: (state: ActiveFilterState) => void
}) {
  const [level, setLevel] = useState<TimelineLevel>('month')
  const [rangeMode, setRangeMode] = useState(false)
  const [anchor, setAnchor] = useState<TimelinePeriod | null>(null)
  const periods = useMemo(() => getTimelinePeriods(rows, filter.fieldId, level), [rows, filter.fieldId, level])
  const range = state.dateRanges[filter.fieldId] ?? {}
  const active = Boolean(range.start || range.end)
  const currentAnchor = anchor?.start === range.start && anchor?.end === range.end ? anchor : null

  function compactPeriodLabel(period: TimelinePeriod): string {
    if (level === 'year') return period.key.slice(-2)
    if (level === 'quarter') return `${period.key.slice(5)} '${period.key.slice(2, 4)}`
    const [year, month] = period.key.split('-')
    const monthName = new Intl.DateTimeFormat('id-ID', { month: 'short' }).format(new Date(Number(year), Number(month) - 1, 1))
    return `${monthName} ${year?.slice(-2) ?? ''}`
  }

  function updateRange(next: { start?: string; end?: string }) {
    onChange({ ...state, dateRanges: { ...state.dateRanges, [filter.fieldId]: next } })
  }

  function choose(period: TimelinePeriod, extend: boolean) {
    if (rangeMode && currentAnchor) {
      updateRange({ start: period.start < currentAnchor.start ? period.start : currentAnchor.start, end: period.end > currentAnchor.end ? period.end : currentAnchor.end })
      setAnchor(null)
    } else if (extend && range.start && range.end) {
      updateRange({ start: period.start < range.start ? period.start : range.start, end: period.end > range.end ? period.end : range.end })
    } else if (!rangeMode && range.start === period.start && range.end === period.end) {
      onChange(withoutFieldFilters(state, [filter.fieldId]))
    } else {
      updateRange({ start: period.start, end: period.end })
      setAnchor(rangeMode ? period : null)
    }
  }

  const rangeLabel = active
    ? `${range.start ?? 'awal'} → ${range.end ?? 'akhir'}`
    : 'Semua periode'

  return (
    <section
      className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-border/60 px-4 py-1.5"
      aria-label={`Timeline ${filter.label}`}
      data-export-exclude
    >
      <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-semibold text-primary">
        <CalendarDays className="size-3.5 text-brand" />
        <span className="max-sm:hidden">Timeline · </span>{filter.label}
      </span>
      <div className="flex shrink-0 rounded-md border p-0.5" role="group" aria-label={`Kelompok timeline ${filter.label}`}>
        {LEVELS.map((item) => (
          <button
            key={item.value}
            type="button"
            aria-pressed={level === item.value}
            onClick={() => { setLevel(item.value); setAnchor(null) }}
            className={cn('rounded px-1.5 py-0.5 text-[10px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring', level === item.value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary')}
          >{item.label}</button>
        ))}
      </div>

      <div className="timeline-periods-inline flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5 max-sm:order-last max-sm:basis-full" role="group" aria-label={`Periode ${filter.label}`}>
        {periods.map((period) => {
          const selected = active && (!range.start || period.end >= range.start) && (!range.end || period.start <= range.end)
          return (
            <button
              key={period.key}
              type="button"
              aria-pressed={selected}
              aria-label={`Filter ${filter.label}: ${period.label}`}
              onClick={(event) => choose(period, event.shiftKey)}
              className={cn('shrink-0 whitespace-nowrap rounded border px-2 py-0.5 text-[11px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', selected ? 'border-brand bg-brand text-white' : 'border-border bg-secondary/70 text-primary hover:border-brand/50')}
            >{compactPeriodLabel(period)}</button>
          )
        })}
        {periods.length === 0 ? <p className="text-[11px] text-muted-foreground">Tidak ada tanggal valid pada kolom ini.</p> : null}
      </div>

      {rangeMode ? (
        <span className="shrink-0 text-[10px] font-medium text-brand" aria-live="polite">
          {currentAnchor ? 'Pilih periode akhir…' : 'Klik periode awal, lalu akhir…'}
        </span>
      ) : null}

      <div className="flex shrink-0 items-center gap-1" data-export-exclude>
        <PopoverPrimitive.Root>
          <PopoverPrimitive.Trigger asChild>
            <Button size="sm" variant={active ? 'default' : 'outline'} className="h-7 gap-1 px-2 text-[11px]" aria-label={`Rentang tanggal ${filter.label}`}>
              {rangeLabel}
              <ChevronDown className="size-3" />
            </Button>
          </PopoverPrimitive.Trigger>
          <PopoverPrimitive.Portal>
            <PopoverPrimitive.Content
              align="end"
              sideOffset={6}
              className="z-50 w-64 rounded-lg border bg-popover p-3 text-popover-foreground shadow-lg outline-none"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <label htmlFor={`timeline-start-${filter.id}`} className="w-12 shrink-0 text-[11px] text-muted-foreground">Dari</label>
                  <Input id={`timeline-start-${filter.id}`} type="date" aria-label={`${filter.label} dari`} value={range.start ?? ''} max={range.end} onChange={(event) => { setAnchor(null); updateRange({ ...range, start: event.target.value || undefined }) }} className="h-8 min-w-0 flex-1 text-xs" />
                </div>
                <div className="flex items-center gap-2">
                  <label htmlFor={`timeline-end-${filter.id}`} className="w-12 shrink-0 text-[11px] text-muted-foreground">Sampai</label>
                  <Input id={`timeline-end-${filter.id}`} type="date" aria-label={`${filter.label} sampai`} value={range.end ?? ''} min={range.start} onChange={(event) => { setAnchor(null); updateRange({ ...range, end: event.target.value || undefined }) }} className="h-8 min-w-0 flex-1 text-xs" />
                </div>
                <Button
                  size="sm"
                  variant={rangeMode ? 'default' : 'outline'}
                  aria-pressed={rangeMode}
                  onClick={() => { setRangeMode(!rangeMode); setAnchor(null) }}
                  className="h-7 w-full text-[11px]"
                >Pilih rentang dari chip</Button>
                {rangeMode ? (
                  <p className="text-[10px] text-muted-foreground" aria-live="polite">
                    {currentAnchor ? 'Sekarang pilih periode akhir.' : 'Klik periode awal, lalu periode akhir. Semua periode di antaranya ikut dipilih.'}
                  </p>
                ) : null}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!active}
                  onClick={() => { onChange(withoutFieldFilters(state, [filter.fieldId])); setAnchor(null) }}
                  className="h-7 w-full text-[11px]"
                ><RotateCcw className="size-3" /> Reset rentang</Button>
              </div>
            </PopoverPrimitive.Content>
          </PopoverPrimitive.Portal>
        </PopoverPrimitive.Root>
        {active ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => { onChange(withoutFieldFilters(state, [filter.fieldId])); setAnchor(null) }}
            aria-label={`Reset timeline ${filter.label}`}
            className="h-7 px-1.5"
          ><RotateCcw className="size-3.5" /></Button>
        ) : null}
      </div>
    </section>
  )
}
