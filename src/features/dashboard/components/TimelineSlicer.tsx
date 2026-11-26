import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { CalendarDays, RotateCcw } from 'lucide-react'
import type { DatasetRow } from '@/domain/dataset.types'
import type { ActiveFilterState, DashboardFilterConfig, TimelineLevel, TimelinePeriod } from '@/domain/filter.types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { getTimelinePeriods, isValidDateRange, withoutFieldFilters } from '@/services/filter.service'

const LEVELS: Array<{ value: TimelineLevel; label: string }> = [
  { value: 'month', label: 'Bulan' },
  { value: 'quarter', label: 'Kuartal' },
  { value: 'year', label: 'Tahun' },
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
    return period.label
  }

  function updateRange(next: { start?: string; end?: string }) {
    if (!isValidDateRange(next)) {
      toast.error('Rentang tanggal tidak valid', {
        description: 'Tanggal awal harus sama atau lebih awal dari tanggal akhir.',
      })
      return
    }
    onChange({ ...state, dateRanges: { ...state.dateRanges, [filter.fieldId]: next } })
  }

  function choose(period: TimelinePeriod, extend: boolean) {
    if (rangeMode && currentAnchor) {
      updateRange({
        start: period.start < currentAnchor.start ? period.start : currentAnchor.start,
        end: period.end > currentAnchor.end ? period.end : currentAnchor.end,
      })
      setAnchor(null)
    } else if (extend && range.start && range.end) {
      updateRange({
        start: period.start < range.start ? period.start : range.start,
        end: period.end > range.end ? period.end : range.end,
      })
    } else if (!rangeMode && range.start === period.start && range.end === period.end) {
      onChange(withoutFieldFilters(state, [filter.fieldId]))
    } else {
      updateRange({ start: period.start, end: period.end })
      setAnchor(rangeMode ? period : null)
    }
  }

  function resetRange() {
    onChange(withoutFieldFilters(state, [filter.fieldId]))
    setAnchor(null)
    setRangeMode(false)
  }

  const rangeLabel = active
    ? `${range.start ?? 'Awal'} – ${range.end ?? 'Akhir'}`
    : 'Semua periode'

  return (
    <section className="space-y-3" aria-label={`Filter tanggal ${filter.label}`} data-export-exclude>
      <div className="rounded-lg border bg-card p-3 shadow-xs">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <CalendarDays className="size-4 shrink-0 text-brand" />
            <span className="truncate text-xs font-semibold">{filter.label}</span>
          </div>
          <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium', active ? 'bg-brand/10 text-brand' : 'bg-secondary text-muted-foreground')}>
            {active ? 'Terfilter' : 'Semua data'}
          </span>
        </div>
        <p className="break-words text-[11px] font-medium text-muted-foreground" aria-live="polite">{rangeLabel}</p>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold">Kelompok periode</span>
          <span className="text-[10px] text-muted-foreground">{periods.length} periode</span>
        </div>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-secondary/70 p-1" role="group" aria-label={`Kelompok timeline ${filter.label}`}>
          {LEVELS.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={level === item.value}
              onClick={() => { setLevel(item.value); setAnchor(null) }}
              className={cn('rounded-md px-2 py-1.5 text-[11px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', level === item.value ? 'bg-card text-brand shadow-sm' : 'text-muted-foreground hover:text-foreground')}
            >{item.label}</button>
          ))}
        </div>
        <div className="grid max-h-56 grid-cols-3 gap-1.5 overflow-y-auto pr-1" role="group" aria-label={`Periode ${filter.label}`}>
          {periods.map((period) => {
            const selected = active && (!range.start || period.end >= range.start) && (!range.end || period.start <= range.end)
            return (
              <button
                key={period.key}
                type="button"
                aria-pressed={selected}
                aria-label={`Filter ${filter.label}: ${period.label}`}
                onClick={(event) => choose(period, event.shiftKey)}
                className={cn('min-w-0 rounded-md border px-1.5 py-2 text-[11px] font-medium leading-tight outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring', selected ? 'border-brand bg-brand text-white' : 'border-border bg-card text-foreground hover:border-brand/50 hover:bg-brand/5')}
              >{compactPeriodLabel(period)}</button>
            )
          })}
          {periods.length === 0 ? (
            <p className="col-span-3 rounded-md border border-dashed p-3 text-center text-[11px] text-muted-foreground">
              Tidak ada tanggal valid pada kolom ini.
            </p>
          ) : null}
        </div>
        {rangeMode ? (
          <p className="text-[10px] font-medium text-brand" aria-live="polite">
            {currentAnchor ? 'Pilih periode akhir untuk melengkapi rentang.' : 'Pilih periode awal, lalu periode akhir.'}
          </p>
        ) : null}
        <Button
          size="sm"
          variant={rangeMode ? 'default' : 'outline'}
          aria-pressed={rangeMode}
          onClick={() => { setRangeMode((current) => !current); setAnchor(null) }}
          className="h-8 w-full text-[11px]"
          disabled={periods.length < 2}
        >{rangeMode ? 'Batalkan pemilihan rentang' : 'Pilih rentang dari periode'}</Button>
      </div>

      <div className="space-y-2 rounded-lg border bg-card p-3">
        <div>
          <h3 className="text-xs font-semibold">Rentang tanggal khusus</h3>
          <p className="mt-0.5 text-[10px] text-muted-foreground">Tentukan tanggal awal dan akhir secara langsung.</p>
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`timeline-start-${filter.id}`} className="text-[10px] font-medium text-muted-foreground">Dari tanggal</label>
          <Input
            id={`timeline-start-${filter.id}`}
            type="date"
            aria-label={`${filter.label} dari`}
            value={range.start ?? ''}
            max={range.end}
            onChange={(event) => { setAnchor(null); updateRange({ ...range, start: event.target.value || undefined }) }}
            className="h-8 w-full text-xs"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor={`timeline-end-${filter.id}`} className="text-[10px] font-medium text-muted-foreground">Sampai tanggal</label>
          <Input
            id={`timeline-end-${filter.id}`}
            type="date"
            aria-label={`${filter.label} sampai`}
            value={range.end ?? ''}
            min={range.start}
            onChange={(event) => { setAnchor(null); updateRange({ ...range, end: event.target.value || undefined }) }}
            className="h-8 w-full text-xs"
          />
        </div>
        <Button size="sm" variant="ghost" disabled={!active} onClick={resetRange} className="h-8 w-full text-[11px]">
          <RotateCcw className="size-3.5" /> Reset tanggal
        </Button>
      </div>
    </section>
  )
}
