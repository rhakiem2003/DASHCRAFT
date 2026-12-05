import type { Dashboard } from '@/domain/dashboard.types'
import type { Dataset, DatasetColumn } from '@/domain/dataset.types'

export function makeColumn(overrides: Partial<DatasetColumn> = {}): DatasetColumn {
  return {
    id: 'col_0',
    originalName: 'Cabang',
    displayName: 'Cabang',
    type: 'text',
    nullCount: 0,
    distinctCount: 2,
    sampleValues: ['Bandung'],
    inferenceConfidence: 1,
    typeMismatchCount: 0,
    ...overrides,
  }
}

export function makeDataset(overrides: Partial<Dataset> = {}): Dataset {
  return {
    id: 'dataset-1',
    name: 'Penjualan',
    sourceFileName: 'penjualan.csv',
    sourceFileType: 'csv',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    rowCount: 2,
    columns: [makeColumn()],
    rows: [{ col_0: 'Bandung' }, { col_0: 'Jakarta' }],
    warnings: [],
    ...overrides,
  }
}

export function makeDashboard(overrides: Partial<Dashboard> = {}): Dashboard {
  return {
    id: 'dashboard-1',
    name: 'Dashboard Penjualan',
    datasetId: 'dataset-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    widgets: [],
    filters: [],
    ...overrides,
  }
}
