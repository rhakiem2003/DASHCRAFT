import { useEffect, useMemo, useRef, useState } from 'react'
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
import { ExcelVbaExportDialog } from '../components/ExcelVbaExportDialog'
import { DashboardWorkspaceSidebar } from '../components/DashboardWorkspaceSidebar'
import { DashboardSheetBar } from '../components/DashboardSheetBar'
import { canvasBackgroundTone, makeCanvasBackgroundStyle, makeDashboardThemeStyle, readDashboardThemeColors, type DashboardThemeColors } from '@/services/dashboard-theme.service'
import { useDashboardExport } from '../hooks/useDashboardExport'
import { useDashboardWorkspace } from '../hooks/useDashboardWorkspace'
import { useDashboardStore } from '@/state/dashboard-store'
import { useMediaQuery } from '@/lib/use-media-query'
import { applyBentoPreset, BENTO_PRESET_OPTIONS } from '@/services/bento.service'
import { saveCustomLayout, getSavedCustomLayouts, applySavedLayout } from '@/services/saved-layouts.service'
import { deriveFreeformFromBento, ensureFreeformPositions, canFitFreeformDashboard, applyFreeformPreset } from '@/services/freeform-layout.service'
import { deleteStoredDashboard, saveWorkspace } from '@/db/persistence.service'
import { isAutoChartReason } from '@/services/recommendation.service'
import type { BentoPresetId, BentoSpan, DashboardWidget } from '@/domain/dashboard.types'
import { isDefaultRowCountKpi } from '@/state/dashboard-widgets'
import { db } from '@/db/database'
import { removeDashboardThemePreferences } from '@/services/local-preferences.service'

export function DashboardBuilderPage() {
  const workspace = useDashboardWorkspace()
  const store = useDashboardStore()
  const navigate = useNavigate()
  const wideScreen = useMediaQuery('(min-width: 1024px)')
  const [viewportHeight, setViewportHeight] = useState(() => typeof window === 'undefined' ? 768 : window.innerHeight)
  useEffect(() => {
    const updateViewportHeight = () => setViewportHeight(window.innerHeight)
    window.addEventListener('resize', updateViewportHeight)
    return () => window.removeEventListener('resize', updateViewportHeight)
  }, [])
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
  const [pendingSheetDelete, setPendingSheetDelete] = useState<{ id: string; name: string } | null>(null)
  const [codeWidgetId, setCodeWidgetId] = useState<string | null>(null)
  const [editMode, setEditMode] = useState(false)
  const canvasRef = useRef<any>(null)
  const [showGrid, setShowGrid] = useState(true)
  const [snapToGrid, setSnapToGrid] = useState(true)
  const exportState = useDashboardExport({
    dashboard: workspace.dashboard ?? null,
    dataset: workspace.dataset ?? null,
    filteredRows: workspace.filteredRows,
    filterState: workspace.filterState,
    targetRef: exportRef,
  })
  // Fit desktop dashboards only while their smallest cards retain a readable scale.
  // Dense layouts automatically become a vertical page rather than clipping tables.
  const availableCanvasHeight = Math.max(320, viewportHeight - 170)
  const fit = useMemo(
    () => wideScreen && canFitFreeformDashboard(workspace.orderedWidgets, availableCanvasHeight, 0.55),
    [wideScreen, workspace.orderedWidgets, availableCanvasHeight],
  )
  const stacked = fit && exportState.activePdfLayout === 'mobile'

  useEffect(() => {
    const node = exportRef.current
    if (!node) return
    if (fit) node.dataset.fit = 'screen'
    else delete node.dataset.fit
  }, [fit, workspace.hydrationStatus])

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
  const layoutMode = 'freeform' // Dipaksa selalu freeform
  const bentoPreset: BentoPresetId = dashboard.layout?.preset ?? 'default'
  const dateFilters = workspace.filters.filter((filter) => filter.kind === 'dateRange')

  function handleLayoutModeChange(_mode: 'bento' | 'freeform') {
    // Dipaksa selalu freeform sesuai permintaan user
    workspace.setLayout({ mode: 'freeform' })
    workspace.setWidgets(deriveFreeformFromBento(workspace.orderedWidgets, bentoPreset))
  }

  function handleUpdateWidget(widget: DashboardWidget) {
    const current = workspace.dashboard?.widgets.find((item) => item.id === widget.id)
    const wasMatrix = current?.kind === 'chart'
      && (current.chartType === 'heatmap' || current.chartType === 'table')
    const becomesMatrix = widget.kind === 'chart'
      && (widget.chartType === 'heatmap' || widget.chartType === 'table')

    // New charts receive a provisional Freeform position before their editor
    // chooses a final chart type. Reflow once when the type becomes matrix/table.
    if (layoutMode === 'freeform' && becomesMatrix && !wasMatrix) {
      workspace.setWidgets(ensureFreeformPositions(workspace.orderedWidgets.map((item) =>
        item.id === widget.id ? { ...widget, freeformPos: undefined } : item,
      )))
      return
    }

    workspace.updateWidget(widget)
  }

  function handleEditModeChange(editing: boolean) {
    setEditMode(editing)
  }

  function handleCreateDashboard() {
    const created = store.createDashboard(dataset)
    store.applyDashboardRename(created.id, `Dashboard ${dashboardTabs.length + 1}`)
    toast.success('Dashboard baru dibuat', { description: 'Dashboard baru ditambahkan sebagai tab pada data ini.' })
    navigate(`/builder/${created.id}`)
  }

  async function handleDeleteDashboardTab() {
    if (!pendingSheetDelete) return
    if (dashboardTabs.length <= 1) {
      toast.error('Dashboard terakhir tidak dapat dihapus dari sini')
      setPendingSheetDelete(null)
      return
    }
    const fallback = dashboardTabs.find((tab) => tab.id !== pendingSheetDelete.id)
    try {
      await deleteStoredDashboard(pendingSheetDelete.id, { preserveDataset: true })
      store.deleteDashboard(pendingSheetDelete.id)
      removeDashboardThemePreferences(pendingSheetDelete.id)
      toast.success('Dashboard dihapus', { description: `Tab "${pendingSheetDelete.name}" telah dihapus.` })
      if (pendingSheetDelete.id === dashboard.id && fallback) navigate(`/builder/${fallback.id}`)
    } catch (caught) {
      toast.error('Dashboard gagal dihapus', { description: caught instanceof Error ? caught.message : 'Penyimpanan browser tidak dapat diperbarui.' })
    } finally {
      setPendingSheetDelete(null)
    }
  }

  function handleBentoPresetChange(preset: BentoPresetId) {
    if (preset.startsWith('custom-')) {
      const layout = getSavedCustomLayouts().find((item) => item.id === preset)
      if (!layout) {
        toast.error('Preset layout tidak ditemukan')
        return
      }

      const savedWidgetIds = new Set(layout.widgetPlacements.map((item) => item.widgetId))
      const restored = applySavedLayout(workspace.orderedWidgets, layout).map((widget) =>
        savedWidgetIds.has(widget.id) ? widget : { ...widget, freeformPos: undefined },
      )
      workspace.setLayout({ mode: 'freeform', preset })
      workspace.setWidgets(ensureFreeformPositions(restored))
      toast.success(`Layout "${layout.name}" diterapkan.`)
      return
    }

    // The Dashboard is rendered by FreeformCanvas, so preset changes must
    // recalculate pixel coordinates (freeformPos), not only Bento spans.
    workspace.setLayout({ mode: 'freeform', preset })
    workspace.setWidgets(applyFreeformPreset(workspace.orderedWidgets, preset))
    const label = BENTO_PRESET_OPTIONS.find((option) => option.id === preset)?.label ?? preset
    toast.success(`Preset "${label}" diterapkan.`)
  }

  function handleBentoSpanChange(widget: DashboardWidget, span: BentoSpan) {
    workspace.updateWidget({ ...widget, span })
  }

  return (
    <PageContainer wide className={fit ? "dashboard-builder-page" : "dashboard-builder-page dashboard-builder-page-scroll"}>
      <DashboardWorkspaceSidebar
        dataset={dataset}
        dashboardName={dashboard.name}
        onRename={(name) => { void workspace.renameDashboard(name) }}
        layoutMode={layoutMode}
        onLayoutModeChange={handleLayoutModeChange}
        bentoPreset={bentoPreset}
        onPresetChange={handleBentoPresetChange}
        editMode={editMode}
        onEditModeChange={handleEditModeChange}
        dateFilters={dateFilters}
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
        onAddTextbox={workspace.addTextbox}
        onAddContainer={workspace.addContainer}
        onSaveCustomLayout={(name) => {
          try {
            saveCustomLayout(name, workspace.orderedWidgets.map(w => ({
              widgetId: w.id,
              span: w.kind === 'chart' || w.kind === 'kpi' ? w.span : undefined,
              freeformPos: w.freeformPos
            })))
            toast.success(`Layout "${name}" disimpan.`)
          } catch (cause) {
            toast.error('Preset layout gagal disimpan', {
              description: cause instanceof Error ? cause.message : 'Penyimpanan browser tidak tersedia atau kuotanya penuh.',
            })
          }
        }}
        // Freeform control hooks
        onGridToggle={() => setShowGrid(!showGrid)}
        showGrid={showGrid}
        onSnapToggle={() => setSnapToGrid(!snapToGrid)}
        snapToGrid={snapToGrid}
        onUndo={() => canvasRef.current?.undo()}
        canUndo={canvasRef.current?.canUndo ?? false}
        onRedo={() => canvasRef.current?.redo()}
        canRedo={canvasRef.current?.canRedo ?? false}
        onResetLayout={() => canvasRef.current?.resetLayout()}
        onSaveLayout={() => { void canvasRef.current?.save() }}
        onSaveAndView={() => canvasRef.current?.saveAndView()}
      />
      <div ref={exportRef} className="dashboard-workspace" data-theme={theme} data-layout-mode={layoutMode} data-canvas-tone={canvasTone === 'light' ? undefined : canvasTone} style={customThemeStyle}>
        <div className="dashboard-main" style={canvasBackgroundStyle}>
        <div className="export-only px-4 pb-2 pt-4">
          <h1 className="truncate text-xl font-semibold tracking-tight">{dashboard.name}</h1>
          <p className="mt-0.5 text-xs text-muted-foreground">{dataset.rowCount} baris · {dashboard.widgets.length} visual</p>
        </div>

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
            ref={canvasRef}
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
            freeformEditMode={exportState.activePdfLayout ? false : editMode}
            onFreeformEditModeChange={setEditMode}
            bentoEditMode={exportState.activePdfLayout ? false : editMode}
            cardEditMode={exportState.activePdfLayout ? false : editMode}
            bentoPreset={bentoPreset}
            onBentoWidgetsChange={workspace.setWidgets}
            onBentoSpanChange={handleBentoSpanChange}
            onUpdateWidget={handleUpdateWidget}
            onSave={() => workspace.saveDashboard()}
            fit={exportState.activePdfLayout ? false : fit}
            mobileStacked={
              exportState.activePdfLayout
                ? exportState.activePdfLayout === 'mobile'
                : !wideScreen
            }
            stacked={stacked}
            compact={exportState.busy === 'pdf'}
            showGrid={showGrid}
            snapToGrid={snapToGrid}
          />
        )}
        </div>
        </div>
        <DashboardSheetBar
          tabs={dashboardTabs}
          activeId={dashboard.id}
          onSelect={(id) => navigate('/builder/' + id)}
          onRename={(id, name) => { if (id === dashboard.id) void workspace.renameDashboard(name) }}
          onCreate={handleCreateDashboard}
          onDelete={(id) => {
            const tab = dashboardTabs.find((item) => item.id === id)
            if (tab) setPendingSheetDelete({ id: tab.id, name: tab.name })
          }}
        />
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

      {editingWidget ? (
        <WidgetEditorPanel
          widget={editingWidget}
          columns={dataset.columns}
          rowCount={dataset.rows.length}
          onChange={handleUpdateWidget}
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
          onApply={handleUpdateWidget}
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

      <ConfirmDialog
        open={pendingSheetDelete !== null}
        onOpenChange={(open) => {
          if (!open) setPendingSheetDelete(null)
        }}
        title="Hapus tab dashboard?"
        description={`“${pendingSheetDelete?.name ?? 'Dashboard'}” dan susunan visualnya akan dihapus dari perangkat ini. Dataset tetap disimpan selama masih digunakan dashboard lain.`}
        onConfirm={() => void handleDeleteDashboardTab()}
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
