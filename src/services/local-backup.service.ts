import type { BentoLayoutDoc, BuilderTileKind } from '@/domain/bento-builder.types'
import type { FreeformPos } from '@/domain/dashboard.types'
import type { Dataset, DatasetColumn } from '@/domain/dataset.types'
import { db, type StoredDashboard } from '@/db/database'
import { toStorageError } from '@/db/storage-errors'
import { dropMalformedWidgets, isStoredDashboardShape, STORED_DASHBOARD_SCHEMA_VERSION } from '@/db/stored-records'
import type { SavedCustomLayout } from './saved-layouts.service'

export const BACKUP_VERSION = 1
const BACKUP_SCHEMA_VERSION = 1
const MAX_BACKUP_JSON_BYTES = 512 * 1024 * 1024
const SAVED_LAYOUTS_KEY = 'dashcraft_saved_custom_layouts'
const THEME_KEY_PREFIXES = ['dashcraft:theme:', 'dashcraft:theme-colors:'] as const
const TILE_KINDS: BuilderTileKind[] = ['saldo', 'masuk', 'keluar', 'grafik', 'transaksi']
const SOURCE_FILE_TYPES = ['xlsx', 'xls', 'csv', 'json', 'pdf', 'image']

export interface DashcraftBackup {
  app: 'dashcraft'
  backupVersion: number
  schemaVersion: number
  exportedAt: string
  datasets: Dataset[]
  dashboards: StoredDashboard[]
  bentoLayouts: BentoLayoutDoc[]
  themePreferences: Record<string, string>
  savedCustomLayouts: SavedCustomLayout[]
}

export interface BackupCounts {
  datasets: number
  dashboards: number
  bentoLayouts: number
  savedCustomLayouts: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isDatasetColumn(value: unknown): value is DatasetColumn {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && typeof value.originalName === 'string'
    && typeof value.displayName === 'string'
    && ['text', 'number', 'date', 'boolean', 'unknown'].includes(String(value.type))
    && isFiniteNumber(value.nullCount)
    && isFiniteNumber(value.distinctCount)
    && Array.isArray(value.sampleValues)
    && isFiniteNumber(value.inferenceConfidence)
    && isFiniteNumber(value.typeMismatchCount)
}

function isDataset(value: unknown): value is Dataset {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.sourceFileName === 'string'
    && SOURCE_FILE_TYPES.includes(String(value.sourceFileType))
    && typeof value.createdAt === 'string'
    && typeof value.updatedAt === 'string'
    && isFiniteNumber(value.rowCount)
    && value.rowCount >= 0
    && Array.isArray(value.columns)
    && value.columns.every(isDatasetColumn)
    && Array.isArray(value.rows)
    && value.rows.length === value.rowCount
    && value.rows.every(isRecord)
    && Array.isArray(value.warnings)
    && (value.prepAudit === undefined || Array.isArray(value.prepAudit))
}

function isBentoLayout(value: unknown): value is BentoLayoutDoc {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.createdAt === 'string'
    && typeof value.updatedAt === 'string'
    && Array.isArray(value.tiles)
    && value.tiles.every((tile) =>
      isRecord(tile)
      && typeof tile.id === 'string'
      && TILE_KINDS.includes(tile.kind as BuilderTileKind)
      && typeof tile.title === 'string'
      && isFiniteNumber(tile.w)
      && isFiniteNumber(tile.h)
      && isFiniteNumber(tile.col)
      && isFiniteNumber(tile.row),
    )
}

function isSpan(value: unknown): boolean {
  return isRecord(value)
    && isFiniteNumber(value.w)
    && isFiniteNumber(value.h)
    && (value.colStart === undefined || isFiniteNumber(value.colStart))
    && (value.rowStart === undefined || isFiniteNumber(value.rowStart))
}

function isFreeformPos(value: unknown): value is FreeformPos {
  return isRecord(value)
    && isFiniteNumber(value.x)
    && isFiniteNumber(value.y)
    && isFiniteNumber(value.w)
    && isFiniteNumber(value.h)
}

function isSavedCustomLayout(value: unknown): value is SavedCustomLayout {
  if (!isRecord(value)) return false
  return typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.createdAt === 'string'
    && Array.isArray(value.widgetPlacements)
    && value.widgetPlacements.every((placement) =>
      isRecord(placement)
      && typeof placement.widgetId === 'string'
      && (placement.span === undefined || isSpan(placement.span))
      && (placement.freeformPos === undefined || isFreeformPos(placement.freeformPos)),
    )
}

function assertUniqueIds(records: Array<{ id: string }>, label: string): void {
  if (new Set(records.map((record) => record.id)).size !== records.length) {
    throw new Error(`Cadangan berisi ID ${label} yang duplikat.`)
  }
}

/** Validasi struktur dan rapikan widget rusak sebelum data boleh masuk ke IndexedDB. */
export function validateDashcraftBackup(value: unknown): DashcraftBackup {
  if (!isRecord(value) || value.app !== 'dashcraft') {
    throw new Error('File ini bukan cadangan Dashcraft.')
  }
  if (typeof value.backupVersion !== 'number' || value.backupVersion > BACKUP_VERSION) {
    throw new Error('Versi cadangan lebih baru daripada aplikasi ini. Perbarui Dashcraft sebelum memulihkan.')
  }
  if (value.backupVersion !== BACKUP_VERSION) {
    throw new Error('Versi cadangan tidak didukung oleh aplikasi ini.')
  }
  if (typeof value.schemaVersion !== 'number' || value.schemaVersion > STORED_DASHBOARD_SCHEMA_VERSION) {
    throw new Error('Skema data cadangan lebih baru daripada aplikasi ini. Perbarui Dashcraft sebelum memulihkan.')
  }
  if (value.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    throw new Error('Skema data cadangan tidak didukung oleh aplikasi ini.')
  }
  if (typeof value.exportedAt !== 'string'
    || !Array.isArray(value.datasets)
    || !Array.isArray(value.dashboards)
    || !Array.isArray(value.bentoLayouts)
    || !isRecord(value.themePreferences)
    || !Array.isArray(value.savedCustomLayouts)) {
    throw new Error('Struktur file cadangan tidak lengkap atau rusak.')
  }

  if (!value.datasets.every(isDataset)) throw new Error('Cadangan berisi record dataset yang tidak valid.')
  if (!value.dashboards.every(isStoredDashboardShape)) throw new Error('Cadangan berisi record dashboard yang tidak valid.')
  if (!value.bentoLayouts.every(isBentoLayout)) throw new Error('Cadangan berisi layout Bento yang tidak valid.')
  if (!value.savedCustomLayouts.every(isSavedCustomLayout)) throw new Error('Cadangan berisi preset layout yang tidak valid.')

  const datasets = value.datasets.map((dataset) => {
    const { sourceHandle: _sourceHandle, ...jsonSafeDataset } = dataset
    return jsonSafeDataset
  })
  const datasetIds = new Set(datasets.map((dataset) => dataset.id))
  const dashboards = value.dashboards.map((dashboard) => ({
    ...dashboard,
    widgets: dropMalformedWidgets(dashboard.widgets),
  }))
  if (dashboards.some((dashboard) => !datasetIds.has(dashboard.datasetId))) {
    throw new Error('Cadangan berisi dashboard yang tidak memiliki dataset sumber.')
  }

  assertUniqueIds(datasets, 'dataset')
  assertUniqueIds(dashboards, 'dashboard')
  assertUniqueIds(value.bentoLayouts, 'layout Bento')
  assertUniqueIds(value.savedCustomLayouts, 'preset layout')

  const themePreferences: Record<string, string> = {}
  for (const [key, preference] of Object.entries(value.themePreferences)) {
    const prefix = THEME_KEY_PREFIXES.find((candidate) => key.startsWith(candidate))
    if (!prefix || key.length <= prefix.length || typeof preference !== 'string') {
      throw new Error('Cadangan berisi preferensi tema yang tidak valid.')
    }
    themePreferences[key] = preference
  }

  return {
    app: 'dashcraft',
    backupVersion: BACKUP_VERSION,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: value.exportedAt,
    datasets,
    dashboards,
    bentoLayouts: value.bentoLayouts,
    themePreferences,
    savedCustomLayouts: value.savedCustomLayouts,
  }
}

function* jsonTokens(value: unknown): Generator<string> {
  if (value instanceof Date) {
    yield JSON.stringify(value.toISOString())
    return
  }
  if (value === null || typeof value !== 'object') {
    yield JSON.stringify(value) ?? 'null'
    return
  }
  if (Array.isArray(value)) {
    yield '['
    for (let index = 0; index < value.length; index += 1) {
      if (index > 0) yield ','
      yield* jsonTokens(value[index])
    }
    yield ']'
    return
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
  yield '{'
  for (let index = 0; index < entries.length; index += 1) {
    const [key, item] = entries[index]!
    if (index > 0) yield ','
    yield JSON.stringify(key)
    yield ':'
    yield* jsonTokens(item)
  }
  yield '}'
}

function jsonByteStream(value: unknown): ReadableStream<Uint8Array> {
  const tokens = jsonTokens(value)
  const encoder = new TextEncoder()
  let pending = ''
  let totalBytes = 0
  return new ReadableStream({
    pull(controller) {
      try {
        while (pending.length < 64 * 1024) {
          const next = tokens.next()
          if (next.done) {
            if (pending) {
              const bytes = encoder.encode(pending)
              totalBytes += bytes.byteLength
              if (totalBytes > MAX_BACKUP_JSON_BYTES) throw new Error('Cadangan melebihi batas ekspor 512 MB data sebelum kompresi.')
              controller.enqueue(bytes)
              pending = ''
              return
            }
            controller.close()
            return
          }
          pending += next.value
        }
        const bytes = encoder.encode(pending)
        totalBytes += bytes.byteLength
        if (totalBytes > MAX_BACKUP_JSON_BYTES) throw new Error('Cadangan melebihi batas ekspor 512 MB data sebelum kompresi.')
        pending = ''
        controller.enqueue(bytes)
      } catch (cause) {
        controller.error(cause)
      }
    },
    cancel() {
      tokens.return(undefined)
    },
  })
}

function readStoredCustomLayouts(storage: Storage): SavedCustomLayout[] {
  const raw = storage.getItem(SAVED_LAYOUTS_KEY)
  if (!raw) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new Error('Preset layout lokal rusak. Perbaiki atau ekspor datanya sebelum membuat cadangan.')
  }
  if (!Array.isArray(parsed) || !parsed.every(isSavedCustomLayout)) {
    throw new Error('Preset layout lokal tidak valid. Tidak ada data yang ditimpa.')
  }
  return parsed
}

function getThemePreferences(storage: Storage): Record<string, string> {
  const preferences: Record<string, string> = {}
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index)
    if (!key || !THEME_KEY_PREFIXES.some((prefix) => key.startsWith(prefix))) continue
    const value = storage.getItem(key)
    if (value !== null) preferences[key] = value
  }
  return preferences
}

export async function createLocalBackupBlob(): Promise<Blob> {
  if (typeof CompressionStream === 'undefined') {
    throw new Error('Browser ini belum mendukung kompresi cadangan gzip.')
  }
  const storage = window.localStorage
  const [datasets, dashboards, bentoLayouts] = await db.transaction(
    'r',
    db.datasets,
    db.dashboards,
    db.bentoLayouts,
    () => Promise.all([
      db.datasets.toArray(),
      db.dashboards.toArray(),
      db.bentoLayouts.toArray(),
    ]),
  )
  const backup = validateDashcraftBackup({
    app: 'dashcraft',
    backupVersion: BACKUP_VERSION,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    datasets,
    dashboards,
    bentoLayouts,
    themePreferences: getThemePreferences(storage),
    savedCustomLayouts: readStoredCustomLayouts(storage),
  })
  const compressed = jsonByteStream(backup).pipeThrough(
    new CompressionStream('gzip') as unknown as TransformStream<Uint8Array, Uint8Array>,
  )
  return new Response(compressed).blob()
}

export async function readLocalBackup(blob: Blob): Promise<DashcraftBackup> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser ini belum mendukung pemulihan cadangan gzip.')
  }
  const reader = blob.stream().pipeThrough(
    new DecompressionStream('gzip') as unknown as TransformStream<Uint8Array, Uint8Array>,
  ).getReader()
  const decoder = new TextDecoder()
  const chunks: string[] = []
  let totalBytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      totalBytes += value.byteLength
      if (totalBytes > MAX_BACKUP_JSON_BYTES) {
        throw new Error('Cadangan melebihi batas pemulihan 512 MB data sebelum kompresi.')
      }
      chunks.push(decoder.decode(value, { stream: true }))
    }
    chunks.push(decoder.decode())
  } catch (cause) {
    await reader.cancel().catch(() => undefined)
    if (cause instanceof Error && cause.message.includes('batas pemulihan')) throw cause
    throw new Error('File gzip cadangan rusak atau tidak dapat dibuka.')
  } finally {
    reader.releaseLock()
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(chunks.join(''))
  } catch {
    throw new Error('File gzip tidak berisi JSON cadangan yang valid.')
  }
  return validateDashcraftBackup(parsed)
}

function remapDashboard(
  dashboard: StoredDashboard,
  dashboardId: string,
  datasetId: string,
  layoutIdMap: Map<string, string>,
): StoredDashboard {
  const savedLayoutId = dashboard.layout?.savedLayoutId
  return {
    ...dashboard,
    id: dashboardId,
    datasetId,
    schemaVersion: STORED_DASHBOARD_SCHEMA_VERSION,
    widgets: dropMalformedWidgets(dashboard.widgets),
    layout: dashboard.layout
      ? { ...dashboard.layout, savedLayoutId: savedLayoutId ? layoutIdMap.get(savedLayoutId) : undefined }
      : undefined,
  }
}

function prepareRestorePreferences(
  backup: DashcraftBackup,
  dashboardIdMap: Map<string, string>,
): Array<[string, string]> {
  const updates: Array<[string, string]> = []
  for (const [key, value] of Object.entries(backup.themePreferences)) {
    const prefix = THEME_KEY_PREFIXES.find((candidate) => key.startsWith(candidate))
    if (!prefix) continue
    const newDashboardId = dashboardIdMap.get(key.slice(prefix.length))
    if (newDashboardId) updates.push([`${prefix}${newDashboardId}`, value])
  }
  return updates
}

export async function restoreBackupAsCopies(backupInput: unknown): Promise<BackupCounts> {
  const backup = validateDashcraftBackup(backupInput)
  const datasetIdMap = new Map(backup.datasets.map((dataset) => [dataset.id, crypto.randomUUID()]))
  const dashboardIdMap = new Map(backup.dashboards.map((dashboard) => [dashboard.id, crypto.randomUUID()]))
  const layoutIdMap = new Map(backup.bentoLayouts.map((layout) => [layout.id, crypto.randomUUID()]))

  const datasets = backup.datasets.map((dataset) => {
    const { sourceHandle: _sourceHandle, ...jsonSafeDataset } = dataset
    return { ...jsonSafeDataset, id: datasetIdMap.get(dataset.id)! }
  })
  const dashboards = backup.dashboards.map((dashboard) => remapDashboard(
    dashboard,
    dashboardIdMap.get(dashboard.id)!,
    datasetIdMap.get(dashboard.datasetId)!,
    layoutIdMap,
  ))
  const bentoLayouts = backup.bentoLayouts.map((layout) => ({
    ...layout,
    id: layoutIdMap.get(layout.id)!,
  }))

  const storage = window.localStorage
  const preferenceUpdates = prepareRestorePreferences(backup, dashboardIdMap)
  if (backup.savedCustomLayouts.length > 0) {
    const existing = readStoredCustomLayouts(storage)
    const imported = backup.savedCustomLayouts.map((layout) => ({
      ...layout,
      id: `custom-${crypto.randomUUID()}`,
    }))
    preferenceUpdates.push([SAVED_LAYOUTS_KEY, JSON.stringify([...existing, ...imported])])
  }

  const previousPreferences = preferenceUpdates.map(([key]) => [key, storage.getItem(key)] as const)
  let databaseCommitted = false
  try {
    await db.transaction('rw', db.datasets, db.dashboards, db.bentoLayouts, async () => {
      if (datasets.length) await db.datasets.bulkAdd(datasets)
      if (dashboards.length) await db.dashboards.bulkAdd(dashboards)
      if (bentoLayouts.length) await db.bentoLayouts.bulkAdd(bentoLayouts)
    })
    databaseCommitted = true
    for (const [key, value] of preferenceUpdates) storage.setItem(key, value)
  } catch (cause) {
    for (const [key, previous] of previousPreferences) {
      try {
        if (previous === null) storage.removeItem(key)
        else storage.setItem(key, previous)
      } catch {
        // Try the database rollback even if browser preferences cannot be restored.
      }
    }
    if (databaseCommitted) {
      try {
        await db.transaction('rw', db.datasets, db.dashboards, db.bentoLayouts, async () => {
          await db.datasets.bulkDelete(datasets.map((dataset) => dataset.id))
          await db.dashboards.bulkDelete(dashboards.map((dashboard) => dashboard.id))
          await db.bentoLayouts.bulkDelete(bentoLayouts.map((layout) => layout.id))
        })
      } catch {
        throw new Error('Pemulihan preferensi gagal dan record salinan tidak dapat dibatalkan. Periksa kembali data tersimpan.')
      }
    }
    throw toStorageError(cause)
  }

  return {
    datasets: datasets.length,
    dashboards: dashboards.length,
    bentoLayouts: bentoLayouts.length,
    savedCustomLayouts: backup.savedCustomLayouts.length,
  }
}
