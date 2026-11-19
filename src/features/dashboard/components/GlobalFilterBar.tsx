import { useMemo, useState } from 'react'
import { Check, Filter, Plus, RotateCcw, X } from 'lucide-react'
import type { DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { ActiveFilterState, DashboardFilterConfig } from '@/domain/filter.types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  applyFilters,
  countActiveFilters,
  getAvailableFilterConfigs,
  getCategoryOptions,
  withoutFieldFilters,
} from '@/services/filter.service'
import { cn } from '@/lib/utils'

function CategorySlicer({
  filter, column, filters, rows, state, onChange,
}: {
  filter: DashboardFilterConfig
  column: DatasetColumn
  filters: DashboardFilterConfig[]
  rows: DatasetRow[]
  state: ActiveFilterState
  onChange: (state: ActiveFilterState) => void
}) {
  const [search, setSearch] = useState('')
  const selected = state.categoryValues[filter.fieldId] ?? []
  const options = useMemo(
    () => Array.from(new Set([...getCategoryOptions(rows, filter.fieldId), ...(state.categoryValues[filter.fieldId] ?? [])])),
    [rows, filter.fieldId, state.categoryValues],
  )
  const available = useMemo(() => new Set(getCategoryOptions(
    applyFilters(rows, filters, withoutFieldFilters(state, [filter.fieldId])),
    filter.fieldId,
  )), [rows, filters, state, filter.fieldId])
  const visible = options.filter((option) => option.toLocaleLowerCase('id-ID').includes(search.toLocaleLowerCase('id-ID')))

  function toggle(option: string) {
    const next = selected.includes(option)
      ? selected.filter((value) => value !== option)
      : [...selected, option]
    onChange({ ...state, categoryValues: { ...state.categoryValues, [filter.fieldId]: next } })
  }

  return (
    <section className="rounded-xl bg-card p-3 text-card-foreground" aria-label={`Slicer ${filter.label}`}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold text-primary">{column.displayName}</h3>
        <button
          type="button"
          onClick={() => onChange(withoutFieldFilters(state, [filter.fieldId]))}
          disabled={selected.length === 0}
          aria-label={`Hapus filter ${filter.label}`}
          className="rounded p-1 text-muted-foreground hover:bg-secondary disabled:opacity-30 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-3.5" />
        </button>
      </div>
      {options.length > 8 ? (
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Cari nilai…"
          aria-label={`Cari nilai ${filter.label}`}
          className="mb-2 h-8 text-xs"
        />
      ) : null}
      <div className="max-h-64 space-y-1 overflow-y-auto p-0.5">
        <button
          type="button"
          aria-pressed={selected.length === 0}
          onClick={() => onChange(withoutFieldFilters(state, [filter.fieldId]))}
          className={cn('slicer-tile', selected.length === 0 && 'slicer-tile-selected')}
        >
          <span>Semua nilai</span>
          {selected.length === 0 ? <Check className="size-3.5 shrink-0" /> : null}
        </button>
        {visible.map((option) => {
          const active = selected.includes(option)
          const unavailable = !available.has(option) && !active
          return (
            <button
              key={option}
              type="button"
              aria-label={`Filter ${filter.label}: ${option}`}
              aria-pressed={active}
              disabled={unavailable}
              onClick={() => toggle(option)}
              className={cn('slicer-tile', active && 'slicer-tile-selected')}
            >
              <span className="min-w-0 break-words whitespace-pre-wrap">{option}</span>
              {active ? <Check className="size-3.5 shrink-0" /> : null}
            </button>
          )
        })}
        {visible.length === 0 ? <p className="p-2 text-xs text-muted-foreground">Tidak ada nilai yang cocok.</p> : null}
      </div>
      <p className="mt-2 text-[10px] text-muted-foreground">
        {selected.length > 0 ? `${selected.length} dipilih · klik lagi untuk melepas` : 'Bisa pilih lebih dari satu nilai'}
        {column.distinctCount > 100 ? ' · 100 nilai pertama ditampilkan' : ''}
      </p>
    </section>
  )
}

export function GlobalFilterBar({
  filters, columns, rows, state, onChange, onReset, onAddFilter,
}: {
  filters: DashboardFilterConfig[]
  columns: DatasetColumn[]
  rows: DatasetRow[]
  state: ActiveFilterState
  onChange: (state: ActiveFilterState) => void
  onReset: () => void
  onAddFilter: (filter: DashboardFilterConfig) => void
}) {
  const activeCount = countActiveFilters(state)
  const available = getAvailableFilterConfigs(columns).filter(
    (candidate) => !filters.some((filter) => filter.fieldId === candidate.fieldId),
  )
  const categoryFilters = filters.filter((filter) => filter.kind === 'category')

  return (
    <aside className="dashboard-slicers" aria-label="Panel slicer">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold"><Filter className="size-4" /> Slicer</h2>
        <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px]" aria-live="polite">{activeCount} aktif</span>
      </div>
      <p className="text-xs text-blue-100">Pilih nilai untuk memfilter dashboard.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
        {categoryFilters.map((filter) => {
          const column = columns.find((item) => item.id === filter.fieldId)
          return column ? (
            <CategorySlicer key={filter.id} filter={filter} column={column} filters={filters} rows={rows} state={state} onChange={onChange} />
          ) : null
        })}
      </div>
      {categoryFilters.length === 0 ? <p className="text-xs text-blue-100">Tambahkan kolom kategori sebagai slicer.</p> : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="w-full" disabled={available.length === 0} data-export-exclude>
            <Plus className="size-3.5" /> Tambah slicer
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="max-h-72 overflow-auto">
          {available.map((filter) => (
            <DropdownMenuItem key={filter.id} onSelect={() => onAddFilter(filter)}>{filter.label}</DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        variant="ghost"
        size="sm"
        disabled={activeCount === 0}
        onClick={onReset}
        className="w-full text-white hover:bg-white/10 hover:text-white"
        data-export-exclude
      >
        <RotateCcw className="size-3.5" /> Reset semua filter
      </Button>
    </aside>
  )
}
