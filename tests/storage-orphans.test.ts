import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db/database'
import { getOrphanDatasetCount, pruneOrphanDatasets, saveWorkspace } from '@/db/persistence.service'
import { EMPTY_FILTER_STATE } from '@/domain/filter.types'
import { makeDashboard, makeDataset } from './helpers/storage-fixtures'

beforeEach(async () => {
  await db.datasets.clear()
  await db.dashboards.clear()
})

describe('dataset yatim', () => {
  it('menghitung dan menghapus hanya dataset tanpa dashboard', async () => {
    await saveWorkspace({
      dataset: makeDataset({ id: 'dataset-dipakai' }),
      dashboard: makeDashboard({ datasetId: 'dataset-dipakai' }),
      filterState: EMPTY_FILTER_STATE,
    })
    await db.datasets.put(makeDataset({ id: 'dataset-yatim' }))

    expect(await getOrphanDatasetCount()).toBe(1)
    expect(await pruneOrphanDatasets()).toBe(1)
    expect(await db.datasets.get('dataset-yatim')).toBeUndefined()
    expect(await db.datasets.get('dataset-dipakai')).toBeDefined()
    expect(await getOrphanDatasetCount()).toBe(0)
  })

  it('mengembalikan 0 bila tidak ada dataset yatim', async () => {
    expect(await pruneOrphanDatasets()).toBe(0)
  })
})
