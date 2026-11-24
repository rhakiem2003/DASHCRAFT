import { describe, expect, it } from 'vitest'
import { buildDashboardExcelBlob } from '@/services/excel-export.service'
import { readStoredZip } from '@/services/zip-store.service'
import type { Dataset, DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { Dashboard } from '@/domain/dashboard.types'

const columns: DatasetColumn[] = [
  { id: 'cat', displayName: 'Category', type: 'text', originalName: 'Cat', nullCount: 0, distinctCount: 2, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
  { id: 'val', displayName: 'Value', type: 'number', originalName: 'Val', nullCount: 0, distinctCount: 2, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
]

const rows: DatasetRow[] = [
  { cat: 'A', val: 10 },
  { cat: 'B', val: 20 },
]

const dataset: Dataset = {
  id: 'ds1', name: 'Test', sourceFileName: 't.csv', sourceFileType: 'csv', createdAt: '', updatedAt: '', rowCount: 2, columns, rows, warnings: []
}

const dashboard: Dashboard = {
  id: 'db1', name: 'Dash', datasetId: 'ds1', createdAt: '', updatedAt: '', filters: [],
  widgets: [
    {
      id: 'c1', kind: 'chart', title: 'Test Pivot', visible: true, order: 0, chartType: 'column',
      categoryFieldId: 'cat', valueFieldId: 'val', aggregation: 'sum', dateGroup: 'month', sort: 'descending', limit: 10, comparisonType: 'category'
    }
  ]
}

describe('Excel Native PivotTable Review', () => {
  it('includes pivot cache and pivot table parts in the zip', async () => {
    const blob = buildDashboardExcelBlob(dashboard, dataset, rows)
    const entries = readStoredZip(new Uint8Array(await blob.arrayBuffer()))
    const paths = entries.map(e => e.path)

    expect(paths).toContain('xl/pivotCache/pivotCacheDefinition1.xml')
    expect(paths).toContain('xl/pivotTables/pivotTable1.xml')
    expect(paths).toContain('xl/worksheets/_rels/sheet2.xml.rels')

    const ct = entries.find(e => e.path === '[Content_Types].xml')?.content as string
    expect(ct).toContain('ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.pivotTable+xml"')
    expect(ct).toContain('ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.pivotCacheDefinition+xml"')

    const wbRels = entries.find(e => e.path === 'xl/_rels/workbook.xml.rels')?.content as string
    expect(wbRels).toContain('Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/pivotCacheDefinition"')

    const wb = entries.find(e => e.path === 'xl/workbook.xml')?.content as string
    expect(wb).toContain('<pivotCaches>')
    expect(wb).toContain('<pivotCache cacheId="1"')
  })

  it('creates non-overlapping PivotTables with valid OOXML references and skips unsupported distinct count', async () => {
    const multiDashboard: Dashboard = {
      ...dashboard,
      widgets: [
        dashboard.widgets[0]!,
        {
          ...dashboard.widgets[0]!,
          id: 'c2',
          title: 'Average Pivot',
          order: 1,
          aggregation: 'average',
        },
        {
          ...dashboard.widgets[0]!,
          id: 'c3',
          title: 'Distinct Customers',
          order: 2,
          aggregation: 'distinctCount',
        },
      ],
    }
    const blob = buildDashboardExcelBlob(multiDashboard, dataset, rows)
    const entries = readStoredZip(new Uint8Array(await blob.arrayBuffer()))
    const parts = entries.filter((entry) => /^xl\/pivotTables\/pivotTable\d+\.xml$/.test(entry.path))
    expect(parts).toHaveLength(2)

    const locations = parts.map((entry) => (entry.content as string).match(/<location ref="([^"]+)"/)?.[1])
    expect(new Set(locations).size).toBe(2)
    expect(locations.every((value) => value && value !== 'A3:B10')).toBe(true)

    const worksheetRels = entries.find((entry) => entry.path === 'xl/worksheets/_rels/sheet2.xml.rels')?.content as string
    const worksheet = entries.find((entry) => entry.path === 'xl/worksheets/sheet2.xml')?.content as string
    expect((worksheetRels.match(/relationships\/pivotTable/g) ?? [])).toHaveLength(2)
    expect(worksheet).toContain('<pivotTableParts count="2">')
    expect(worksheet).toContain('<pivotTablePart r:id="rId1"/>')
    expect(worksheet).toContain('<pivotTablePart r:id="rId2"/>')
    expect(worksheet).not.toContain('<pivotTables')

    for (let index = 1; index <= 2; index += 1) {
      const relationPath = 'xl/pivotTables/_rels/pivotTable' + index + '.xml.rels'
      const relation = entries.find((entry) => entry.path === relationPath)
      expect(relation?.content).toContain('relationships/pivotCacheDefinition')
      expect(relation?.content).toContain('../pivotCache/pivotCacheDefinition1.xml')
    }
    const cache = entries.find((entry) => entry.path === 'xl/pivotCache/pivotCacheDefinition1.xml')?.content as string
    expect(cache).toContain('refreshOnLoad="1"')
    expect(cache).not.toContain('r:id="rId1"')
  })

  it('uses normalized unique Data headers in the PivotCache', async () => {
    const duplicateDataset: Dataset = {
      ...dataset,
      columns: [
        columns[0]!,
        columns[1]!,
        { ...columns[1]!, id: 'val2', originalName: 'Value 2', displayName: 'Value' },
      ],
      rows: rows.map((row) => ({ ...row, val2: 99 })),
      rowCount: 2,
    }
    const blob = buildDashboardExcelBlob(dashboard, duplicateDataset, duplicateDataset.rows)
    const entries = readStoredZip(new Uint8Array(await blob.arrayBuffer()))
    const cache = entries.find((entry) => entry.path === 'xl/pivotCache/pivotCacheDefinition1.xml')?.content as string
    expect(cache).toContain('name="Value (2)"')
  })
  it('correctly maps the data range to the pivot cache', async () => {
    const blob = buildDashboardExcelBlob(dashboard, dataset, rows)
    const entries = readStoredZip(new Uint8Array(await blob.arrayBuffer()))
    const cache = entries.find(e => e.path === 'xl/pivotCache/pivotCacheDefinition1.xml')?.content as string
    
    // Rows: header + 2 data rows = 3. Columns: 2. Range: A1:B3.
    expect(cache).toContain('ref="A1:B3"')
    expect(cache).toContain('name="Category"')
    expect(cache).toContain('name="Value"')
  })
})
