import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, type StoredDashboard } from '@/db/database'
import { saveWorkspace } from '@/db/persistence.service'
import { STORED_DASHBOARD_SCHEMA_VERSION, toDomainDashboard } from '@/db/stored-records'
import { EMPTY_FILTER_STATE } from '@/domain/filter.types'
import { makeDashboard, makeDataset } from './helpers/storage-fixtures'

beforeEach(async () => {
  await db.datasets.clear()
  await db.dashboards.clear()
})

describe('stored dashboard records', () => {
  it('menandai record baru dengan versi skema saat ini', async () => {
    await saveWorkspace({ dataset: makeDataset(), dashboard: makeDashboard(), filterState: EMPTY_FILTER_STATE })
    const stored = await db.dashboards.get('dashboard-1')
    expect(stored?.schemaVersion).toBe(STORED_DASHBOARD_SCHEMA_VERSION)
  })

  it('membuang widget rusak dan mempertahankan yang valid', () => {
    const stored = {
      ...makeDashboard(),
      filterState: EMPTY_FILTER_STATE,
      datasetFileName: 'uji.csv',
      rowCount: 2,
      widgets: [
        { id: 'ok', kind: 'kpi', title: 'KPI', visible: true, order: 0, metric: 'count', numberFormat: 'default' },
        { id: 'jenis-asing', kind: 'hologram', title: 'X', visible: true, order: 1 },
        { kind: 'chart', title: 'Tanpa id', visible: true, order: 2 },
        null,
        'bukan-objek',
      ],
    } as unknown as StoredDashboard

    const domain = toDomainDashboard(stored)
    expect(domain.widgets.map((widget) => widget.id)).toEqual(['ok'])
  })
})
