import type { Dashboard, KpiWidgetConfig, ChartWidgetConfig } from '@/domain/dashboard.types'
import type { Dataset } from '@/domain/dataset.types'
import { sanitizeFileName } from './export.service'
import { buildExcelVbaModule } from './excel-vba-export.service'
import { lintGeneratedVba, wrapVbaBasFile, type VbaExportWarning } from './excel-vba-support.service'

export interface DashboardVbaExport {
  code: string
  warnings: VbaExportWarning[]
  fileName: string
  mainMacro: 'BuildDashcraftDashboard'
}

const EXCEL_CHART_TYPES = new Set(['bar', 'column', 'line', 'area', 'pie'])

export function generateDashboardVbaExport(dashboard: Dashboard, dataset: Dataset): DashboardVbaExport {
  const warnings: VbaExportWarning[] = []
  const visibleWidgets = dashboard.widgets.filter((widget) => widget.visible)
  const supportedWidgets = visibleWidgets.filter((widget): widget is KpiWidgetConfig | ChartWidgetConfig => {
    if (widget.kind === 'kpi') return true
    if (widget.kind !== 'chart') {
      warnings.push({
        title: `Visual not exported: ${widget.title}`,
        detail: `Widget jenis ${widget.kind} belum memiliki representasi native di ekspor VBA Excel dan dilewati.`,
      })
      return false
    }
    if (EXCEL_CHART_TYPES.has(widget.chartType)) return true
    warnings.push({
      title: `Visual not exported: ${widget.title}`,
      detail: `${widget.chartType} does not have a supported native Excel chart mapping in this VBA export.`,
    })
    return false
  })

  for (const widget of supportedWidgets) {
    if (widget.kind === 'kpi' && widget.metric === 'distinctCount') {
      warnings.push({
        title: `KPI filter behavior: ${widget.title}`,
        detail: 'Excel PivotTables cannot calculate distinct count without the Data Model. The value is calculated from all source rows and will not change when a slicer is used.',
      })
    }
    if (widget.kind === 'kpi' && widget.comparisonType && widget.comparisonType !== 'none') {
      warnings.push({ title: `KPI comparison: ${widget.title}`, detail: 'The KPI value is exported, but its comparison/target annotation is not reproduced in Excel.' })
    }
    if (widget.kind === 'chart' && widget.comparisonType && widget.comparisonType !== 'none') {
      warnings.push({ title: `Chart comparison: ${widget.title}`, detail: 'The chart is exported with its base aggregation; the comparison overlay is not reproduced.' })
    }
    if (widget.kind === 'chart' && widget.aggregation === 'distinctCount') {
      warnings.push({ title: `Distinct count: ${widget.title}`, detail: 'Standard Excel PivotTables do not calculate distinct count without the Data Model. This export uses Count (non-empty values), so the result can differ from Dashcraft.' })
    }
    if (widget.kind === 'chart') {
      const category = dataset.columns.find((column) => column.id === widget.categoryFieldId)
      const categoryCount = category
        ? new Set(dataset.rows.map((row) => row[category.id]).filter((value) => value !== null && value !== undefined && String(value).trim() !== '').map((value) => String(value))).size
        : 0
      if (widget.limit > 0 && categoryCount > widget.limit) {
        warnings.push({ title: `Category limit: ${widget.title}`, detail: `Dashcraft limits this chart to ${widget.limit} categories, but the Excel PivotChart currently includes all ${categoryCount} categories.` })
      }
      if (widget.sort !== 'none') {
        warnings.push({ title: `Category sort: ${widget.title}`, detail: `The ${widget.sort === 'ascending' ? 'ascending' : 'descending'} category sort is not reproduced; Excel uses its PivotTable order.` })
      }
    }
  }

  for (const filter of dashboard.filters) {
    const field = dataset.columns.find((column) => column.id === filter.fieldId)
    if (!field) {
      warnings.push({ title: `Filter not exported: ${filter.label}`, detail: 'The configured filter field is missing from the current dataset.' })
    } else if (filter.kind === 'dateRange' && field.type !== 'date') {
      warnings.push({ title: `Timeline not exported: ${filter.label}`, detail: 'Excel timelines require a date-typed source column. This filter is exported as a category slicer instead.' })
    }
  }

  const exportDashboard: Dashboard = { ...dashboard, widgets: supportedWidgets }
  const code = buildExcelVbaModule(exportDashboard, dataset)
  const lintProblems = lintGeneratedVba(code)
  if (lintProblems.length > 0) {
    throw new Error(`Generated VBA failed structural checks: ${lintProblems.join('; ')}`)
  }

  const fileBase = sanitizeFileName(dashboard.name).toLowerCase().replace(/\s+/g, '-')
  return {
    code,
    warnings,
    fileName: `dashcraft-${fileBase || 'dashboard'}.bas`,
    mainMacro: 'BuildDashcraftDashboard',
  }
}

export function dashboardVbaBasFile(code: string): string {
  return wrapVbaBasFile(code)
}
