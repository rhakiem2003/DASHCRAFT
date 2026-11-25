import { describe, expect, it } from 'vitest'
import type { Dataset, DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { Dashboard } from '@/domain/dashboard.types'
import { buildExcelVbaModule } from '@/services/excel-vba-export.service'
import { generateDashboardVbaExport } from '@/services/dashboard-vba-export.service'

const dataset: Dataset = {
  id: 'dummy',
  name: 'Dummy sales',
  sourceFileName: 'dummy.csv',
  sourceFileType: 'csv',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  rowCount: 2,
  columns: [
    { id: 'product', originalName: 'Product', displayName: 'Product', type: 'text', nullCount: 0, distinctCount: 2, sampleValues: ['Tea', 'Coffee'], inferenceConfidence: 1, typeMismatchCount: 0 },
    { id: 'sales', originalName: 'Net "Sales"', displayName: 'Net Sales', type: 'number', nullCount: 0, distinctCount: 2, sampleValues: [12, 25], inferenceConfidence: 1, typeMismatchCount: 0 },
  ],
  rows: [{ product: 'Tea', sales: 12 }, { product: 'Coffee', sales: 25 }],
  warnings: [],
}

const dashboard: Dashboard = {
  id: 'dashboard-dummy',
  name: 'Sales "West"',
  datasetId: dataset.id,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  filters: [],
  widgets: [
    { id: 'kpi-sales', kind: 'kpi', title: 'Net "Sales"', visible: true, order: 0, metric: 'sum', fieldId: 'sales', numberFormat: 'default' },
    { id: 'chart-product', kind: 'chart', title: 'Sales by Product', visible: true, order: 1, chartType: 'column', categoryFieldId: 'product', valueFieldId: 'sales', aggregation: 'sum', dateGroup: 'month', sort: 'descending', limit: 10 },
  ],
}

function countLines(code: string, pattern: RegExp): number {
  return code.split(/\r?\n/).filter((line) => pattern.test(line.trim())).length
}

describe('Excel VBA generation', () => {
  it('matches the dashboard layout and connects native slicers to chart and KPI pivots', () => {
    const dashboardWithFilters: Dashboard = {
      ...dashboard,
      filters: [{ id: 'product-filter', fieldId: 'product', kind: 'category', label: 'Product' }],
    }
    const result = generateDashboardVbaExport(dashboardWithFilters, dataset)

    expect(result.code).toContain('BuildDashboardShell wsDash')
    expect(result.code).toContain('"dummy.csv " & ChrW(183) & " 2 baris " & ChrW(183) & " 2 visual"')
    expect(result.code).toContain('RGB(15, 35, 81)')
    expect(result.code).toContain('AddKpiLive wsDash, wsData, wsPivot, cache')
    expect(result.code).toContain('DrawKpiCard wsDash, valueCell, title, metric')
    expect(result.code).toContain('DC_KPI_ROWS As Long = 1')
    expect(result.code).toContain('"Spreadsheet to dashboard"')
    expect(result.code).toContain('"DC_KPI_Icon_"')
    expect(result.code).toContain('AddDashboardFilter wsDash, wsPivot, "DC_Pivot_1", "Product", "Product"')
    expect(result.code).toContain('ThisWorkbook.SlicerCaches.Add2(sourcePivot, fieldName, cacheName, xlSlicer)')
    expect(result.code).toContain('slicerCache.PivotTables.AddPivotTable connectedPivot')
    expect(result.code).toContain('.ShowAllFieldButtons = False')
    expect(result.code).toContain('On Error Resume Next')
    expect(result.code).toContain('rail.Fill.Solid')
    expect(result.code).toContain('cardShape.Fill.Solid')
    expect(result.code).toContain('.ChartArea.RoundedCorners = True')
    expect(result.code).toContain('.ChartGroups(1).GapWidth = 60')
    expect(result.code).toContain('PrepareRowCountColumn wsData')
    expect(result.code).toContain('If fieldName = "DC_RowCount" Then')
    expect(result.code).toContain('valueBox.DrawingObject.Formula')
    expect(result.code).toContain("valueCell.Formula = \"='Pivot'!\"")
    expect(result.warnings.map((warning) => warning.title)).toContain('Category sort: Sales by Product')
  })

  it('uses an Excel timeline for a date-range filter', () => {
    const dateColumn: DatasetColumn = {
      id: 'date', originalName: 'Sale Date', displayName: 'Tanggal', type: 'date', nullCount: 0,
      distinctCount: 2, sampleValues: ['2026-01-01'], inferenceConfidence: 1, typeMismatchCount: 0,
    }
    const datedDataset: Dataset = {
      ...dataset,
      columns: [...dataset.columns, dateColumn],
      rows: dataset.rows.map((row, index) => ({ ...row, date: `2026-01-0${index + 1}` })) as DatasetRow[],
    }
    const datedDashboard: Dashboard = {
      ...dashboard,
      filters: [{ id: 'date-filter', fieldId: 'date', kind: 'dateRange', label: 'Sale Date' }],
    }
    const code = generateDashboardVbaExport(datedDashboard, datedDataset).code

    expect(code).toContain('AddDashboardFilter wsDash, wsPivot, "DC_Pivot_1", "Sale Date", "Sale Date"')
    expect(code).toContain('xlTimeline')
    expect(code).toContain('slicer.TimelineViewState.Level = xlTimelineLevelMonths')
    expect(code).not.toContain('slicerCache.TimelineState.Level')
  })

  it('allocates additional KPI rows before charts when the active dashboard has more than four KPIs', () => {
    const fiveKpiDashboard: Dashboard = {
      ...dashboard,
      widgets: [
        ...dashboard.widgets,
        { id: 'kpi-extra-1', kind: 'kpi', title: 'Extra 1', visible: true, order: 2, metric: 'sum', fieldId: 'sales', numberFormat: 'default' },
        { id: 'kpi-extra-2', kind: 'kpi', title: 'Extra 2', visible: true, order: 3, metric: 'sum', fieldId: 'sales', numberFormat: 'default' },
        { id: 'kpi-extra-3', kind: 'kpi', title: 'Extra 3', visible: true, order: 4, metric: 'sum', fieldId: 'sales', numberFormat: 'default' },
        { id: 'kpi-extra-4', kind: 'kpi', title: 'Extra 4', visible: true, order: 5, metric: 'sum', fieldId: 'sales', numberFormat: 'default' },
      ],
    }
    const code = buildExcelVbaModule(fiveKpiDashboard, dataset)

    expect(code).toContain('DC_KPI_ROWS As Long = 2')
    expect(code).toContain('250, 354, 826, 104')
    expect(code).toContain('250, 472, 826, 340')
  })

  it('exports the dashboard bento spans and freeform positions instead of imposing a fixed two-column grid', () => {
    const customDashboard: Dashboard = {
      ...dashboard,
      layout: { mode: 'freeform' },
      widgets: dashboard.widgets.map((widget, index) => ({
        ...widget,
        freeformPos: { x: 40 + index * 20, y: 30 + index * 25, w: 360, h: 220 },
      })),
    }
    const code = buildExcelVbaModule(customDashboard, dataset)
    expect(code).toContain('290, 266, 360, 220')
    expect(code).toContain('310, 291, 360, 220')
  })

  it('generates a standard module from current KPI, chart, data field, and title configuration', () => {
    const code = buildExcelVbaModule(dashboard, dataset)
    expect(code.startsWith('Option Explicit')).toBe(true)
    expect(code).toContain('"Sales ""West"""')
    expect(code).toContain('"Net ""Sales"""')
    expect(code).toContain('"Product"')
    expect(code).toContain('"Net ""Sales""", "Net Sales"')
    expect(code).toContain('CreatePivotTable')
    expect(code).toContain('rowTop = wsPivot.Cells(wsPivot.Rows.Count, 1).End(xlUp).Row + 3')
    expect(code).toContain('RefreshDashcraftDashboard')
    expect(code).toContain('"Sales by Product"')
    expect(code).toContain('"Net Sales"')
    expect(code).toContain('"sum", xlSum, 51, 0, 14175773')
    expect(code).toContain('.ChartTitle.Font.Name = "Aptos"')
    expect(code).not.toContain('ChartTitle.Format.TextFrame2')
  })

  it('prepares explicit month buckets before creating date PivotTables', () => {
    const dateDataset: Dataset = {
      ...dataset,
      columns: [...dataset.columns, {
        id: 'order-date', originalName: 'Order Date', displayName: 'Date', type: 'date', nullCount: 0,
        distinctCount: 2, sampleValues: ['2026-01-15'], inferenceConfidence: 1, typeMismatchCount: 0,
      }],
      rows: dataset.rows.map((row, index) => ({ ...row, 'order-date': index === 0 ? '2026-01-15' : '2026-02-02' })),
    }
    const dateDashboard: Dashboard = {
      ...dashboard,
      widgets: [
        dashboard.widgets[0]!,
        {
          id: 'chart-date', kind: 'chart', title: 'Sales by Month', visible: true, order: 1,
          chartType: 'line', categoryFieldId: 'order-date', valueFieldId: 'sales', aggregation: 'sum',
          dateGroup: 'month', sort: 'ascending', limit: 12,
        },
      ],
    }
    const code = buildExcelVbaModule(dateDashboard, dateDataset)
    expect(code).toContain('PrepareDateBucket wsData, "Order Date", "Date", "DC_DateBucket_1", "month"')
    expect(code).toContain('"DC_DateBucket_1", "DC_DateBucket_1"')
    expect(code).not.toContain('.Group Periods:=')
  })

  it('warns when distinct count, category limit, and category sort are not faithfully reproduced', () => {
    const limitedDashboard: Dashboard = {
      ...dashboard,
      widgets: [
        dashboard.widgets[0]!,
        { ...dashboard.widgets[1]!, aggregation: 'distinctCount', limit: 1, sort: 'ascending' },
      ],
    }
    const result = generateDashboardVbaExport(limitedDashboard, dataset)
    const warningTitles = result.warnings.map((warning) => warning.title)
    expect(warningTitles).toContain('Distinct count: Sales by Product')
    expect(warningTitles).toContain('Category limit: Sales by Product')
    expect(warningTitles).toContain('Category sort: Sales by Product')
  })

  it('keeps generated VBA procedure and block delimiters balanced for a dummy dataset', () => {
    const code = buildExcelVbaModule(dashboard, dataset)
    const localVariables = [
      'wsSource', 'wsData', 'wsDash', 'wsPivot', 'sourceRange', 'cache', 'missingMessage', 'shapeIndex', 'oldPivot',
      'lastCol', 'col', 'foundCol', 'fieldCol', 'secondCol', 'lastRow', 'result',
      'card', 'leftPos', 'topPos', 'seen', 'cell', 'pt', 'chartObject', 'categoryCol', 'valueCol', 'seriesCol', 'rowTop',
      'sourceCol', 'targetCol', 'rowIndex', 'sourceValue', 'dateValue',
    ]
    for (const variable of localVariables) {
      expect(code).toMatch(new RegExp(`^\\s*Dim ${variable} As \\w+`, 'im'))
    }
    expect(code).toContain('On Error GoTo BuildFailed')
    expect(countLines(code, /^(Public|Private) Sub\b/i)).toBe(countLines(code, /^End Sub$/i))
    expect(countLines(code, /^(Public|Private) Function\b/i)).toBe(countLines(code, /^End Function$/i))
    expect(countLines(code, /^For\b/i)).toBe(countLines(code, /^Next\b/i))
    expect(countLines(code, /^With\b/i)).toBe(countLines(code, /^End With$/i))
    expect(countLines(code, /^Select Case\b/i)).toBe(countLines(code, /^End Select$/i))
    expect(countLines(code, /^If\b.*\bThen$/i)).toBe(countLines(code, /^End If$/i))
  })
})
