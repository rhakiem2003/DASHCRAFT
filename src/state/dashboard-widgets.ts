import type { Dataset, DatasetColumn } from '@/domain/dataset.types'
import type {
  ChartRecommendation,
  ChartWidgetConfig,
  Dashboard,
  DashboardWidget,
  KpiWidgetConfig,
} from '@/domain/dashboard.types'
import { deriveFilterConfigs } from '@/services/filter.service'
import { buildRecommendation } from '@/services/recommendation.service'
import { defaultColorMode } from '@/services/widget-validation'
import { FREEFORM_CANVAS_WIDTH } from '@/services/freeform-layout.service'

const FREEFORM_DUPLICATE_OFFSET = 20

export function reindexWidgets(widgets: DashboardWidget[]): DashboardWidget[] {
  return widgets.map((widget, index) => ({ ...widget, order: index }))
}

/** Recognize only the built-in row-count KPI; preserve user-created count KPIs. */
export function isDefaultRowCountKpi(widget: DashboardWidget): boolean {
  return widget.kind === 'kpi'
    && widget.title === 'Jumlah Baris'
    && widget.metric === 'count'
    && widget.fieldId === undefined
    && widget.description === 'Menghitung jumlah record pada dataset.'
}

export function createDefaultKpiWidget(
  columns: DatasetColumn[],
  order: number,
): KpiWidgetConfig {
  const numericColumn = columns.find((column) => column.type === 'number')
  return {
    id: crypto.randomUUID(),
    kind: 'kpi',
    title: 'KPI Baru',
    visible: true,
    order,
    metric: numericColumn ? 'sum' : 'count',
    fieldId: numericColumn?.id,
    numberFormat: numericColumn ? 'default' : 'integer',
  }
}

export function createDefaultChartWidget(
  columns: DatasetColumn[],
  order: number,
): ChartWidgetConfig {
  const numericColumn = columns.find((column) => column.type === 'number')
  const categoryColumn =
    columns.find((column) => column.type === 'text') ?? columns[0]

  return {
    id: crypto.randomUUID(),
    kind: 'chart',
    layoutSize: 'medium',
    title: 'Grafik Baru',
    visible: true,
    order,
    chartType: 'bar',
    colorMode: defaultColorMode('bar', categoryColumn?.type),
    categoryFieldId: categoryColumn?.id,
    valueFieldId: numericColumn?.id,
    aggregation: numericColumn ? 'sum' : 'count',
    dateGroup: 'month',
    sort: 'descending',
    limit: 10,
  }
}

export function createChartWidgetFromRecommendation(
  recommendation: ChartRecommendation,
  order: number,
): ChartWidgetConfig {
  const { title, reason, ...spec } = recommendation
  return {
    ...spec,
    id: crypto.randomUUID(),
    kind: 'chart',
    layoutSize: 'medium',
    title,
    description: reason,
    visible: true,
    order,
  }
}

export function createDashboardFromDataset(
  dataset: Dataset,
  selectedChartIndexes?: number[],
): Dashboard {
  const recommendation = buildRecommendation(dataset)
  const selectedCharts = selectedChartIndexes
    ? recommendation.charts.filter((_, index) => selectedChartIndexes.includes(index))
    : recommendation.charts
  const now = new Date().toISOString()

  const kpiWidgets: DashboardWidget[] = recommendation.kpis.map((kpi, index) => ({
    id: crypto.randomUUID(),
    kind: 'kpi',
    title: kpi.title,
    description: kpi.reason,
    visible: true,
    order: index,
    metric: kpi.metric,
    fieldId: kpi.fieldId,
    numberFormat: kpi.numberFormat,
  }))

  const chartWidgets: DashboardWidget[] = selectedCharts.map((chart, index) =>
    createChartWidgetFromRecommendation(chart, kpiWidgets.length + index),
  )

  return {
    id: crypto.randomUUID(),
    name: `Dashboard ${dataset.name}`,
    datasetId: dataset.id,
    createdAt: now,
    updatedAt: now,
    layout: { mode: 'bento', preset: 'default' },
    widgets: [...kpiWidgets, ...chartWidgets],
    filters: deriveFilterConfigs(dataset.columns),
  }
}

export interface DuplicateWidgetResult {
  widgets: DashboardWidget[]
  duplicated: DashboardWidget
}

export function duplicateDashboardWidget(
  widgets: DashboardWidget[],
  widgetId: string,
): DuplicateWidgetResult | null {
  const source = widgets.find((widget) => widget.id === widgetId)
  if (!source) return null

  const sourcePosition = source.freeformPos
  const maxX = sourcePosition ? FREEFORM_CANVAS_WIDTH - sourcePosition.w : 0
  const duplicated: DashboardWidget = {
    ...source,
    id: crypto.randomUUID(),
    title: `${source.title} (Salinan)`,
    ...(sourcePosition ? {
      freeformPos: {
        ...sourcePosition,
        x: sourcePosition.x + FREEFORM_DUPLICATE_OFFSET <= maxX
          ? sourcePosition.x + FREEFORM_DUPLICATE_OFFSET
          : Math.max(0, sourcePosition.x - FREEFORM_DUPLICATE_OFFSET),
        y: sourcePosition.y + FREEFORM_DUPLICATE_OFFSET,
      },
    } : {}),
  }

  return { widgets: reindexWidgets([...widgets, duplicated]), duplicated }
}

export function moveDashboardWidget(
  widgets: DashboardWidget[],
  widgetId: string,
  direction: 'up' | 'down',
): DashboardWidget[] {
  const source = widgets.find((widget) => widget.id === widgetId)
  if (!source) return widgets

  const siblings = widgets
    .filter((widget) => widget.kind === source.kind)
    .sort((a, b) => a.order - b.order)
  const index = siblings.findIndex((widget) => widget.id === widgetId)
  const targetIndex = direction === 'up' ? index - 1 : index + 1
  if (index === -1 || targetIndex < 0 || targetIndex >= siblings.length) return widgets

  const target = siblings[targetIndex]
  return widgets.map((widget) => {
    if (widget.id === source.id) return { ...widget, order: target.order }
    if (widget.id === target.id) return { ...widget, order: source.order }
    return widget
  })
}
