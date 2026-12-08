// Smoke test opsional untuk ekspor Power BI (PBIP). Dilewati kecuali env DASHCRAFT_PBIP_SMOKE_PATH diset.
// Menjalankan (bash):       DASHCRAFT_PBIP_SMOKE_PATH=<path-file.zip> npx vitest run tests/powerbi-pbip-smoke.test.ts
// Menjalankan (PowerShell): $env:DASHCRAFT_PBIP_SMOKE_PATH='<path-file.zip>'; npx vitest run tests/powerbi-pbip-smoke.test.ts
import { writeFileSync } from 'node:fs'
import { it } from 'vitest'
import type { Dashboard } from '@/domain/dashboard.types'
import type { Dataset, DatasetColumn } from '@/domain/dataset.types'
import { buildPowerBiProjectZip } from '@/services/powerbi-export.service'

it.skipIf(!process.env.DASHCRAFT_PBIP_SMOKE_PATH)('creates a temporary PBIP smoke package', async () => {
  const columns: DatasetColumn[] = [
    { id: 'month', originalName: 'Month', displayName: 'Month', type: 'date', nullCount: 0, distinctCount: 2, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
    { id: 'branch', originalName: 'Branch', displayName: 'Branch', type: 'text', nullCount: 0, distinctCount: 2, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
    { id: 'sales', originalName: 'Sales', displayName: 'Sales', type: 'number', nullCount: 0, distinctCount: 2, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
  ]
  const rows = [
    { month: '2026-01-01', branch: 'Jakarta', sales: 120 },
    { month: '2026-02-01', branch: 'Bandung', sales: 180 },
  ]
  const dataset: Dataset = {
    id: 'smoke-dataset', name: 'Smoke data', sourceFileName: 'smoke.csv', sourceFileType: 'csv',
    createdAt: '2026-11-17T00:00:00.000Z', updatedAt: '2026-11-17T00:00:00.000Z',
    rowCount: 2, columns, rows, warnings: [],
  }
  const dashboard: Dashboard = {
    id: 'smoke-dashboard', name: 'PBIP Smoke Test', datasetId: dataset.id,
    createdAt: '2026-11-17T00:00:00.000Z', updatedAt: '2026-11-17T00:00:00.000Z',
    filters: [{ id: 'branch-filter', fieldId: 'branch', kind: 'category', label: 'Branch' }],
    widgets: [
      { id: 'sales-kpi', kind: 'kpi', title: 'Total Sales', visible: true, order: 0, metric: 'sum', fieldId: 'sales', numberFormat: 'default' },
      { id: 'sales-chart', kind: 'chart', title: 'Sales by Month', visible: true, order: 1, chartType: 'line', categoryFieldId: 'month', valueFieldId: 'sales', aggregation: 'sum', dateGroup: 'month', sort: 'ascending', limit: 12 },
    ],
  }
  const destination = process.env.DASHCRAFT_PBIP_SMOKE_PATH
  if (!destination) throw new Error('DASHCRAFT_PBIP_SMOKE_PATH is required')
  const blob = buildPowerBiProjectZip(dashboard, dataset)
  writeFileSync(destination, Buffer.from(await blob.arrayBuffer()))
})
