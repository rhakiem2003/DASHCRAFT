import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/database'
import { saveWorkspace } from '@/db/persistence.service'
import { EMPTY_FILTER_STATE } from '@/domain/filter.types'
import { makeColumn, makeDashboard, makeDataset } from './helpers/storage-fixtures'

beforeEach(async () => {
  vi.restoreAllMocks()
  await db.datasets.clear()
  await db.dashboards.clear()
})

describe('saveWorkspace dan dataset', () => {
  it('tidak menulis ulang dataset yang tidak berubah', async () => {
    const dataset = makeDataset()
    const dashboard = makeDashboard()
    await saveWorkspace({ dataset, dashboard, filterState: EMPTY_FILTER_STATE })

    const putSpy = vi.spyOn(db.datasets, 'put')
    await saveWorkspace({ dataset, dashboard, filterState: EMPTY_FILTER_STATE })

    expect(putSpy).not.toHaveBeenCalled()
    expect(await db.datasets.count()).toBe(1)
  })

  it('menulis ulang dataset setelah updatedAt berubah', async () => {
    const dataset = makeDataset()
    const dashboard = makeDashboard()
    await saveWorkspace({ dataset, dashboard, filterState: EMPTY_FILTER_STATE })

    const edited = {
      ...dataset,
      updatedAt: '2026-12-02T00:00:00.000Z',
      columns: [makeColumn({ displayName: 'Nama baru' })],
    }
    await saveWorkspace({ dataset: edited, dashboard, filterState: EMPTY_FILTER_STATE })

    const stored = await db.datasets.get(dataset.id)
    expect(stored?.columns[0].displayName).toBe('Nama baru')
  })

  it('menyimpan dataset yang belum ada', async () => {
    await saveWorkspace({ dataset: makeDataset(), dashboard: makeDashboard(), filterState: EMPTY_FILTER_STATE })
    expect(await db.datasets.count()).toBe(1)
  })
})
