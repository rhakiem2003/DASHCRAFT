import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Box, CalendarDays, Check, FileSpreadsheet, LayoutDashboard, LineChart,
  PanelLeftOpen, Pencil, Pin, PinOff, Plus, SlidersHorizontal, Type, Settings2,
  Grid3X3, Magnet, Undo2, Redo2, RotateCcw, Save,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { BentoPresetId, ChartRecommendation, ChartSpec } from '@/domain/dashboard.types'
import type { Dataset } from '@/domain/dataset.types'
import type { ActiveFilterState, DashboardFilterConfig } from '@/domain/filter.types'
import { BENTO_PRESET_OPTIONS } from '@/services/bento.service'
import { getSavedCustomLayouts } from '@/services/saved-layouts.service'
import { AddVisualDialog } from './AddVisualDialog'
import { GlobalFilterBar } from './GlobalFilterBar'
import { TimelineSlicer } from './TimelineSlicer'

export function DashboardWorkspaceSidebar({
  dataset,
  dashboardName,
  onRename,
  bentoPreset,
  onPresetChange,
  editMode,
  onEditModeChange,
  dateFilters,
  filters,
  filterState,
  onFilterChange,
  onResetFilters,
  onAddFilter,
  kpiCount,
  chartCount,
  existingCharts,
  onAddKpi,
  onAddChart,
  onAddSuggestedChart,
  onAddTextbox,
  onAddContainer,
  onSaveCustomLayout,
  onGridToggle,
  showGrid,
  onSnapToggle,
  snapToGrid,
  onUndo,
  canUndo,
  onRedo,
  canRedo,
  onResetLayout,
  onSaveLayout,
  onSaveAndView,
}: {
  dataset: Dataset
  dashboardName: string
  onRename: (name: string) => void
  layoutMode: 'bento' | 'freeform'
  onLayoutModeChange: (mode: 'bento' | 'freeform') => void
  bentoPreset: BentoPresetId
  onPresetChange: (preset: BentoPresetId) => void
  editMode: boolean
  onEditModeChange: (editing: boolean) => void
  dateFilters: DashboardFilterConfig[]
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
  onAddTextbox?: () => void
  onAddContainer?: () => void
  onSaveCustomLayout?: (name: string) => void
  onGridToggle?: () => void
  showGrid?: boolean
  onSnapToggle?: () => void
  snapToGrid?: boolean
  onUndo?: () => void
  canUndo?: boolean
  onRedo?: () => void
  canRedo?: boolean
  onResetLayout?: () => void
  onSaveLayout?: () => void
  onSaveAndView?: () => void
}) {
  const [pinned, setPinned] = useState(false)
  const [galleryOpen, setGalleryOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [nameDraft, setNameDraft] = useState(dashboardName)
  const [activeSidebarTab, setActiveSidebarTab] = useState<'tampilan' | 'filter'>('tampilan')
  const [activeFilterView, setActiveFilterView] = useState<'tanggal' | 'data'>('tanggal')
  const [selectedDateFilterId, setSelectedDateFilterId] = useState('')
  const [customLayouts, setCustomLayouts] = useState(() => getSavedCustomLayouts())
  const activeDateFilter = dateFilters.find((filter) => filter.id === selectedDateFilterId) ?? dateFilters[0]
  const activeDateCount = dateFilters.filter((filter) => {
    const range = filterState.dateRanges[filter.fieldId]
    return Boolean(range?.start || range?.end)
  }).length
  const activeCategoryCount = filters.filter((filter) =>
    filter.kind === 'category' && (filterState.categoryValues[filter.fieldId] ?? []).length > 0,
  ).length

  const presetOptions = [
    ...BENTO_PRESET_OPTIONS,
    ...customLayouts.map((layout) => ({
      id: layout.id as BentoPresetId,
      label: `Custom: ${layout.name}`,
      hint: 'Layout tersimpan',
    })),
  ]

  function commitRename() {
    const nextName = nameDraft.trim()
    if (nextName) onRename(nextName)
    else setNameDraft(dashboardName)
    setRenaming(false)
  }

  return (
    <aside className={cn('dashboard-workspace-sidebar', pinned && 'dashboard-workspace-sidebar-pinned')} aria-label="Panel dashboard" data-export-exclude>
      <div className="dashboard-workspace-sidebar-surface">
        <div className="flex items-start justify-between gap-2 border-b px-3 py-3">
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <LayoutDashboard className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              {renaming ? (
                <input
                  autoFocus
                  value={nameDraft}
                  aria-label="Nama dashboard"
                  onChange={(event) => setNameDraft(event.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') commitRename()
                    if (event.key === 'Escape') { setNameDraft(dashboardName); setRenaming(false) }
                  }}
                  className="h-7 w-full rounded-md border border-brand/40 bg-card px-2 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => { setNameDraft(dashboardName); setRenaming(true) }}
                  className="group flex max-w-full items-center gap-1 text-left text-sm font-semibold hover:text-brand"
                  title="Klik untuk mengganti nama dashboard"
                >
                  <span className="truncate">{dashboardName}</span>
                  <Pencil className="size-3 shrink-0 opacity-0 group-hover:opacity-60" />
                </button>
              )}
              <p className="mt-0.5 truncate text-[10px] text-muted-foreground" title={dataset.sourceFileName}>
                {dataset.sourceFileName}
              </p>
            </div>
          </div>
          <Button size="icon-sm" variant="ghost" aria-pressed={pinned} onClick={() => setPinned((current) => !current)} aria-label={pinned ? 'Lepas pin sidebar' : 'Pin sidebar terbuka'} title={pinned ? 'Lepas pin' : 'Pin sidebar'}>
            {pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
          </Button>
        </div>

        <div className="dashboard-workspace-sidebar-scroll">
          <div className="flex border-b">
            <button
              className={cn("flex-1 px-4 py-2 text-xs font-medium border-b-2", activeSidebarTab === 'tampilan' ? "border-brand text-brand" : "border-transparent")}
              onClick={() => setActiveSidebarTab('tampilan')}
            >
              Tampilan
            </button>
            <button
              className={cn("flex-1 px-4 py-2 text-xs font-medium border-b-2", activeSidebarTab === 'filter' ? "border-brand text-brand" : "border-transparent")}
              onClick={() => setActiveSidebarTab('filter')}
            >
              Filter / Slicer
            </button>
          </div>

            {activeSidebarTab === 'tampilan' ? (
              <>
                <section className="p-3 border-b bg-brand/[0.03]">
                  <div className="mb-3">
                    <h3 className="mb-2 text-xs font-semibold">Preset Layout</h3>
                    <select
                      aria-label="Preset layout"
                      value={bentoPreset}
                      onChange={(event) => onPresetChange(event.target.value as BentoPresetId)}
                      className="h-8 w-full rounded-md border border-border bg-card px-2 text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-brand"
                    >
                      {presetOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center justify-between bg-card p-2 rounded-md border shadow-sm">
                    <span className="font-medium text-[11px] flex items-center gap-2">
                      <Settings2 className="size-3.5 text-brand" /> Mode Edit
                    </span>
                    <div className="flex items-center gap-2">
                      <span className={cn(
                        "text-[9px] font-bold uppercase tracking-tighter",
                        editMode ? "text-brand" : "text-muted-foreground"
                      )}>
                        {editMode ? 'Aktif' : 'Nonaktif'}
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-label="Mode edit layout"
                        aria-checked={editMode}
                        onClick={() => onEditModeChange(!editMode)}
                        className={cn(
                          "w-7 h-4 rounded-full relative transition-colors",
                          editMode ? "bg-brand" : "bg-muted"
                        )}
                      >
                        <div className={cn(
                          "w-2.5 h-2.5 bg-white rounded-full absolute top-0.5 transition-all shadow-sm",
                          editMode ? "right-0.5" : "left-0.5"
                        )} />
                      </button>
                    </div>
                  </div>

                  {editMode && (
                    <div className="space-y-2 animate-in fade-in slide-in-from-top-1 duration-200 mt-3">
                      <div className="min-w-0 text-[10px] text-muted-foreground mb-2 px-1 leading-tight">
                        <span className="font-medium text-foreground">Edit layout Freeform</span>
                        <span className="ml-1">· Atur posisi dan ukuran widget sesuka Anda.</span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <Button
                          size="sm"
                          variant={showGrid ? 'default' : 'outline'}
                          className="h-7 text-[10px] gap-1"
                          onClick={onGridToggle}
                        >
                          <Grid3X3 className="size-3" /> Grid
                        </Button>
                        <Button
                          size="sm"
                          variant={snapToGrid ? 'default' : 'outline'}
                          className="h-7 text-[10px] gap-1"
                          onClick={onSnapToggle}
                        >
                          <Magnet className="size-3" /> Snap
                        </Button>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[10px] gap-1"
                          onClick={onUndo}
                          disabled={!canUndo}
                        >
                          <Undo2 className="size-3" /> Undo
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[10px] gap-1"
                          onClick={onRedo}
                          disabled={!canRedo}
                        >
                          <Redo2 className="size-3" /> Redo
                        </Button>
                      </div>

                      <Button
                        size="sm"
                        variant="outline"
                        className="w-full h-7 text-[10px] gap-1"
                        onClick={onResetLayout}
                      >
                        <RotateCcw className="size-3" /> Reset Layout
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        className="w-full h-7 text-[10px] mt-1 border border-dashed border-muted-foreground/30 hover:border-brand/50"
                        onClick={() => {
                          const name = prompt("Nama layout preset:")
                          if (name) {
                            onSaveCustomLayout?.(name)
                            setCustomLayouts(getSavedCustomLayouts())
                          }
                        }}
                      >
                        <Save className="size-3" /> Simpan sebagai Preset Baru
                      </Button>

                      <div className="flex gap-1.5 pt-1 border-t mt-2">
                        <Button
                          size="sm"
                          className="flex-1 h-8 text-[10px] font-bold shadow-sm"
                          onClick={onSaveLayout}
                        >
                          <Save className="size-3.5" /> Simpan
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1 h-8 text-[10px] font-bold border-brand/20 hover:bg-brand/[0.03]"
                          onClick={onSaveAndView}
                        >
                          <Check className="size-3.5" /> & View
                        </Button>
                      </div>
                    </div>
                  )}
                </section>

                <section className="p-3">
                  <h3 className="mb-2 text-xs font-semibold">Visual Data Sumber</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <Button size="sm" onClick={onAddKpi}><Plus className="size-3.5" />KPI ({kpiCount})</Button>
                    <Button size="sm" variant="outline" onClick={() => setGalleryOpen(true)}><LineChart className="size-3.5" />Grafik ({chartCount})</Button>
                    <Button size="sm" variant="outline" onClick={onAddTextbox}><Type className="size-3.5" />Teks Catatan</Button>
                    <Button size="sm" variant="outline" onClick={onAddContainer}><Box className="size-3.5" />Box Kosong</Button>
                  </div>
                </section>
              </>
            ) : (
            <section className="space-y-3 border-b p-3">
              <h3 className="text-xs font-semibold">Filter / Slicer</h3>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-secondary/70 p-1" role="tablist" aria-label="Jenis filter dashboard">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeFilterView === 'tanggal'}
                  onClick={() => setActiveFilterView('tanggal')}
                  className={cn('flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-2 text-[11px] font-medium transition-colors', activeFilterView === 'tanggal' ? 'bg-card text-brand shadow-sm' : 'text-muted-foreground hover:text-foreground')}
                >
                  <CalendarDays className="size-3.5 shrink-0" />
                  <span>Tanggal</span>
                  {activeDateCount > 0 ? <span className="rounded-full bg-brand/10 px-1.5 py-0.5 text-[9px]">{activeDateCount}</span> : null}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeFilterView === 'data'}
                  onClick={() => setActiveFilterView('data')}
                  className={cn('flex min-w-0 items-center justify-center gap-1.5 rounded-md px-2 py-2 text-[11px] font-medium transition-colors', activeFilterView === 'data' ? 'bg-card text-brand shadow-sm' : 'text-muted-foreground hover:text-foreground')}
                >
                  <SlidersHorizontal className="size-3.5 shrink-0" />
                  <span>Filter Data</span>
                  {activeCategoryCount > 0 ? <span className="rounded-full bg-brand/10 px-1.5 py-0.5 text-[9px]">{activeCategoryCount}</span> : null}
                </button>
              </div>

              {activeFilterView === 'tanggal' ? (
                <div className="space-y-3">
                  {dateFilters.length > 1 ? (
                    <div className="space-y-1">
                      <label htmlFor="dashboard-date-field" className="text-[10px] font-medium text-muted-foreground">Kolom tanggal</label>
                      <select
                        id="dashboard-date-field"
                        value={activeDateFilter?.id ?? ''}
                        onChange={(event) => setSelectedDateFilterId(event.target.value)}
                        className="h-8 w-full rounded-md border border-border bg-card px-2 text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-brand"
                      >
                        {dateFilters.map((filter) => <option key={filter.id} value={filter.id}>{filter.label}</option>)}
                      </select>
                    </div>
                  ) : null}
                  {activeDateFilter ? (
                    <TimelineSlicer
                      key={activeDateFilter.id}
                      filter={activeDateFilter}
                      rows={dataset.rows}
                      state={filterState}
                      onChange={onFilterChange}
                    />
                  ) : (
                    <div className="rounded-lg border border-dashed p-4 text-center">
                      <CalendarDays className="mx-auto mb-2 size-5 text-muted-foreground" />
                      <p className="text-xs font-medium">Belum ada kolom tanggal</p>
                      <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">Tambahkan kolom bertipe tanggal ke dataset untuk menggunakan filter periode.</p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {filters.length > 0 ? (
                    <GlobalFilterBar filters={filters} columns={dataset.columns} rows={dataset.rows} state={filterState} onChange={onFilterChange} onReset={onResetFilters} onAddFilter={onAddFilter} />
                  ) : (
                    <p className="text-[10px] text-muted-foreground italic">Tidak ada filter yang tersedia.</p>
                  )}
                </div>
              )}
            </section>
          )}

          <section className="p-3">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <p className="text-xs font-semibold">Data sumber</p>
                <p className="truncate text-[10px] text-muted-foreground" title={dataset.sourceFileName}>{dataset.sourceFileName}</p>
                <p className="text-[10px] text-muted-foreground">{dataset.rowCount.toLocaleString('id-ID')} baris · {dataset.columns.length} kolom</p>
              </div>
            </div>
            <Link to={'/data-preview/' + dataset.id} className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline">
              Preview & kelola data <FileSpreadsheet className="size-3" />
            </Link>
          </section>
        </div>
      </div>
      <Button className="dashboard-workspace-sidebar-grip" size="icon-sm" variant="outline" onClick={() => setPinned((current) => !current)} aria-label={pinned ? 'Sembunyikan sidebar otomatis' : 'Buka sidebar'} title={pinned ? 'Lepas pin sidebar' : 'Buka sidebar'}>
        <PanelLeftOpen className="size-4" />
      </Button>

      <AddVisualDialog open={galleryOpen} onOpenChange={setGalleryOpen} dataset={dataset} existing={existingCharts} onAdd={onAddSuggestedChart} onAddBlank={onAddChart} />
    </aside>
  )
}
