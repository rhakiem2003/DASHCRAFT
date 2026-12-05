import 'fake-indexeddb/auto'
import { beforeEach, expect, it } from 'vitest'
import { db } from '@/db/database'
import { clearAllStoredData } from '@/db/persistence.service'
import { makeDataset } from './helpers/storage-fixtures'

beforeEach(async () => {
  await db.datasets.clear()
  await db.dashboards.clear()
  await db.bentoLayouts.clear()
})

it('clearAllStoredData ikut mengosongkan layout Bento', async () => {
  await db.datasets.put(makeDataset())
  await db.bentoLayouts.put({
    id: 'layout-1',
    name: 'Layout uji',
    tiles: [],
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  })
  await clearAllStoredData()
  expect(await db.datasets.count()).toBe(0)
  expect(await db.bentoLayouts.count()).toBe(0)
})
