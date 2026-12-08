import { describe, expect, it } from 'vitest'
import type { Dashboard } from '@/domain/dashboard.types'
import type { Dataset, DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import { buildPowerBiExportWarnings, buildPowerBiProjectEntries, buildPowerBiProjectZip } from '@/services/powerbi-export.service'
import { createStoredZip } from '@/services/zip-store.service'

function makeColumn(id: string, displayName: string, type: DatasetColumn['type']): DatasetColumn {
  return {
    id,
    originalName: displayName,
    displayName,
    type,
    nullCount: 0,
    distinctCount: 3,
    sampleValues: [],
    inferenceConfidence: 1,
    typeMismatchCount: 0,
  }
}

const columns = [
  makeColumn('date', 'Order Date', 'date'),
  makeColumn('customer', 'Customer', 'text'),
  makeColumn('region', 'Region', 'text'),
  makeColumn('revenue', 'Revenue', 'number'),
  makeColumn('cost', 'Cost', 'number'),
  makeColumn('revenueCopy', 'Revenue', 'number'),
]

const rows: DatasetRow[] = [
  { date: '2026-01-02', customer: 'Ari', region: 'West', revenue: 120, cost: 40, revenueCopy: 10 },
  { date: '2026-02-03', customer: 'Bela', region: 'East', revenue: 180, cost: 60, revenueCopy: 20 },
]

const dataset: Dataset = {
  id: 'dataset-1',
  name: 'Sales',
  sourceFileName: 'sales.csv',
  sourceFileType: 'csv',
  createdAt: '2026-11-17T00:00:00.000Z',
  updatedAt: '2026-11-17T00:00:00.000Z',
  rowCount: rows.length,
  columns,
  rows,
  warnings: [],
}

const dashboard: Dashboard = {
  id: 'dashboard-1',
  name: 'Sales Dashboard',
  datasetId: dataset.id,
  createdAt: '2026-11-17T00:00:00.000Z',
  updatedAt: '2026-11-17T00:00:00.000Z',
  filters: [
    { id: 'filter-region', fieldId: 'region', kind: 'category', label: 'Region' },
    { id: 'filter-date', fieldId: 'date', kind: 'dateRange', label: 'Date' },
  ],
  widgets: [
    {
      id: 'kpi-margin',
      kind: 'kpi',
      title: 'Gross Margin',
      visible: true,
      order: 0,
      metric: 'margin',
      fieldId: 'revenue',
      secondaryFieldId: 'cost',
      numberFormat: 'default',
      comparisonType: 'target',
      comparisonValue: 100,
    },
    {
      id: 'kpi-rate',
      kind: 'kpi',
      title: 'Cost Ratio',
      visible: true,
      order: 1,
      metric: 'rate',
      fieldId: 'cost',
      secondaryFieldId: 'revenue',
      numberFormat: 'percent',
    },
    {
      id: 'revenue-line',
      kind: 'chart',
      title: 'Revenue by Month',
      visible: true,
      order: 2,
      chartType: 'line',
      categoryFieldId: 'date',
      valueFieldId: 'revenue',
      aggregation: 'sum',
      dateGroup: 'month',
      sort: 'ascending',
      limit: 12,
      comparisonType: 'target',
      comparisonValue: 150,
    },
    {
      id: 'revenue-category',
      kind: 'chart',
      title: 'Revenue by Region and Customer',
      visible: true,
      order: 3,
      chartType: 'bar',
      categoryFieldId: 'region',
      seriesFieldId: 'customer',
      valueFieldId: 'revenue',
      aggregation: 'sum',
      dateGroup: 'month',
      sort: 'descending',
      limit: 10,
    },
  ],
}

function findEntry(entries: ReturnType<typeof buildPowerBiProjectEntries>, suffix: string): string {
  const entry = entries.find((item) => item.path.endsWith(suffix))
  if (!entry || typeof entry.content !== 'string') throw new Error('Missing text entry: ' + suffix)
  return entry.content
}

describe('Power BI PBIP export', () => {
  it('writes a PBIP project with an embedded TMDL model and enhanced PBIR report', () => {
    const entries = buildPowerBiProjectEntries(dashboard, dataset)
    const paths = entries.map((entry) => entry.path)

    expect(paths).toContain('Sales_Dashboard.pbip')
    expect(paths).toContain('Sales_Dashboard.SemanticModel/definition.pbism')
    expect(paths).toContain('Sales_Dashboard.SemanticModel/definition/model.tmdl')
    expect(paths).toContain('Sales_Dashboard.SemanticModel/definition/tables/Dataset.tmdl')
    expect(paths).toContain('Sales_Dashboard.Report/definition.pbir')
    expect(paths).toContain('Sales_Dashboard.Report/definition/report.json')
    expect(paths).toContain('Sales_Dashboard.Report/definition/pages/pages.json')

    const modelDefinition = findEntry(entries, 'definition/model.tmdl')
    const modelLines = modelDefinition.split(/\r?\n/)
    expect(modelLines).toContain('ref table Dataset')
    expect(modelLines).not.toContain('    ref table Dataset')

    const project = JSON.parse(findEntry(entries, 'Sales_Dashboard.pbip'))
    expect(project.artifacts).toHaveLength(1)
    expect(project.artifacts[0].report.path).toBe('Sales_Dashboard.Report')

    const pbir = JSON.parse(findEntry(entries, 'definition.pbir'))
    expect(pbir.version).toBe('4.0')
    expect(pbir.datasetReference.byPath.path).toBe('../Sales_Dashboard.SemanticModel')

    const model = findEntry(entries, 'tables/Dataset.tmdl')
    expect(model).toContain("measure 'Gross Margin' = SUM('Dataset'[Revenue]) - SUM('Dataset'[Cost])")
    expect(model).toContain("measure 'Cost Ratio' = DIVIDE(SUM('Dataset'[Cost]), SUM('Dataset'[Revenue]))")
    expect(model).toContain("column 'Revenue (2)'")
    expect(model).toContain('Binary.FromText(')
    expect(model).toContain('Table.TransformColumnTypes')

    const pageJson = JSON.parse(findEntry(entries, '/page.json'))
    expect(pageJson.displayName).toBe('Dashboard')
    expect(pageJson.width).toBe(1280)

    const visualFiles = entries.filter((entry) => entry.path.endsWith('/visual.json'))
    expect(visualFiles.length).toBe(2 + 2 + 2)
    const visuals = visualFiles.map((entry) => JSON.parse(String(entry.content)))
    expect(visuals.some((visual) => visual.visual.visualType === 'cardVisual')).toBe(true)
    expect(visuals.some((visual) => visual.visual.visualType === 'slicer')).toBe(true)
    expect(visuals.some((visual) => visual.visual.visualType === 'lineChart')).toBe(true)
    expect(visuals.some((visual) => visual.visual.visualType === 'barChart')).toBe(true)
  })

  it('documents lossy mappings and preserves the selected chart type when a target is configured', () => {
    const targetBar = {
      id: 'target-bar',
      kind: 'chart' as const,
      title: 'Revenue Target',
      visible: true,
      order: 10,
      chartType: 'bar' as const,
      categoryFieldId: 'region',
      valueFieldId: 'revenue',
      aggregation: 'sum' as const,
      dateGroup: 'month' as const,
      sort: 'descending' as const,
      limit: 8,
      comparisonType: 'target' as const,
      comparisonValue: 250,
    }
    const histogram = {
      ...targetBar,
      id: 'histogram',
      title: 'Revenue Distribution',
      chartType: 'histogram' as const,
      categoryFieldId: 'revenue',
      comparisonType: 'none' as const,
      comparisonValue: undefined,
    }
    const heatmap = {
      ...targetBar,
      id: 'heatmap',
      title: 'Revenue Matrix',
      chartType: 'heatmap' as const,
      seriesFieldId: 'customer',
      comparisonType: 'none' as const,
      comparisonValue: undefined,
    }
    const compatibilityDashboard: Dashboard = {
      ...dashboard,
      layout: { mode: 'freeform' },
      background: { kind: 'solid', color: '#f5f5f5' },
      filters: [
        ...dashboard.filters,
        { id: 'filter-customer', fieldId: 'customer', kind: 'category', label: 'Customer' },
        { id: 'filter-revenue', fieldId: 'revenue', kind: 'category', label: 'Revenue' },
        { id: 'filter-cost', fieldId: 'cost', kind: 'category', label: 'Cost' },
      ],
      widgets: [targetBar, histogram, heatmap],
    }

    const warnings = buildPowerBiExportWarnings(compatibilityDashboard, dataset)
    expect(warnings.some((warning) => warning.includes('Posisi dan ukuran Freeform'))).toBe(true)
    expect(warnings.some((warning) => warning.includes('Hanya 4 dari 5'))).toBe(true)
    expect(warnings.some((warning) => warning.includes('Pilihan filter aktif'))).toBe(true)
    expect(warnings.some((warning) => warning.includes('Pengaturan sort dan Top-N'))).toBe(true)
    expect(warnings.some((warning) => warning.includes('Histogram'))).toBe(true)
    expect(warnings.some((warning) => warning.includes('Heatmap'))).toBe(true)
    expect(warnings.some((warning) => warning.includes('Target pada chart'))).toBe(true)
    expect(warnings.some((warning) => warning.includes('date table khusus'))).toBe(true)

    const entries = buildPowerBiProjectEntries(compatibilityDashboard, dataset)
    const rootReadme = String(entries.find((entry) => entry.path === 'README.md')?.content ?? '')
    const reportReadme = String(entries.find((entry) => entry.path.endsWith('.Report/README.md'))?.content ?? '')
    expect(rootReadme).toContain('Compatibility notes')
    expect(rootReadme).toContain('Histogram')
    expect(reportReadme).toContain('Compatibility notes')

    const visuals = entries
      .filter((entry) => entry.path.endsWith('/visual.json'))
      .map((entry) => JSON.parse(String(entry.content)))
    const exportedTargetBar = visuals.find((item) =>
      item.visual.query.queryState.Y?.projections?.length === 2,
    )
    expect(exportedTargetBar?.visual.visualType).toBe('barChart')
  })

  it('keeps count charts without value fields and reports unsupported target roles accurately', () => {
    const countChart = {
      id: 'count-by-month',
      kind: 'chart' as const,
      title: 'Orders per Month',
      visible: true,
      order: 0,
      chartType: 'column' as const,
      categoryFieldId: 'date',
      aggregation: 'count' as const,
      dateGroup: 'month' as const,
      sort: 'descending' as const,
      limit: 6,
    }
    const missingMetric = {
      ...countChart,
      id: 'sum-without-value',
      title: 'Revenue Sum Without Field',
      aggregation: 'sum' as const,
    }
    const targetScatter = {
      id: 'target-scatter',
      kind: 'chart' as const,
      title: 'Target Scatter',
      visible: true,
      order: 1,
      chartType: 'scatter' as const,
      categoryFieldId: 'region',
      valueFieldId: 'revenue',
      secondaryValueFieldId: 'cost',
      aggregation: 'sum' as const,
      secondaryAggregation: 'sum' as const,
      dateGroup: 'month' as const,
      sort: 'none' as const,
      limit: 10,
      comparisonType: 'target' as const,
      comparisonValue: 100,
    }
    const targetTable = { ...targetScatter, id: 'target-table', title: 'Target Table', chartType: 'table' as const }
    const targetHeatmap = { ...targetScatter, id: 'target-heatmap', title: 'Target Heatmap', chartType: 'heatmap' as const, seriesFieldId: 'customer' }
    const compatibilityDashboard: Dashboard = {
      ...dashboard,
      widgets: [countChart, missingMetric, targetScatter, targetTable, targetHeatmap],
    }

    const warnings = buildPowerBiExportWarnings(compatibilityDashboard, dataset)
    const exportedEntries = buildPowerBiProjectEntries(compatibilityDashboard, dataset)
    const countVisual = exportedEntries
      .filter((entry) => entry.path.endsWith('/visual.json'))
      .map((entry) => JSON.parse(String(entry.content)))
      .find((item) =>
        item.visual.visualType === 'columnChart'
        && item.visual.query.queryState.Y?.projections?.[0]?.field?.Measure?.Property === 'Row Count',
      )
    expect(countVisual).toBeTruthy()
    expect(warnings.some((warning) => warning.includes('Orders per Month') && warning.includes('field nilai'))).toBe(false)
    expect(warnings.some((warning) => warning.includes('Revenue Sum Without Field') && warning.includes('measure di Power BI dapat menjadi kosong'))).toBe(true)
    expect(warnings.some((warning) => warning.includes('Pengelompokan tanggal month') && warning.includes('Revenue Sum Without Field'))).toBe(true)
    expect(warnings.some((warning) => warning.includes('sort dan Top-N') && warning.includes('Revenue Sum Without Field'))).toBe(true)
    expect(warnings.some((warning) => warning.includes('Target Scatter') && warning.includes('tidak diekspor'))).toBe(true)
    expect(warnings.some((warning) => warning.includes('Target Table') && warning.includes('tidak diekspor'))).toBe(true)
    expect(warnings.some((warning) => warning.includes('Target Heatmap') && warning.includes('tidak diekspor'))).toBe(true)
  })

  it('embeds the source rows in Power Query as UTF-8 Base64 CSV', () => {
    const entries = buildPowerBiProjectEntries(dashboard, dataset)
    const model = findEntry(entries, 'tables/Dataset.tmdl')
    const encoded = model.match(/Binary\.FromText\("([A-Za-z0-9+/=]+)"/)?.[1]
    expect(encoded).toBeTruthy()
    const csv = Buffer.from(encoded!, 'base64').toString('utf8')
    expect(csv).toContain('"Order Date","Customer","Region","Revenue","Cost","Revenue (2)"')
    expect(csv).toContain('"2026-01-02","Ari","West","120","40","10"')
    expect(csv).toContain('"2026-02-03","Bela","East","180","60","20"')
  })

  it('normalizes Indonesian numeric and date strings before embedding typed columns', () => {
    const localizedDataset: Dataset = {
      ...dataset,
      rows: [{
        date: '16/11/2026',
        customer: 'Citra',
        region: 'South',
        revenue: '1.234,5',
        cost: '234,5',
        revenueCopy: '1.000',
      }],
      rowCount: 1,
    }
    const entries = buildPowerBiProjectEntries(dashboard, localizedDataset)
    const model = findEntry(entries, 'tables/Dataset.tmdl')
    const encoded = model.split('Binary.FromText("')[1]?.split('"')[0]
    expect(encoded).toBeTruthy()
    const csv = Buffer.from(encoded!, 'base64').toString('utf8')
    expect(csv).toContain('"2026-11-16","Citra","South","1234.5","234.5","1000"')
  })

  it('keeps offset timestamps as instants when embedding date columns', () => {
    const timestampDataset: Dataset = {
      ...dataset,
      rows: [{
        date: '2026-11-16T00:30:00+14:00',
        customer: 'Citra',
        region: 'South',
        revenue: 100,
        cost: 20,
        revenueCopy: 5,
      }],
      rowCount: 1,
    }
    const entries = buildPowerBiProjectEntries(dashboard, timestampDataset)
    const model = findEntry(entries, 'tables/Dataset.tmdl')
    const encoded = model.split('Binary.FromText("')[1]?.split('"')[0]
    expect(encoded).toBeTruthy()
    const csv = Buffer.from(encoded!, 'base64').toString('utf8')
    expect(csv).toContain('"2026-11-15T10:30:00.000Z","Citra"')
  })

  it('exports Excel Date values as local wall-clock values without an offset', () => {
    const excelDateDataset: Dataset = {
      ...dataset,
      rows: [{
        date: new Date(2026, 10, 16),
        customer: 'Citra',
        region: 'South',
        revenue: 100,
        cost: 20,
        revenueCopy: 5,
      }],
      rowCount: 1,
    }
    const entries = buildPowerBiProjectEntries(dashboard, excelDateDataset)
    const model = findEntry(entries, 'tables/Dataset.tmdl')
    const encoded = model.split('Binary.FromText("')[1]?.split('"')[0]
    expect(encoded).toBeTruthy()
    const csv = Buffer.from(encoded!, 'base64').toString('utf8')
    expect(csv).toContain('"2026-11-16","Citra"')
  })

  it('rejects missing dataset columns or rows instead of producing a broken project', () => {
    expect(() => buildPowerBiProjectEntries(dashboard, { ...dataset, columns: [] }))
      .toThrow('Dataset tidak memiliki kolom')
    expect(() => buildPowerBiProjectEntries(dashboard, { ...dataset, rows: [], rowCount: 0 }))
      .toThrow('Dataset tidak memiliki baris')
  })

  it('creates a valid stored ZIP with UTF-8 file names and contents', async () => {
    const blob = createStoredZip([
      { path: 'Reports/hello.txt', content: 'hello world' },
      { path: 'Data/測試.csv', content: 'name,value\nAri,10\n' },
    ])
    const bytes = new Uint8Array(await blob.arrayBuffer())
    const view = new DataView(bytes.buffer)
    expect(view.getUint32(0, true)).toBe(0x04034b50)
    expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50)

    const nameLength = view.getUint16(26, true)
    const extraLength = view.getUint16(28, true)
    const compressedSize = view.getUint32(18, true)
    const firstName = new TextDecoder().decode(bytes.slice(30, 30 + nameLength))
    const firstContent = new TextDecoder().decode(bytes.slice(30 + nameLength + extraLength, 30 + nameLength + extraLength + compressedSize))
    expect(firstName).toBe('Reports/hello.txt')
    expect(firstContent).toBe('hello world')
    expect(new TextDecoder().decode(bytes)).toContain('Data/測試.csv')
  })

  it('rejects invalid ZIP input paths and empty archives', () => {
    expect(() => createStoredZip([])).toThrow('empty')
    expect(() => createStoredZip([{ path: '../escape.txt', content: 'blocked' }])).toThrow('invalid path')
  })

  it('returns a downloadable ZIP blob for a PBIP project', async () => {
    const blob = buildPowerBiProjectZip(dashboard, dataset)
    expect(blob.type).toBe('application/zip')
    const bytes = new Uint8Array(await blob.arrayBuffer())
    expect(new DataView(bytes.buffer).getUint32(0, true)).toBe(0x04034b50)
  })
})
