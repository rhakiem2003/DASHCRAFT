import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { toast } from 'sonner'
import type {
  ChartRecommendation,
  ChartWidgetConfig,
  DashboardBackground,
  DashboardLayout,
  DashboardWidget,
  KpiWidgetConfig,
} from '@/domain/dashboard.types'
import type { ColumnType } from '@/domain/dataset.types'
import { EMPTY_FILTER_STATE, type ActiveFilterState, type ChartFilterSelection, type DashboardFilterConfig } from '@/domain/filter.types'
import {
  loadDashboardWorkspace,
  renameStoredDashboard,
  saveWorkspace,
  updateStoredFilterState,
} from '@/db/persistence.service'
import { storageErrorMessage, toStorageError } from '@/db/storage-errors'
import { applyFilters, countActiveFilters, getInteractionFilters, toggleChartFilters } from '@/services/filter.service'
import { useDashboardStore } from '@/state/dashboard-store'
import { datasetRepository } from '@/db/repositories/dataset.repository'
import { ensureFreeformPositions } from '@/services/freeform-layout.service'
import {
  createChartWidgetFromRecommendation,
  createDefaultChartWidget,
  createDefaultKpiWidget,
} from '@/state/dashboard-widgets'

type HydrationStatus = 'loading' | 'ready' | 'missing' | 'missing-dataset'

export function useDashboardWorkspace() {
  const { dashboardId } = useParams<{ dashboardId: string }>()
  const store = useDashboardStore()
  const {
    getDashboard,
    getDataset,
    getFilterState,
    loadWorkspace,
    markDashboardSaved,
    getDashboardRevision,
    isDashboardDirty,
    isDashboardPersisted,
    addWidget,
    updateWidget: updateStoredWidget,
    removeWidget,
    duplicateWidget: duplicateStoredWidget,
    moveWidget: moveStoredWidget,
    setFilterState,
    resetFilterState,
    setDashboardFilters,
    setDashboardBackground,
    setDashboardLayout,
    setDashboardWidgets,
    setDashboardInsightEdits,
    applyDashboardRename,
    updateColumnType: updateStoredColumnType,
    updateColumnDisplayName: updateStoredColumnDisplayName,
  } = store

  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(null)
  const [editingWidgetId, setEditingWidgetId] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<DashboardWidget | null>(null)
  const [saving, setSaving] = useState(false)
  const filterSaveFailedRef = useRef(false)

  const [hydrationStatus, setHydrationStatus] = useState<HydrationStatus>(() => {
    if (!dashboardId) return 'missing'
    const existing = getDashboard(dashboardId)
    return existing && getDataset(existing.datasetId) ? 'ready' : 'loading'
  })

  const [statusDashboardId, setStatusDashboardId] = useState(dashboardId)

  if (statusDashboardId !== dashboardId) {
    setStatusDashboardId(dashboardId)
    setHydrationStatus(dashboardId ? 'loading' : 'missing')
  }

  const dashboard = dashboardId ? getDashboard(dashboardId) : undefined
  const dataset = dashboard ? getDataset(dashboard.datasetId) : undefined
  const filterState = dashboard ? getFilterState(dashboard.id) : EMPTY_FILTER_STATE
  const isDirty = dashboard ? isDashboardDirty(dashboard.id) : false
  const isPersisted = dashboard ? isDashboardPersisted(dashboard.id) : false

  useEffect(() => {
    if (!dashboardId) {
      setHydrationStatus('missing')
      return
    }
    if (dashboard && dataset) {
      setHydrationStatus('ready')
      return
    }

    let active = true
    loadDashboardWorkspace(dashboardId)
      .then((result) => {
        if (!active) return
        if (result.status === 'ready') {
          loadWorkspace(result.dataset, result.dashboard, result.filterState)
          setHydrationStatus('ready')
        } else if (result.status === 'missing-dataset') {
          setHydrationStatus('missing-dataset')
        } else {
          setHydrationStatus('missing')
        }
      })
      .catch(() => {
        if (active) setHydrationStatus('missing')
      })

    return () => {
      active = false
    }
  }, [dashboardId, dashboard, dataset, loadWorkspace])

  useEffect(() => {
    if (!dashboard || !isPersisted) return

    const dashboardIdForFilter = dashboard.id
    const timer = setTimeout(() => {
      updateStoredFilterState(dashboardIdForFilter, filterState).catch((cause) => {
        if (filterSaveFailedRef.current) return
        filterSaveFailedRef.current = true
        toast.warning('Filter tidak tersimpan', {
          description: storageErrorMessage(toStorageError(cause)),
        })
      })
    }, 400)

    return () => clearTimeout(timer)
  }, [dashboard, filterState, isPersisted])

  useEffect(() => {
    if (!isDirty) return
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [isDirty])

  const filters = useMemo(() => getInteractionFilters(
    dashboard?.filters ?? [], dataset?.columns ?? [], filterState,
  ), [dashboard, dataset, filterState])

  const filteredRows = useMemo(() => {
    if (!dataset) return []
    return applyFilters(dataset.rows, filters, filterState)
  }, [dataset, filters, filterState])

  const kpiWidgets = useMemo(
    () =>
      [...(dashboard?.widgets ?? [])]
        .sort((a, b) => a.order - b.order)
        .filter((widget): widget is KpiWidgetConfig => widget.kind === 'kpi'),
    [dashboard],
  )

  const chartWidgets = useMemo(
    () =>
      [...(dashboard?.widgets ?? [])]
        .sort((a, b) => a.order - b.order)
        .filter((widget): widget is ChartWidgetConfig => widget.kind === 'chart'),
    [dashboard],
  )

  const editingWidget = dashboard?.widgets.find((widget) => widget.id === editingWidgetId)

  const orderedWidgets = useMemo(
    () => [...(dashboard?.widgets ?? [])].sort((a, b) => a.order - b.order),
    [dashboard],
  )

  const saveDashboard = useCallback(async (): Promise<boolean> => {
    if (!dashboard || !dataset) return false

    setSaving(true)
    try {
      let dashboardToSave = dashboard
      if (dashboard.layout?.mode === 'freeform' && dashboard.widgets.some((widget) => !widget.freeformPos)) {
        const widgets = ensureFreeformPositions(dashboard.widgets)
        setDashboardWidgets(dashboard.id, widgets)
        dashboardToSave = { ...dashboard, widgets }
      }
      const savedRevision = getDashboardRevision(dashboard.id)
      const saved = await saveWorkspace({ dataset, dashboard: dashboardToSave, filterState })
      markDashboardSaved(saved.id, saved.updatedAt, savedRevision)
      toast.success('Dashboard tersimpan')
      return true
    } catch (cause) {
      toast.error('Dashboard gagal disimpan', {
        description: storageErrorMessage(toStorageError(cause)),
      })
      return false
    } finally {
      setSaving(false)
    }
  }, [dashboard, dataset, filterState, markDashboardSaved, getDashboardRevision, setDashboardWidgets])

  const saveInsightEdit = useCallback(async (insightId: string, content: string): Promise<boolean> => {
    if (!dashboard || !dataset) return false
    const trimmed = content.trim()
    if (!trimmed) {
      toast.error('Insight tidak boleh kosong')
      return false
    }

    const edits = { ...(dashboard.insightEdits ?? {}), [insightId]: trimmed }
    setDashboardInsightEdits(dashboard.id, edits)
    const savedRevision = getDashboardRevision(dashboard.id)
    setSaving(true)
    try {
      const saved = await saveWorkspace({
        dataset,
        dashboard: { ...dashboard, insightEdits: edits },
        filterState,
      })
      markDashboardSaved(saved.id, saved.updatedAt, savedRevision)
      toast.success('Insight berhasil disimpan')
      return true
    } catch (cause) {
      toast.error('Insight gagal disimpan', {
        description: storageErrorMessage(toStorageError(cause)),
      })
      return false
    } finally {
      setSaving(false)
    }
  }, [dashboard, dataset, filterState, setDashboardInsightEdits, getDashboardRevision, markDashboardSaved])

  function selectWidget(widgetId: string) {
    setSelectedWidgetId(widgetId)
  }

  function openEditor(widgetId: string) {
    selectWidget(widgetId)
    setEditingWidgetId(widgetId)
  }

  function closeEditor() {
    setEditingWidgetId(null)
  }

  function insertWidget(widget: DashboardWidget) {
    if (!dashboard) return
    if (dashboard.layout?.mode === 'freeform') {
      // Give new widgets a persisted position before the canvas renders them.
      setDashboardWidgets(dashboard.id, ensureFreeformPositions([...dashboard.widgets, widget]))
    } else {
      addWidget(dashboard.id, widget)
    }
  }

  function addKpi() {
    if (!dashboard || !dataset) return
    const widget = createDefaultKpiWidget(dataset.columns, dashboard.widgets.length)
    insertWidget(widget)
    openEditor(widget.id)
    toast.success('KPI ditambahkan')
  }

  function addChart() {
    if (!dashboard || !dataset) return
    const widget = createDefaultChartWidget(dataset.columns, dashboard.widgets.length)
    insertWidget(widget)
    openEditor(widget.id)
    toast.success('Grafik ditambahkan')
  }

  function addSuggestedChart(recommendation: ChartRecommendation) {
    if (!dashboard) return
    const widget = createChartWidgetFromRecommendation(recommendation, dashboard.widgets.length)
    insertWidget(widget)
    setSelectedWidgetId(widget.id)
    toast.success(`“${widget.title}” ditambahkan`)
  }

  function addTextbox() {
    if (!dashboard) return
    const widget: DashboardWidget = {
      id: `textbox-${Date.now()}`,
      kind: 'textbox',
      title: 'Catatan Baru',
      content: 'Tulis sesuatu di sini...',
      visible: true,
      order: dashboard.widgets.length,
    }
    insertWidget(widget)
    openEditor(widget.id)
  }

  function addContainer() {
    if (!dashboard) return
    const widget: DashboardWidget = {
      id: `container-${Date.now()}`,
      kind: 'container',
      title: 'Seksi Baru',
      label: 'Seksi Baru',
      visible: true,
      order: dashboard.widgets.length,
      borderStyle: 'subtle',
    }
    insertWidget(widget)
    openEditor(widget.id)
  }

  function duplicateWidget(widgetId: string) {
    if (!dashboard) return
    const duplicated = duplicateStoredWidget(dashboard.id, widgetId)
    if (!duplicated) return
    setSelectedWidgetId(duplicated.id)
    toast.success('Visual diduplikasi')
  }

  function updateWidget(widget: DashboardWidget) {
    if (!dashboard) return
    updateStoredWidget(dashboard.id, widget)
  }

  function setBackground(background: DashboardBackground | undefined) {
    if (!dashboard) return
    setDashboardBackground(dashboard.id, background)
  }

  async function renameDashboard(name: string) {
    if (!dashboard) return
    const trimmed = name.trim()
    if (!trimmed || trimmed === dashboard.name) return
    try {
      await renameStoredDashboard(dashboard.id, trimmed)
      applyDashboardRename(dashboard.id, trimmed)
      toast.success('Nama dashboard diperbarui')
    } catch (cause) {
      toast.error('Nama gagal diperbarui', { description: storageErrorMessage(toStorageError(cause)) })
    }
  }

  function setLayout(layout: DashboardLayout | undefined) {
    if (!dashboard) return
    setDashboardLayout(dashboard.id, layout)
  }

  function setWidgets(widgets: DashboardWidget[]) {
    if (!dashboard) return
    setDashboardWidgets(dashboard.id, widgets)
  }

  function moveWidget(widgetId: string, direction: 'up' | 'down') {
    if (!dashboard) return
    moveStoredWidget(dashboard.id, widgetId, direction)
  }

  function updateFilters(state: ActiveFilterState) {
    if (!dashboard) return
    setFilterState(dashboard.id, state)
  }

  function selectChartFilters(selection: ChartFilterSelection[]) {
    if (!dashboard || !dataset) return
    setFilterState(dashboard.id, toggleChartFilters(filterState, selection, dataset.columns))
  }

  function addFilter(filter: DashboardFilterConfig) {
    if (!dashboard || dashboard.filters.some((item) => item.fieldId === filter.fieldId)) return
    setDashboardFilters(dashboard.id, [...dashboard.filters, filter])
    toast.success(`Slicer ${filter.label} ditambahkan`)
  }

  function persistDatasetChange(updated: ReturnType<typeof updateStoredColumnType>) {
    if (!updated) return
    void datasetRepository.save(updated).then(
      () => toast.success('Kolom data diperbarui'),
      (cause) => toast.error('Perubahan data gagal disimpan', { description: storageErrorMessage(toStorageError(cause)) }),
    )
  }

  function updateColumnType(columnId: string, type: ColumnType) {
    if (!dataset) return
    persistDatasetChange(updateStoredColumnType(dataset.id, columnId, type))
  }

  function updateColumnDisplayName(columnId: string, displayName: string) {
    if (!dataset) return
    persistDatasetChange(updateStoredColumnDisplayName(dataset.id, columnId, displayName))
  }

  function resetFilters() {
    if (!dashboard) return
    resetFilterState(dashboard.id)
    toast.success('Filter direset')
  }

  function confirmDelete() {
    if (!dashboard || !pendingDelete) return
    removeWidget(dashboard.id, pendingDelete.id)
    if (editingWidgetId === pendingDelete.id) setEditingWidgetId(null)
    if (selectedWidgetId === pendingDelete.id) setSelectedWidgetId(null)
    setPendingDelete(null)
    toast.success('Visual dihapus')
  }

  return {
    dashboard,
    dataset,
    filterState,
    filters,
    filteredRows,
    kpiWidgets,
    chartWidgets,
    orderedWidgets,
    editingWidget,
    selectedWidgetId,
    pendingDelete,
    hydrationStatus,
    isDirty,
    isPersisted,
    saving,
    activeFilterCount: countActiveFilters(filterState),
    saveDashboard,
    saveInsightEdit,
    selectWidget,
    openEditor,
    closeEditor,
    addKpi,
    addChart,
    addSuggestedChart,
    addTextbox,
    addContainer,
    duplicateWidget,
    updateWidget,
    renameDashboard,
    setBackground,
    setLayout,
    setWidgets,
    moveWidget,
    updateFilters,
    selectChartFilters,
    addFilter,
    updateColumnType,
    updateColumnDisplayName,
    resetFilters,
    requestDelete: setPendingDelete,
    cancelDelete: () => setPendingDelete(null),
    confirmDelete,
  }
}
