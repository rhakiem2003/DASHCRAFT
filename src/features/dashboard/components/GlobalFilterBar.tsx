import { useMemo, useState } from 'react'
import { Check, ChevronDown, Filter, Plus, RotateCcw, X } from 'lucide-react'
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

  const labelText = selected.length > 0
    ? `${selected.length} dipilih`
    : 'Semua nilai'

  return (
    <div className="flex items-center gap-1.5 rounded-lg bg-card p-2 text-card-foreground shadow-xs" aria-label={`Slicer ${filter.label}`}>
      <span className="min-w-0 shrink-0 text-xs font-semibold text-primary">{column.displayName}:</span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm" className="h-7 flex-1 justify-between px-2 text-xs font-normal">
            <span className="truncate">{labelText}</span>
            <ChevronDown className="size-3.5 shrink-0 opacity-60" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56 p-2">
          {options.length > 6 ? (
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari nilai…"
              aria-label={`Cari nilai ${filter.label}`}
              className="mb-2 h-7 text-xs"
            />
          ) : null}
          <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
            <button
              type="button"
              aria-pressed={selected.length === 0}
              onClick={() => onChange(withoutFieldFilters(state, [filter.fieldId]))}
              className={cn('slicer-tile w-full text-xs', selected.length === 0 && 'slicer-tile-selected')}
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
                  className={cn('slicer-tile w-full text-xs', active && 'slicer-tile-selected')}
                >
                  <span className="min-w-0 break-words whitespace-pre-wrap">{option}</span>
                  {active ? <Check className="size-3.5 shrink-0" /> : null}
                </button>
              )
            })}
            {visible.length === 0 ? <p className="p-2 text-xs text-muted-foreground">Tidak ada nilai yang cocok.</p> : null}
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
      {selected.length > 0 ? (
        <button
          type="button"
          onClick={() => onChange(withoutFieldFilters(state, [filter.fieldId]))}
          aria-label={`Hapus filter ${filter.label}`}
          className="rounded p-1 text-muted-foreground hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X className="size-3.5" />
        </button>
      ) : null}
    </div>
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
    <aside className="dashboard-slicers space-y-2 p-3" aria-label="Panel slicer">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Filter className="size-3.5" />
          <h2 className="text-xs font-semibold">Slicer</h2>
          {activeCount > 0 ? (
            <span className="rounded-full bg-brand/20 px-1.5 py-0.5 text-[9px] text-brand font-medium" aria-live="polite">{activeCount}</span>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          {activeCount > 0 ? (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onReset}
              title="Reset semua filter"
              aria-label="Reset semua filter"
              className="size-6 text-muted-foreground hover:text-foreground"
              data-export-exclude
            >
              <RotateCcw className="size-3" />
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" disabled={available.length === 0} title="Tambah slicer" aria-label="Tambah slicer" className="size-6 text-muted-foreground hover:text-foreground" data-export-exclude>
                <Plus className="size-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-72 overflow-auto">
              {available.map((filter) => (
                <DropdownMenuItem key={filter.id} onSelect={() => onAddFilter(filter)}>{filter.label}</DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div className="space-y-1.5">
        {categoryFilters.map((filter) => {
          const column = columns.find((item) => item.id === filter.fieldId)
          return column ? (
            <CategorySlicer key={filter.id} filter={filter} column={column} filters={filters} rows={rows} state={state} onChange={onChange} />
          ) : null
        })}
      </div>
    </aside>
  )
}
