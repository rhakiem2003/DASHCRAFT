import type {
  Dataset,
  DatasetColumn,
  DatasetRow,
  LinkedFileHandle,
  SourceFileType,
} from '@/domain/dataset.types'
import { normalizeSheet } from './data-normalizer.service'
import { profileColumns, refreshLabelWarnings, withColumnType } from './data-profiler.service'
import { ACCEPTED_EXTENSIONS, ImportError } from './file-import.service'
import type { TableCandidate } from './table-extraction.service'

type FilePickerWindow = Window & {
  showOpenFilePicker?: (options?: {
    multiple?: boolean
    types?: { description?: string; accept: Record<string, string[]> }[]
  }) => Promise<LinkedFileHandle[]>
}

export function isFileLinkSupported(): boolean {
  return typeof window !== 'undefined' && typeof (window as FilePickerWindow).showOpenFilePicker === 'function'
}

/** Opens the native file picker and returns a reusable handle, or null when the user cancels. */
export async function pickLinkedFile(): Promise<LinkedFileHandle | null> {
  const picker = (window as FilePickerWindow).showOpenFilePicker
  if (!picker) return null
  try {
    const handles = await picker({
      multiple: false,
      types: [{ description: 'File data', accept: { 'application/octet-stream': [...ACCEPTED_EXTENSIONS] } }],
    })
    return handles[0] ?? null
  } catch (caught) {
    if (caught instanceof DOMException && caught.name === 'AbortError') return null
    throw caught
  }
}

export class LinkedFileError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'LinkedFileError'
  }
}

/** Reads the linked file, asking for read permission first when the browser requires it. */
export async function readLinkedFile(handle: LinkedFileHandle): Promise<File> {
  const descriptor = { mode: 'read' as const }
  if (handle.queryPermission) {
    let state = await handle.queryPermission(descriptor)
    if (state !== 'granted' && handle.requestPermission) {
      state = await handle.requestPermission(descriptor)
    }
    if (state !== 'granted') {
      throw new LinkedFileError(
        'Akses ke file sumber ditolak. Izinkan akses saat diminta, atau tautkan ulang file lewat tombol "Tautkan file".',
      )
    }
  }
  try {
    return await handle.getFile()
  } catch {
    throw new LinkedFileError(
      'File sumber tidak dapat dibaca — mungkin dipindahkan, diganti nama, atau dihapus. Tautkan ulang file terbaru.',
    )
  }
}

export function selectRefreshCandidate(candidates: TableCandidate[], dataset: Dataset): TableCandidate | null {
  if (candidates.length === 0) return null
  const wanted = dataset.sourceSheetName?.trim().toLowerCase()
  if (wanted) {
    const match = candidates.find((candidate) => candidate.title.trim().toLowerCase() === wanted)
    if (match) return match
  }
  return candidates[0]
}

export interface RefreshMeta {
  fileName?: string
  fileType?: SourceFileType
  sheetName?: string
}

/**
 * Rebuilds a dataset from fresh file content while keeping its identity:
 * columns are matched by original header name so ids, display names, and
 * user-chosen types survive — dashboards referencing those columns keep working.
 */
export function mergeRefreshedDataset(
  current: Dataset,
  headers: string[],
  rows: unknown[][],
  meta?: RefreshMeta,
): Dataset {
  const normalized = normalizeSheet([headers, ...rows])
  if (normalized.rows.length === 0) {
    throw new ImportError('no-rows', 'File terbaru tidak berisi baris data. Data lama tetap dipertahankan.')
  }

  const freshColumns = profileColumns(normalized.headers, normalized.rows)
  const oldByName = new Map<string, DatasetColumn>()
  for (const column of current.columns) {
    const key = column.originalName.trim().toLowerCase()
    if (!oldByName.has(key)) oldByName.set(key, column)
  }

  const idRemap = new Map<string, string>()
  const targetIds = new Set<string>()
  const matchedOldIds = new Set<string>()

  normalized.headers.forEach((header, index) => {
    const old = oldByName.get(header.originalName.trim().toLowerCase())
    if (old && !matchedOldIds.has(old.id)) {
      matchedOldIds.add(old.id)
      idRemap.set(header.id, old.id)
      targetIds.add(old.id)
      return
    }
    let candidateId = freshColumns[index].id
    let suffix = 2
    while (targetIds.has(candidateId)) {
      candidateId = `${freshColumns[index].id}_${suffix}`
      suffix += 1
    }
    idRemap.set(header.id, candidateId)
    targetIds.add(candidateId)
  })

  const remappedRows: DatasetRow[] = normalized.rows.map((row) => {
    const record: DatasetRow = {}
    for (const [freshId, targetId] of idRemap) {
      record[targetId] = row[freshId]
    }
    return record
  })

  const columns: DatasetColumn[] = normalized.headers.map((header, index) => {
    const targetId = idRemap.get(header.id)!
    const fresh = freshColumns[index]
    const old = current.columns.find((column) => column.id === targetId)
    if (!old) return { ...fresh, id: targetId }
    const type = old.type === 'unknown' ? fresh.type : old.type
    return withColumnType(
      { ...old, originalName: header.originalName },
      remappedRows,
      type,
    )
  })

  return {
    ...current,
    sourceFileName: meta?.fileName ?? current.sourceFileName,
    sourceFileType: meta?.fileType ?? current.sourceFileType,
    sourceSheetName: meta?.sheetName ?? current.sourceSheetName,
    updatedAt: new Date().toISOString(),
    rowCount: remappedRows.length,
    columns,
    rows: remappedRows,
    warnings: refreshLabelWarnings(normalized.warnings, columns, remappedRows),
  }
}