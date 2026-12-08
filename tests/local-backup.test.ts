import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db/database'
import { EMPTY_FILTER_STATE } from '@/domain/filter.types'
import {
  createLocalBackupBlob,
  readLocalBackup,
  restoreBackupAsCopies,
  validateDashcraftBackup,
} from '@/services/local-backup.service'
import { saveWorkspace } from '@/db/persistence.service'
import { makeDashboard, makeDataset } from './helpers/storage-fixtures'

function createStorage(): Storage {
  const entries = new Map<string, string>()
  return {
    get length() {
      return entries.size
    },
    clear: () => entries.clear(),
    getItem: (key) => entries.get(key) ?? null,
    key: (index) => [...entries.keys()][index] ?? null,
    removeItem: (key) => { entries.delete(key) },
    setItem: (key, value) => { entries.set(String(key), String(value)) },
  } as Storage
}

const localStorageMock = createStorage()
const sessionStorageMock = createStorage()

async function seedLocalData() {
  const dataset = makeDataset()
  const dashboard = makeDashboard({
    layout: { mode: 'bento', pinned: true, savedLayoutId: 'bento-1' },
  })
  await db.bentoLayouts.put({
    id: 'bento-1',
    name: 'Layout utama',
    tiles: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  })
  await saveWorkspace({ dataset, dashboard, filterState: EMPTY_FILTER_STATE })
  localStorageMock.setItem('dashcraft:theme:dashboard-1', 'custom')
  localStorageMock.setItem('dashcraft:theme-colors:dashboard-1', JSON.stringify({
    accent: '#1d4ed8',
    background: '#f1f5ff',
    card: '#ffffff',
    text: '#0f172a',
    charts: ['#1d4ed8'],
  }))
  localStorageMock.setItem('dashcraft_saved_custom_layouts', JSON.stringify([{
    id: 'custom-original',
    name: 'Preset utama',
    createdAt: '2026-01-01T00:00:00.000Z',
    widgetPlacements: [{ widgetId: 'chart-1', span: { w: 6, h: 3 } }],
  }]))
  sessionStorageMock.setItem('dashcraft:gemini-api-key', 'secret-test-key')
}

beforeEach(async () => {
  localStorageMock.clear()
  sessionStorageMock.clear()
  vi.stubGlobal('window', {
    localStorage: localStorageMock,
    sessionStorage: sessionStorageMock,
  })
  vi.restoreAllMocks()
  await db.datasets.clear()
  await db.dashboards.clear()
  await db.bentoLayouts.clear()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('cadangan lokal Dashcraft', () => {
  it('round-trip gzip menyertakan data dan preferensi, tetapi tidak menyertakan API key', async () => {
    await seedLocalData()

    const blob = await createLocalBackupBlob()
    const backup = await readLocalBackup(blob)

    expect(blob.size).toBeGreaterThan(0)
    expect(backup.datasets).toHaveLength(1)
    expect(backup.datasets[0]?.rows).toHaveLength(2)
    expect(backup.dashboards).toHaveLength(1)
    expect(backup.bentoLayouts).toHaveLength(1)
    expect(backup.themePreferences['dashcraft:theme:dashboard-1']).toBe('custom')
    expect(backup.savedCustomLayouts).toHaveLength(1)
    expect(JSON.stringify(backup)).not.toContain('secret-test-key')
  })

  it('memulihkan sebagai salinan dengan ID baru dan referensi tetap terhubung', async () => {
    await seedLocalData()
    const backup = await readLocalBackup(await createLocalBackupBlob())

    const counts = await restoreBackupAsCopies(backup)
    const dashboards = await db.dashboards.toArray()
    const copy = dashboards.find((dashboard) => dashboard.id !== 'dashboard-1')

    expect(counts).toEqual({ datasets: 1, dashboards: 1, bentoLayouts: 1, savedCustomLayouts: 1 })
    expect(await db.datasets.count()).toBe(2)
    expect(await db.dashboards.count()).toBe(2)
    expect(await db.bentoLayouts.count()).toBe(2)
    expect(copy).toBeTruthy()
    expect(copy?.datasetId).not.toBe('dataset-1')
    expect(await db.datasets.get(copy!.datasetId)).toBeTruthy()
    expect(copy?.layout?.savedLayoutId).not.toBe('bento-1')
    expect(await db.bentoLayouts.get(copy?.layout?.savedLayoutId ?? '')).toBeTruthy()
    expect(localStorageMock.getItem(`dashcraft:theme:${copy?.id}`)).toBe('custom')
    expect(JSON.parse(localStorageMock.getItem('dashcraft_saved_custom_layouts') ?? '[]')).toHaveLength(2)
    expect(sessionStorageMock.getItem('dashcraft:gemini-api-key')).toBe('secret-test-key')
  })

  it('menolak file rusak dan versi cadangan yang lebih baru', async () => {
    await expect(readLocalBackup(new Blob(['bukan gzip']))).rejects.toThrow()
    const backup = await readLocalBackup(await createLocalBackupBlob())
    expect(() => validateDashcraftBackup({ ...backup, backupVersion: 2 }))
      .toThrow('Versi cadangan lebih baru daripada aplikasi ini. Perbarui Dashcraft sebelum memulihkan.')
  })

  it('membuang widget rusak saat validasi, tetapi mempertahankan widget yang bentuknya dikenal', async () => {
    await seedLocalData()
    const backup = await readLocalBackup(await createLocalBackupBlob())
    const dashboard = backup.dashboards[0]!
    const cleaned = validateDashcraftBackup({
      ...backup,
      dashboards: [{
        ...dashboard,
        widgets: [{ id: 'widget-ok', kind: 'textbox' }, { kind: 'unknown' }],
      }],
    })

    expect(cleaned.dashboards[0]?.widgets).toEqual([{ id: 'widget-ok', kind: 'textbox' }])
  })

  it('membatalkan seluruh record IndexedDB bila transaksi gagal karena kuota', async () => {
    await seedLocalData()
    const backup = await readLocalBackup(await createLocalBackupBlob())
    vi.spyOn(db.dashboards, 'bulkAdd')
      .mockRejectedValue(new DOMException('Storage quota exceeded', 'QuotaExceededError'))

    await expect(restoreBackupAsCopies(backup)).rejects.toMatchObject({ code: 'quota' })
    expect(await db.datasets.count()).toBe(1)
    expect(await db.dashboards.count()).toBe(1)
    expect(await db.bentoLayouts.count()).toBe(1)
  })
})
