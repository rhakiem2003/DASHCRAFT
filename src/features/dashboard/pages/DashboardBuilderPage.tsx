import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Info, LayoutDashboard, LineChart } from 'lucide-react'
import { PageContainer } from '@/components/layout/PageContainer'
import { EmptyState } from '@/components/common/EmptyState'
import { LoadingState } from '@/components/common/LoadingState'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Button } from '@/components/ui/button'
import { DashboardActionSidebar } from '../components/DashboardActionSidebar'
import { DashboardVisualGrid } from '../components/DashboardVisualGrid'
import { WidgetEditorPanel } from '../components/WidgetEditorPanel'
import { WidgetCodeDialog } from '../components/WidgetCodeDialog'
import { TimelineSlicer } from '../components/TimelineSlicer'
import { ExcelVbaExportDialog } from '../components/ExcelVbaExportDialog'
import { DashboardWorkspaceSidebar } from '../components/DashboardWorkspaceSidebar'
import { DashboardSheetBar } from '../components/DashboardSheetBar'
import { canvasBackgroundTone, makeCanvasBackgroundStyle, makeDashboardThemeStyle, readDashboardThemeColors, type DashboardThemeColors } from '@/services/dashboard-theme.service'
import { useDashboardExport } from '../hooks/useDashboardExport'
import { useDashboardWorkspace } from '../hooks/useDashboardWorkspace'
import { useDashboardStore } from '@/state/dashboard-store'
import { useMediaQuery } from '@/lib/use-media-query'
import { applyBentoPreset } from '@/services/bento.service'
import { ensureFreeformPositions } from '@/services/freeform-layout.service'
import { saveWorkspace } from '@/db/persistence.service'
import { isAutoChartReason } from '@/services/recommendation.service'
import type { BentoPresetId, BentoSpan, DashboardWidget } from '@/domain/dashboard.types'
import { isDefaultRowCountKpi } from '@/state/dashboard-widgets'
import { db } from '@/db/database'

export function DashboardBuilderPage() {
  const workspace = useDashboardWorkspace()
  const store = useDashboardStore()
  const navigate = useNavigate()
  const wideScreen = useMediaQuery('(min-width: 1024px)')
  const { dashboardId = '' } = useParams<{ dashboardId: string }>()
  const storedDashboardTabs = useLiveQuery(
    () => db.dashboards.where('datasetId').equals(workspace.dataset?.id ?? '').toArray(),
    [workspace.dataset?.id],
  )
  const dashboardTabs = useMemo(() => {
    const items = new Map<string, { id: string; name: string; createdAt: string }>()
    for (const item of storedDashboardTabs ?? []) items.set(item.id, { id: item.id, name: item.name, createdAt: item.createdAt })
    for (const item of store.dashboards.filter((entry) => entry.datasetId === workspace.dataset?.id)) {
      items.set(item.id, { id: item.id, name: item.name, createdAt: item.createdAt })
    }
    if (workspace.dashboard && !items.has(workspace.dashboard.id)) {
      items.set(workspace.dashboard.id, { id: workspace.dashboard.id, name: workspace.dashboard.name, createdAt: workspace.dashboard.createdAt })
    }
    return [...items.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  }, [storedDashboardTabs, store.dashboards, workspace.dataset?.id, workspace.dashboard])
  const exportRef = useRef<HTMLDivElement>(null)
  const [theme, setTheme] = useState(() => {
    if (typeof window === 'undefined') return 'blue'
    return window.localStorage.getItem(`dashcraft:theme:${dashboardId}`) ?? 'blue'
  })
  const [themeColors, setThemeColors] = useState<DashboardThemeColors>(() => {
    return readDashboardThemeColors(dashboardId, typeof window === 'undefined' ? 'blue' : window.localStorage.getItem(`dashcraft:theme:${dashboardId}`) ?? 'blue')
  })
  const [timelineOpen, setTimelineOpen] = useState(false)
  const [codeWidgetId, setCodeWidgetId] = useState<string | null>(null)
  const [bentoEditMode, setBentoEditMode] = useState(false)
  const [flowEditMode, setFlowEditMode] = useState(false)
  const [freeformEditState, setFreeformEditState] = useState({ dashboardId, editing: false })
  const freeformEditMode = freeformEditState.dashboardId === dashboardId && freeformEditState.editing
  const setFreeformEditMode = useCallback((editing: boolean) => {
    setFreeformEditState({ dashboardId, editing })
  }, [dashboardId])
  const exportState = useDashboardExport({
    dashboard: workspace.dashboard ?? null,
    dataset: workspace.dataset ?? null,
    filteredRows: workspace.filteredRows,
    targetRef: exportRef,
  })
  const fit = wideScreen || exportState.busy === 'pdf'
  const stacked = fit && (!wideScreen || exportState.activePdfLayout === 'mobile')

  useEffect(() => {
    const node = exportRef.current
    if (!node) return
    if (wideScreen) node.dataset.fit = 'screen'
    else delete node.dataset.fit
  }, [wideScreen, workspace.hydrationStatus])

  useEffect(() => {
    if (!workspace.dashboard) return
    window.localStorage.setItem(`dashcraft:theme:${workspace.dashboard.id}`, theme)
  }, [theme, workspace.dashboard?.id])

  useEffect(() => {
    if (!workspace.dashboard) return
    window.localStorage.setItem(`dashcraft:theme-colors:${workspace.dashboard.id}`, JSON.stringify(themeColors))
  }, [themeColors, workspace.dashboard?.id])

  // Dashboard lama menyimpan posisi terpaku (colStart/rowStart); mesin komposisi
  // baru menghitung posisi sendiri, jadi petunjuk ukuran lama dinormalkan sekali.
  useEffect(() => {
    const current = workspace.dashboard
    if (!current || current.layout?.mode !== 'bento') return
    const legacy = !current.layout?.pinned && current.widgets.some((widget) => widget.span?.colStart !== undefined || widget.span?.rowStart !== undefined)
    if (!legacy) return
    workspace.setWidgets(applyBentoPreset(workspace.orderedWidgets, current.layout?.preset ?? 'default'))
  }, [workspace.dashboard?.id, workspace.dashboard?.layout?.mode])

  // Bersihkan metadata visual lama sekali saat dashboard dibuka. KPI row-count
  // bawaan bukan visual dashboard; jumlah baris tetap tersedia sebagai metadata dataset.
  useEffect(() => {
    const current = workspace.dashboard
    const currentDataset = workspace.dataset
    if (!current || !currentDataset) return

    const removeDefaultRowCount = current.layout?.mode === 'freeform'
    const widgets = current.widgets
      .filter((widget) => !(removeDefaultRowCount && isDefaultRowCountKpi(widget)))
      .map((widget) =>
        widget.kind === 'chart' && widget.description !== undefined && isAutoChartReason(widget.description)
          ? { ...widget, description: undefined }
          : widget,
      )
    const changed = widgets.length !== current.widgets.length
      || widgets.some((widget, index) => widget.description !== current.widgets[index]?.description)
    if (!changed) return

    const cleanedDashboard = { ...current, widgets }
    void saveWorkspace({ dataset: currentDataset, dashboard: cleanedDashboard, filterState: workspace.filterState })
      .then((saved) => store.loadWorkspace(currentDataset, saved, workspace.filterState))
      .catch(() => {
        toast.warning('Dashboard lama belum dapat dibersihkan', {
          description: 'KPI Jumlah Baris akan dihapus saat penyimpanan berikutnya berhasil.',
        })
      })
  }, [workspace.dashboard?.id, workspace.dashboard?.layout?.mode, workspace.dataset?.id])

  if (workspace.hydrationStatus === 'loading') {
    return (
      <PageContainer>
        <LoadingState label="Memuat dashboard…" />
      </PageContainer>
    )
  }

  if (!workspace.dashboard && workspace.hydrationStatus !== 'missing-dataset') {
    return (
      <PageContainer>
        <EmptyState
          icon={LayoutDashboard}
          title="Dashboard tidak ditemukan"
          description="Dashboard ini tidak ada di penyimpanan browser. Mungkin sudah dihapus atau dibuat di tab lain."
          action={
            <Button asChild>
              <Link to="/">Kembali ke Beranda</Link>
            </Button>
          }
        />
      </PageContainer>
    )
  }

  if (!workspace.dataset || !workspace.dashboard) {
    return (
      <PageContainer>
        <EmptyState
          icon={Info}
          title="Dataset tidak ditemukan"
          description="Dashboard tersimpan, tetapi dataset sumbernya tidak ditemukan. Unggah ulang file untuk membuat dashboard baru."
          action={
            <Button asChild>
              <Link to="/">Unggah file</Link>
            </Button>
          }
        />
      </PageContainer>
    )
  }

  const dashboard = workspace.dashboard
  const dataset = workspace.dataset
  const { editingWidget, pendingDelete } = workspace
  const codeWidget = dashboard.widgets.find((widget) => widget.id === codeWidgetId) ?? null
  const customThemeStyle = theme === 'custom' ? makeDashboardThemeStyle(themeColors) : undefined
  const canvasBackgroundStyle = makeCanvasBackgroundStyle(dashboard.background)
  const canvasTone = canvasBackgroundTone(dashboard.background)
  const layoutMode = dashboard.layout?.mode ?? 'freeform'
  const bentoPreset: BentoPresetId = dashboard.layout?.preset ?? 'default'
  const editMode = layoutMode === 'flow' ? flowEditMode : layoutMode === 'bento' ? bentoEditMode : freeformEditMode
  const dateFilters = workspace.filters.filter((filter) => filter.kind === 'dateRange')
  const timelineActive = dateFilters.some((filter) => {
    const range = workspace.filterState.dateRanges[filter.fieldId]
    return Boolean(range && (range.start || range.end))
  })

  function handleLayoutModeChange(mode: 'flow' | 'bento' | 'freeform') {
    setFlowEditMode(false)
    if (mode === 'bento') {
      setFreeformEditMode(false)
      workspace.setLayout({ mode: 'bento', preset: bentoPreset })
      workspace.setWidgets(applyBentoPreset(workspace.orderedWidgets, bentoPreset))
    } else if (mode === 'freeform') {
      setFreeformEditMode(true)
      workspace.setLayout({ mode: 'freeform' })
      workspace.setWidgets(ensureFreeformPositions(workspace.orderedWidgets))
      setBentoEditMode(false)
    } else {
      setFreeformEditMode(false)
      workspace.setLayout({ mode: 'flow' })
      setBentoEditMode(false)
    }
  }

  function handleEditModeChange(editing: boolean) {
    if (layoutMode === 'flow') setFlowEditMode(editing)
    else if (layoutMode === 'bento') setBentoEditMode(editing)
    else setFreeformEditMode(editing)
  }

  function handleCreateDashboard() {
    const created = store.createDashboard(dataset)
    store.applyDashboardRename(created.id, `Dashboard ${dashboardTabs.length + 1}`)
    toast.success('Dashboard baru dibuat', { description: 'Dashboard baru ditambahkan sebagai tab pada data ini.' })
    navigate(`/builder/${created.id}`)
  }

  function handleBentoPresetChange(preset: BentoPresetId) {
    workspace.setLayout({ mode: 'bento', preset })
    workspace.setWidgets(applyBentoPreset(workspace.orderedWidgets, preset))
  }

  function handleBentoSpanChange(widget: DashboardWidget, span: BentoSpan) {
    workspace.updateWidget({ ...widget, span })
  }

  return (
    <PageContainer wide>
      <div ref={exportRef} className="dashboard-workspace" data-theme={theme} data-layout-mode={layoutMode} data-canvas-tone={canvasTone === 'light' ? undefined : canvasTone} style={customThemeStyle}>
        <DashboardWorkspaceSidebar
          dataset={dataset}
          layoutMode={layoutMode}
          onLayoutModeChange={handleLayoutModeChange}
          bentoPreset={bentoPreset}
          onPresetChange={handleBentoPresetChange}
          editMode={editMode}
          onEditModeChange={handleEditModeChange}
          timelineAvailable={dateFilters.length > 0}
          timelineOpen={timelineOpen}
          timelineActive={timelineActive}
          onTimelineToggle={() => setTimelineOpen((open) => !open)}
          filters={workspace.filters}
          filterState={workspace.filterState}
          onFilterChange={workspace.updateFilters}
          onResetFilters={workspace.resetFilters}
          onAddFilter={workspace.addFilter}
          kpiCount={workspace.kpiWidgets.length}
          chartCount={workspace.chartWidgets.length}
          existingCharts={workspace.chartWidgets}
          onAddKpi={workspace.addKpi}
          onAddChart={workspace.addChart}
          onAddSuggestedChart={workspace.addSuggestedChart}
        />
        <div className="dashboard-main" style={canvasBackgroundStyle}>
        <div className="export-only px-4 pb-2 pt-4">
          <h1 className="truncate text-xl font-semibold tracking-tight">{dashboard.name}</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">{dataset.rowCount} baris · {dashboard.widgets.length} visual</p>
        </div>

        {timelineOpen && dateFilters.map((filter) => (
          <TimelineSlicer key={filter.id} filter={filter} rows={dataset.rows} state={workspace.filterState} onChange={workspace.updateFilters} />
        ))}

        <div className="dashboard-fit-content px-4 pb-4 pt-3">
        {dashboard.widgets.length === 0 && layoutMode !== 'freeform' ? (
          <EmptyState
            icon={LineChart}
            title="Belum ada visual"
            description="Tambahkan KPI atau grafik untuk mulai membangun dashboard dari data Anda."
            action={
              <div className="flex gap-2">
                <Button onClick={workspace.addKpi}>Tambah KPI</Button>
                <Button variant="outline" onClick={workspace.addChart}>
                  Tambah grafik
                </Button>
              </div>
            }
          />
        ) : (
          <DashboardVisualGrid
            key={dashboard.id}
            kpiWidgets={workspace.kpiWidgets}
            chartWidgets={workspace.chartWidgets}
            columns={dataset.columns}
            rows={workspace.filteredRows}
            totalRowCount={dataset.rows.length}
            filterState={workspace.filterState}
            onFilterSelect={workspace.selectChartFilters}
            selectedWidgetId={workspace.selectedWidgetId}
            onSelect={workspace.selectWidget}
            onEdit={workspace.openEditor}
            onCode={setCodeWidgetId}
            onResize={(widget, size) => workspace.updateWidget({ ...widget, layoutSize: size })}
            onDuplicate={workspace.duplicateWidget}
            onMove={workspace.moveWidget}
            onDelete={workspace.requestDelete}
            layoutMode={layoutMode}
            orderedWidgets={workspace.orderedWidgets}
            freeformEditMode={freeformEditMode}
            onFreeformEditModeChange={setFreeformEditMode}
            bentoEditMode={bentoEditMode}
            cardEditMode={flowEditMode}
            bentoPreset={bentoPreset}
            onBentoWidgetsChange={workspace.setWidgets}
            onBentoSpanChange={handleBentoSpanChange}
            onSave={() => workspace.saveDashboard()}
            fit={fit}
            stacked={stacked}
            compact={exportState.busy === 'pdf'}
          />
        )}
        </div>
        </div>
        <DashboardActionSidebar
          dashboardId={dashboard.id}
          isDirty={workspace.isDirty}
          isSaving={workspace.saving}
          onSave={() => void workspace.saveDashboard()}
          exportBusy={exportState.busy}
          canExportImage={exportState.canExportImage}
          canExportCsv={exportState.canExportCsv}
          canExportXlsx={exportState.canExportXlsx}
          canExportPowerBi={exportState.canExportPowerBi}
          onExport={(format, pdfLayout) => void exportState.exportAs(format, pdfLayout)}
          theme={theme}
          onThemeChange={setTheme}
          themeColors={themeColors}
          onThemeColorsChange={setThemeColors}
          background={dashboard.background}
          onBackgroundChange={workspace.setBackground}
        />
        <DashboardSheetBar
          tabs={dashboardTabs}
          activeId={dashboard.id}
          onSelect={(id) => navigate('/builder/' + id)}
          onRename={(id, name) => { if (id === dashboard.id) void workspace.renameDashboard(name) }}
          onCreate={handleCreateDashboard}
        />
      </div>

      {editingWidget ? (
        <WidgetEditorPanel
          widget={editingWidget}
          columns={dataset.columns}
          rowCount={dataset.rows.length}
          onChange={workspace.updateWidget}
          onClose={workspace.closeEditor}
          onOpenCode={() => setCodeWidgetId(editingWidget.id)}
        />
      ) : null}

      {codeWidget ? (
        <WidgetCodeDialog
          key={codeWidget.id}
          widget={codeWidget}
          columns={dataset.columns}
          onOpenChange={(open) => {
            if (!open) setCodeWidgetId(null)
          }}
          onApply={workspace.updateWidget}
        />
      ) : null}

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) workspace.cancelDelete()
        }}
        title="Hapus visual?"
        description={`“${pendingDelete?.title ?? 'Visual'}” akan dihapus dari dashboard ini.`}
        onConfirm={workspace.confirmDelete}
      />

      <ExcelVbaExportDialog
        open={exportState.excelVbaOpen}
        onOpenChange={exportState.setExcelVbaOpen}
        result={exportState.excelVbaResult}
        dashboard={dashboard}
        dataset={dataset}
      />
    </PageContainer>
  )
}
