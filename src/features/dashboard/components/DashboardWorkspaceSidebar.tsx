import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, Check, FileSpreadsheet, LayoutDashboard, LayoutGrid, LineChart, Pencil, Plus, Rows3, SlidersHorizontal, Maximize2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { BentoPresetId, ChartRecommendation, ChartSpec } from '@/domain/dashboard.types'
import type { Dataset } from '@/domain/dataset.types'
import type { ActiveFilterState, DashboardFilterConfig } from '@/domain/filter.types'
import { BENTO_PRESET_OPTIONS } from '@/services/bento.service'
import { AddVisualDialog } from './AddVisualDialog'
import { GlobalFilterBar } from './GlobalFilterBar'

export function DashboardWorkspaceSidebar({
  dataset, layoutMode, onLayoutModeChange, bentoPreset, onPresetChange, editMode, onEditModeChange,
  timelineAvailable, timelineOpen, timelineActive, onTimelineToggle,
  filters, filterState, onFilterChange, onResetFilters, onAddFilter,
  kpiCount, chartCount, existingCharts, onAddKpi, onAddChart, onAddSuggestedChart,
}: {
  dataset: Dataset
  layoutMode: 'flow' | 'bento' | 'freeform'
  onLayoutModeChange: (mode: 'flow' | 'bento' | 'freeform') => void
  bentoPreset: BentoPresetId
  onPresetChange: (preset: BentoPresetId) => void
  editMode: boolean
  onEditModeChange: (editing: boolean) => void
  timelineAvailable: boolean
  timelineOpen: boolean
  timelineActive: boolean
  onTimelineToggle: () => void
  filters: DashboardFilterConfig[]
  filterState: ActiveFilterState
  onFilterChange: (state: ActiveFilterState) => void
  onResetFilters: () => void
  onAddFilter: (filter: DashboardFilterConfig) => void
  kpiCount: number
  chartCount: number
  existingCharts: ChartSpec[]
  onAddKpi: () => void
  onAddChart: () => void
  onAddSuggestedChart: (recommendation: ChartRecommendation) => void
}) {
  const [galleryOpen, setGalleryOpen] = useState(false)

  return (
    <aside className="dashboard-left-sidebar" aria-label="Kontrol dashboard" data-export-exclude>
      <div className="dashboard-left-heading">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"><LayoutDashboard className="size-4" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Workspace</p>
          <p className="truncate text-sm font-semibold">Dashboard</p>
        </div>
      </div>

      <section className="dashboard-left-section">
        <span className="mb-2 block text-xs font-semibold text-foreground">Tampilan</span>
        <div className="grid grid-cols-3 gap-1 rounded-lg bg-secondary/70 p-1" role="group" aria-label="Mode layout">
          <button type="button" onClick={() => onLayoutModeChange('flow')} aria-pressed={layoutMode === 'flow'} className={cn('dashboard-layout-option', layoutMode === 'flow' && 'dashboard-layout-option-active')}><Rows3 className="size-4" /><span>Flow</span></button>
          <button type="button" onClick={() => onLayoutModeChange('bento')} aria-pressed={layoutMode === 'bento'} className={cn('dashboard-layout-option', layoutMode === 'bento' && 'dashboard-layout-option-active')}><LayoutGrid className="size-4" /><span>Bento</span></button>
          <button type="button" onClick={() => onLayoutModeChange('freeform')} aria-pressed={layoutMode === 'freeform'} className={cn('dashboard-layout-option', layoutMode === 'freeform' && 'dashboard-layout-option-active')}><Maximize2 className="size-4" /><span>Freeform</span></button>
        </div>
        {layoutMode === 'bento' ? <select aria-label="Preset layout Bento" value={bentoPreset} onChange={(event) => onPresetChange(event.target.value as BentoPresetId)} className="mt-2 h-8 w-full rounded-md border bg-card px-2 text-xs">{BENTO_PRESET_OPTIONS.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select> : null}
        <Button className="mt-2 w-full" size="sm" variant={editMode ? 'default' : 'outline'} aria-pressed={editMode} onClick={() => onEditModeChange(!editMode)}>
          {editMode ? <Check className="size-3.5" /> : <Pencil className="size-3.5" />}{editMode ? 'Selesai mengedit' : 'Edit dashboard'}
        </Button>
        {timelineAvailable ? <Button className="mt-2 w-full justify-start" size="sm" variant="outline" aria-pressed={timelineOpen} onClick={onTimelineToggle}><CalendarDays className="size-3.5" />Tanggal{timelineActive ? <span className="ml-auto size-2 rounded-full bg-brand" /> : null}{timelineOpen ? <X className="ml-auto size-3.5" /> : null}</Button> : null}
      </section>

      <section className="dashboard-left-section">
        <span className="mb-2 block text-xs font-semibold text-foreground">Tambah visual</span>
        <div className="grid grid-cols-2 gap-1.5">
          <Button size="sm" variant="outline" onClick={onAddKpi}><Plus className="size-3.5" /> KPI <span className="text-muted-foreground">({kpiCount})</span></Button>
          <Button size="sm" variant="outline" onClick={() => setGalleryOpen(true)}><LineChart className="size-3.5" /> Grafik <span className="text-muted-foreground">({chartCount})</span></Button>
        </div>
      </section>

      <section className="dashboard-left-section dashboard-data-source">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0"><p className="text-xs font-medium">Data sumber</p><p className="truncate text-[10px] text-muted-foreground" title={dataset.sourceFileName}>{dataset.sourceFileName}</p><p className="text-[10px] text-muted-foreground">{dataset.rowCount.toLocaleString('id-ID')} baris · {dataset.columns.length} kolom</p></div>
        </div>
        <Link to={'/data-preview/' + dataset.id} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline">Preview & kelola data <FileSpreadsheet className="size-3" /></Link>
      </section>

      {filters.length > 0 ? <details className="dashboard-left-section dashboard-filter-details">
        <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-semibold"><SlidersHorizontal className="size-3.5" /> Filter data</summary>
        <div className="mt-2"><GlobalFilterBar filters={filters} columns={dataset.columns} rows={dataset.rows} state={filterState} onChange={onFilterChange} onReset={onResetFilters} onAddFilter={onAddFilter} /></div>
      </details> : null}

      <AddVisualDialog open={galleryOpen} onOpenChange={setGalleryOpen} dataset={dataset} existing={existingCharts} onAdd={onAddSuggestedChart} onAddBlank={onAddChart} />
    </aside>
  )
}
