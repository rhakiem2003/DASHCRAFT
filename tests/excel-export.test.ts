import * as XLSX from 'xlsx'
import { describe, expect, it } from 'vitest'
import type { Dataset, DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { Dashboard } from '@/domain/dashboard.types'
import type { ActiveFilterState } from '@/domain/filter.types'
import { buildDashboardExcelBlob, buildDashboardXlsmStarterBlob } from '@/services/excel-export.service'
import { readStoredZip } from '@/services/zip-store.service'

const columns: DatasetColumn[] = [
  { id: 'date', originalName: 'Date', displayName: 'Tanggal', type: 'date', nullCount: 0, distinctCount: 2, sampleValues: ['2026-01-01'], inferenceConfidence: 1, typeMismatchCount: 0 },
  { id: 'branch', originalName: 'Branch', displayName: 'Cabang', type: 'text', nullCount: 0, distinctCount: 2, sampleValues: ['Jakarta', 'Depok'], inferenceConfidence: 1, typeMismatchCount: 0 },
  { id: 'gender', originalName: 'Gender', displayName: 'Gender', type: 'text', nullCount: 0, distinctCount: 2, sampleValues: ['Pria', 'Wanita'], inferenceConfidence: 1, typeMismatchCount: 0 },
  { id: 'revenue', originalName: 'Revenue', displayName: 'Pendapatan', type: 'number', nullCount: 0, distinctCount: 3, sampleValues: [100, 200, 150], inferenceConfidence: 1, typeMismatchCount: 0 },
  { id: 'cost', originalName: 'Cost', displayName: 'Biaya', type: 'number', nullCount: 0, distinctCount: 2, sampleValues: [40, 70], inferenceConfidence: 1, typeMismatchCount: 0 },
]

const rows: DatasetRow[] = [
  { date: '2026-01-10', branch: 'Jakarta', gender: 'Pria', revenue: 100, cost: 40 },
  { date: '2026-01-20', branch: 'Jakarta', gender: 'Wanita', revenue: 200, cost: 70 },
  { date: '2026-02-10', branch: 'Depok', gender: 'Pria', revenue: 150, cost: 60 },
]

const dataset: Dataset = {
  id: 'dataset-1',
  name: 'Sales',
  sourceFileName: 'sales.csv',
  sourceFileType: 'csv',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  rowCount: rows.length,
  columns,
  rows,
  warnings: [],
}

const dashboard: Dashboard = {
  id: 'dashboard-1',
  name: 'Sales Dashboard',
  datasetId: dataset.id,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  filters: [],
  widgets: [
    {
      id: 'kpi-margin',
      kind: 'kpi',
      title: 'Margin',
      visible: true,
      order: 0,
      metric: 'margin',
      fieldId: 'revenue',
      secondaryFieldId: 'cost',
      numberFormat: 'default',
    },
    {
      id: 'chart-branch-gender',
      kind: 'chart',
      title: 'Pendapatan per Cabang dan Gender',
      visible: true,
      order: 1,
      chartType: 'column',
      categoryFieldId: 'branch',
      seriesFieldId: 'gender',
      valueFieldId: 'revenue',
      aggregation: 'sum',
      dateGroup: 'month',
      sort: 'descending',
      limit: 10,
      comparisonType: 'category',
    },
  ],
}

async function readWorkbook(filteredRows = rows) {
  const blob = buildDashboardExcelBlob(dashboard, dataset, filteredRows)
  return XLSX.read(await blob.arrayBuffer(), { type: 'array', cellNF: true })
}

describe('Excel workbook export', () => {
  it('creates an xlsm starter with the full data table and macro-enabled workbook content type', async () => {
    const blob = buildDashboardXlsmStarterBlob(dashboard, dataset)
    const workbook = XLSX.read(await blob.arrayBuffer(), { type: 'array' })
    const entries = readStoredZip(new Uint8Array(await blob.arrayBuffer()))
    const contentTypes = String(entries.find((entry) => entry.path === '[Content_Types].xml')?.content)
    const table = String(entries.find((entry) => entry.path === 'xl/tables/table1.xml')?.content)
    const sheetRows = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets.Data, { header: 1 })

    expect(blob.type).toBe('application/vnd.ms-excel.sheet.macroenabled.12')
    expect(workbook.SheetNames).toEqual(['Data'])
    expect(sheetRows).toHaveLength(rows.length + 1)
    expect(sheetRows[1]?.[3]).toBe(100)
    expect(contentTypes).toContain('application/vnd.ms-excel.sheet.macroEnabled.main+xml')
    expect(table).toContain('name="DashcraftData"')
  })

  it('creates Data, Pivot and Dashboard worksheets', async () => {
    const workbook = await readWorkbook()
    expect(workbook.SheetNames).toEqual(['Data', 'Pivot', 'Dashboard', 'Catatan Ekspor'])
    const notes = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets['Catatan Ekspor'], { header: 1 })
    expect(notes.some((row) => row[0] === 'Data' && String(row[1]).includes('helper'))).toBe(false)
  })

  it('exports the full source dataset and keeps numeric values numeric', async () => {
    const workbook = await readWorkbook()
    const data = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets.Data, { header: 1 })
    expect(data).toHaveLength(4)
    expect(data[0]).toEqual(['Tanggal', 'Cabang', 'Gender', 'Pendapatan', 'Biaya'])
    expect(data[1]?.[3]).toBe(100)
  })

  it('applies readable date and numeric formats to source data', async () => {
    const workbook = await readWorkbook()
    const data = workbook.Sheets.Data
    expect(data.A2?.z).toBe('dd/mm/yyyy')
    expect(data.D2?.z).toBe('#,##0.##')
  })

  it('packages a native Data table with matching worksheet, relationship and content-type parts', async () => {
    const blob = buildDashboardExcelBlob(dashboard, dataset, rows)
    const entries = readStoredZip(new Uint8Array(await blob.arrayBuffer()))
    const parts = new Map(entries.map((entry) => [entry.path, entry.content]))
    const sheet = String(parts.get('xl/worksheets/sheet1.xml'))
    const relationships = String(parts.get('xl/worksheets/_rels/sheet1.xml.rels'))
    const table = String(parts.get('xl/tables/table1.xml'))
    const contentTypes = String(parts.get('[Content_Types].xml'))

    expect(sheet).toContain('<tableParts count="1"><tablePart r:id="rId1"/></tableParts>')
    expect(relationships).toContain('Id="rId1"')
    expect(relationships).toContain('Target="../tables/table1.xml"')
    expect(table).toContain('name="DashcraftData" displayName="DashcraftData" ref="A1:E4"')
    expect(table).toContain('<autoFilter ref="A1:E4"/>')
    expect(table).toContain('<tableColumns count="5">')
    expect(table).toContain('name="Tanggal"')
    expect(contentTypes).toContain('PartName="/xl/tables/table1.xml"')
    expect(contentTypes).toContain('ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.table+xml"')
  })

  it('makes duplicate and blank display names unique in the Excel table headers', async () => {
    const duplicateDataset: Dataset = {
      ...dataset,
      columns: columns.map((column, index) => ({
        ...column,
        displayName: index === 1 || index === 2 ? 'Region' : index === 3 ? '' : column.displayName,
      })),
    }
    const blob = buildDashboardExcelBlob(dashboard, duplicateDataset, rows)
    const workbook = XLSX.read(await blob.arrayBuffer(), { type: 'array' })
    const data = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets.Data, { header: 1 })
    expect(data[0]).toEqual(['Tanggal', 'Region', 'Region (2)', 'Kolom 4', 'Biaya'])
  })

  it('uses a hidden row-count helper for true Count PivotTables and documents export semantics', async () => {
    const countDashboard: Dashboard = {
      ...dashboard,
      widgets: [{
        id: 'chart-count',
        kind: 'chart',
        title: 'Jumlah transaksi per cabang',
        visible: true,
        order: 0,
        chartType: 'column',
        categoryFieldId: 'branch',
        aggregation: 'count',
        dateGroup: 'month',
        sort: 'none',
        limit: 10,
      }],
    }
    const blob = buildDashboardExcelBlob(countDashboard, dataset, rows.slice(0, 1))
    const workbook = XLSX.read(await blob.arrayBuffer(), { type: 'array', cellNF: true })
    const data = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets.Data, { header: 1 })
    const entries = readStoredZip(new Uint8Array(await blob.arrayBuffer()))
    const pivot = String(entries.find((entry) => entry.path === 'xl/pivotTables/pivotTable1.xml')?.content)
    const cache = String(entries.find((entry) => entry.path === 'xl/pivotCache/pivotCacheDefinition1.xml')?.content)
    const dataXml = String(entries.find((entry) => entry.path === 'xl/worksheets/sheet1.xml')?.content)
    const notes = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets['Catatan Ekspor'], { header: 1 })

    expect(data[0]).toEqual(['Tanggal', 'Cabang', 'Gender', 'Pendapatan', 'Biaya', 'DC_Row_Count'])
    expect(data.slice(1).map((row) => row[5])).toEqual([1, 1, 1])
    expect(dataXml).toMatch(/<col min="6" max="6"[^>]*hidden="(?:1|true)"/)
    expect(cache).toContain('cacheFields count="6"')
    expect(cache).toContain('name="DC_Row_Count"')
    expect(pivot).toContain('fld="5"')
    expect(pivot).toContain('subtotal="count"')
    expect(notes.some((row) => row[0] === 'Pivot' && String(row[1]).includes('statis'))).toBe(true)
    expect(notes.some((row) => row[0] === 'Visual interaktif' && String(row[1]).includes('tidak membuat PivotChart'))).toBe(true)
    expect(notes.some((row) => row[0] === 'Count' && String(row[1]).includes('kolom helper tersembunyi'))).toBe(true)
    expect(workbook.Sheets['Dashboard']).toBeTruthy()
  })

  it('creates a static category-by-series summary and labels it honestly', async () => {
    const workbook = await readWorkbook()
    const pivot = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets.Pivot, { header: 1 })
    expect(pivot[0]?.[0]).toBe('DASHCRAFT — Ringkasan Pivot (statis)')
    expect(pivot[1]?.[0]).toContain('bukan PivotTable interaktif Excel')
    expect(pivot.some((row) => row[0] === 'Jakarta' && row.includes(100) && row.includes(200))).toBe(true)
  })

  it('uses the active filtered rows for summaries but keeps all source rows in Data', async () => {
    const workbook = await readWorkbook([rows[0]])
    const data = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets.Data, { header: 1 })
    const pivot = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets.Pivot, { header: 1 })
    expect(data).toHaveLength(4)
    expect(pivot[2]).toEqual(['Baris sumber: 3', 'Baris yang diringkas: 1'])
  })

  it('lists current selections for each dashboard filter', async () => {
    const filterDashboard: Dashboard = {
      ...dashboard,
      filters: [
        { id: 'branch-filter', fieldId: 'branch', kind: 'category', label: 'Branch' },
        { id: 'date-filter', fieldId: 'date', kind: 'dateRange', label: 'Date' },
      ],
    }
    const activeFilters: ActiveFilterState = {
      categoryValues: { branch: ['Jakarta'] },
      dateRanges: { date: { start: '2026-01-01', end: '2026-01-31' } },
    }
    const blob = buildDashboardExcelBlob(filterDashboard, dataset, rows, activeFilters)
    const workbook = XLSX.read(await blob.arrayBuffer(), { type: 'array' })
    const summary = XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets.Dashboard, { header: 1 })
    expect(summary).toContainEqual(['Cabang', 'Kategori', 'Jakarta'])
    expect(summary).toContainEqual(['Tanggal', 'Rentang tanggal', '2026-01-01 – 2026-01-31'])
  })

  it('embeds the snapshot image and opens the workbook on Dashboard', async () => {
    const blob = buildDashboardExcelBlob(dashboard, dataset, rows, undefined, {
      dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/9xoAAAAASUVORK5CYII=',
      width: 800,
      height: 600,
    })
    const entries = readStoredZip(new Uint8Array(await blob.arrayBuffer()))
    const parts = new Map(entries.map((entry) => [entry.path, entry.content]))
    expect(String(parts.get('xl/worksheets/sheet3.xml'))).toContain('<drawing r:id="rId1"/>')
    expect(String(parts.get('xl/drawings/drawing1.xml'))).toContain('<xdr:row>8</xdr:row>')
    expect(String(parts.get('xl/drawings/drawing1.xml'))).toContain('cx="7620000" cy="5715000"')
    expect(parts.get('xl/media/dashboard.png')).toBeInstanceOf(Uint8Array)
    expect(String(parts.get('[Content_Types].xml'))).toContain('Extension="png" ContentType="image/png"')
    expect(String(parts.get('xl/workbook.xml'))).toMatch(/activeTab="2"/)
  })
})
