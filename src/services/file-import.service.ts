import type { WorkBook, WorkSheet } from 'xlsx'
import type { Dataset, SourceFileType } from '@/domain/dataset.types'
import { normalizeSheet } from './data-normalizer.service'
import { profileColumns, refreshLabelWarnings } from './data-profiler.service'
import {
  decryptOfficeFile,
  hasOoxmlEncryption,
  isCfbFile,
  OfficeCryptoError,
} from './office-crypto.service'

export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024
export const MAX_FILE_SIZE_LABEL = '50 MB'
export const ACCEPTED_EXTENSIONS = ['.xlsx', '.xls', '.csv', '.json', '.pdf', '.jpg', '.jpeg', '.png'] as const

/** Batas ukuran satu worksheet agar tab browser tidak kehabisan memori. */
export interface SheetLimits {
  rows: number
  columns: number
  cells: number
}

export const DEFAULT_SHEET_LIMITS: SheetLimits = {
  rows: 500_000,
  columns: 300,
  cells: 5_000_000,
}

type SpreadsheetEngine = typeof import('xlsx')

let enginePromise: Promise<SpreadsheetEngine> | null = null

// SheetJS is ~430 kB and only needed once a file is actually parsed. Keeping it
// out of the static graph leaves the landing page free of spreadsheet code.
function loadEngine(): Promise<SpreadsheetEngine> {
  enginePromise ??= import('xlsx')
  return enginePromise
}

export type ImportErrorCode =
  | 'unsupported-type'
  | 'file-too-large'
  | 'empty-file'
  | 'corrupted-file'
  | 'no-sheets'
  | 'empty-sheet'
  | 'no-rows'
  | 'password-required'
  | 'wrong-password'
  | 'unsupported-encryption'

const PASSWORD_REQUIRED_MESSAGE = 'File ini dilindungi password. Masukkan password untuk membuka datanya.'
const WRONG_PASSWORD_MESSAGE = 'Password salah. Periksa lagi password file ini.'
const UNSUPPORTED_ENCRYPTION_MESSAGE =
  'Metode proteksi file ini tidak didukung di browser. Simpan ulang file sebagai XLSX dengan proteksi password standar Excel, atau hapus proteksinya.'

export class ImportError extends Error {
  readonly code: ImportErrorCode

  constructor(code: ImportErrorCode, message: string) {
    super(message)
    this.name = 'ImportError'
    this.code = code
  }
}

function getFileType(fileName: string): SourceFileType | null {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.xlsx')) return 'xlsx'
  if (lower.endsWith('.xls')) return 'xls'
  if (lower.endsWith('.csv')) return 'csv'
  if (lower.endsWith('.json')) return 'json'
  if (lower.endsWith('.pdf')) return 'pdf'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg') || lower.endsWith('.png')) return 'image'
  return null
}

export function validateFile(file: File): SourceFileType {
  const fileType = getFileType(file.name)
  if (!fileType) {
    throw new ImportError(
      'unsupported-type',
      'Format file tidak didukung. Gunakan XLS, XLSX, CSV, JSON, PDF, JPG, atau PNG.',
    )
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    throw new ImportError(
      'file-too-large',
      `File terlalu besar. Batas ukuran saat ini ${MAX_FILE_SIZE_LABEL}.`,
    )
  }
  if (file.size === 0) {
    throw new ImportError('empty-file', 'File kosong atau tidak dapat dibaca.')
  }
  return fileType
}

function asImportError(error: unknown, hasPassword: boolean): ImportError {
  if (error instanceof ImportError) return error
  if (error instanceof OfficeCryptoError) return new ImportError(error.code, error.message)
  const message = error instanceof Error ? error.message : String(error)
  if (/password is incorrect/i.test(message)) return new ImportError('wrong-password', WRONG_PASSWORD_MESSAGE)
  if (/password.?protected/i.test(message)) {
    return hasPassword
      ? new ImportError('unsupported-encryption', UNSUPPORTED_ENCRYPTION_MESSAGE)
      : new ImportError('password-required', PASSWORD_REQUIRED_MESSAGE)
  }
  if (/encryption scheme unsupported/i.test(message)) {
    return new ImportError('unsupported-encryption', UNSUPPORTED_ENCRYPTION_MESSAGE)
  }
  return new ImportError('corrupted-file', 'File tidak dapat dibaca. Pastikan file tidak rusak dan formatnya benar.')
}

export async function parseWorkbook(file: File, password?: string, limits: SheetLimits = DEFAULT_SHEET_LIMITS): Promise<WorkBook> {
  const buffer = await file.arrayBuffer()
  if (buffer.byteLength === 0) {
    throw new ImportError('empty-file', 'File kosong atau tidak dapat dibaca.')
  }

  const XLSX = await loadEngine()
  const fileType = getFileType(file.name)
  let source: ArrayBuffer | Uint8Array = buffer

  // Modern Excel protection wraps the XLSX zip inside an encrypted CFB container.
  // SheetJS CE cannot decrypt it, so detect and unlock it before parsing.
  if ((fileType === 'xlsx' || fileType === 'xls') && isCfbFile(buffer) && await hasOoxmlEncryption(buffer)) {
    if (!password) throw new ImportError('password-required', PASSWORD_REQUIRED_MESSAGE)
    try {
      source = await decryptOfficeFile(buffer, password)
    } catch (error) {
      throw asImportError(error, true)
    }
  }

  let workbook: WorkBook
  try {
    // SheetJS guesses CSV cell types with US locale and Excel formula rules, which
    // turns "1.234" into 1.234, "03/01/2026" into 1 March, and "=1+1" into a
    // valueless formula. Keep CSV cells as text so the Indonesian-aware profiler
    // decides the type. XLSX/XLS already carry real cell types and ignore this.
    workbook = XLSX.read(source, {
      type: 'array',
      cellDates: true,
      raw: fileType === 'csv',
      sheetRows: limits.rows + 1,
      password,
    })
  } catch (error) {
    throw asImportError(error, Boolean(password))
  }

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new ImportError('no-sheets', 'Workbook tidak memiliki worksheet.')
  }
  return workbook
}

export function listSheets(workbook: WorkBook): string[] {
  return [...workbook.SheetNames]
}

function assertSheetWithinLimits(XLSX: SpreadsheetEngine, sheet: WorkSheet, sheetName: string, limits: SheetLimits) {
  const ref = sheet['!ref']
  if (!ref) return
  const range = XLSX.utils.decode_range(ref)
  const rows = range.e.r - range.s.r + 1
  const columns = range.e.c - range.s.c + 1
  if (rows > limits.rows) {
    throw new ImportError('file-too-large', `Worksheet "${sheetName}" memiliki lebih dari ${limits.rows.toLocaleString('id-ID')} baris. Pecah file menjadi bagian yang lebih kecil.`)
  }
  if (columns > limits.columns) {
    throw new ImportError('file-too-large', `Worksheet "${sheetName}" memiliki ${columns.toLocaleString('id-ID')} kolom; batasnya ${limits.columns.toLocaleString('id-ID')}. Hapus kolom yang tidak diperlukan.`)
  }
  if (rows * columns > limits.cells) {
    throw new ImportError('file-too-large', `Worksheet "${sheetName}" terlalu besar (${(rows * columns).toLocaleString('id-ID')} sel; batas ${limits.cells.toLocaleString('id-ID')}). Kurangi baris atau kolom.`)
  }
}
export async function readSheetRows(workbook: WorkBook, sheetName: string, limits: SheetLimits = DEFAULT_SHEET_LIMITS): Promise<unknown[][]> {
  const sheet = workbook.Sheets[sheetName]
  if (!sheet) {
    throw new ImportError('empty-sheet', `Worksheet "${sheetName}" tidak ditemukan.`)
  }
  const XLSX = await loadEngine()
  assertSheetWithinLimits(XLSX, sheet, sheetName, limits)
  const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: true,
    defval: null,
    // Keep empty separators so the table detector can identify distinct regions.
    blankrows: true,
  })
  return rows as unknown[][]
}

export interface BuildDatasetInput {
  workbook: WorkBook
  fileName: string
  fileType: SourceFileType
  sheetName?: string
  datasetId?: string
  datasetName?: string
}

export interface BuildTableDatasetInput {
  fileName: string
  fileType: SourceFileType
  tableTitle: string
  columns: string[]
  rows: unknown[][]
}

function baseName(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '')
}

export async function buildDataset(input: BuildDatasetInput): Promise<Dataset> {
  const activeSheetName = input.sheetName ?? input.workbook.SheetNames[0]
  if (!activeSheetName) {
    throw new ImportError('no-sheets', 'Workbook tidak memiliki worksheet.')
  }

  const rawRows = await readSheetRows(input.workbook, activeSheetName)
  const normalized = normalizeSheet(rawRows)

  if (normalized.rows.length === 0) {
    throw new ImportError(
      'no-rows',
      `Worksheet "${activeSheetName}" tidak memiliki baris data yang dapat diolah.`,
    )
  }

  const columns = profileColumns(normalized.headers, normalized.rows)
  const now = new Date().toISOString()
  const sheetLabel = input.fileType === 'csv' ? null : activeSheetName
  const datasetName =
    input.datasetName ??
    (sheetLabel ? `${baseName(input.fileName)} — ${sheetLabel}` : baseName(input.fileName))

  return {
    id: input.datasetId ?? crypto.randomUUID(),
    name: datasetName,
    sourceFileName: input.fileName,
    sourceFileType: input.fileType,
    sourceSheetName: sheetLabel ?? undefined,
    createdAt: now,
    updatedAt: now,
    rowCount: normalized.rows.length,
    columns,
    rows: normalized.rows,
    warnings: refreshLabelWarnings(normalized.warnings, columns, normalized.rows),
  }
}

export async function buildTableDataset(input: BuildTableDatasetInput): Promise<Dataset> {
  const normalized = normalizeSheet([input.columns, ...input.rows])
  if (normalized.rows.length === 0) {
    throw new ImportError('no-rows', 'The selected table does not contain any data rows.')
  }
  const columns = profileColumns(normalized.headers, normalized.rows)
  const now = new Date().toISOString()
  const sourceTitle = input.tableTitle.trim()
  const name = `${baseName(input.fileName)}${sourceTitle ? ` — ${sourceTitle}` : ''}`
  return {
    id: crypto.randomUUID(),
    name,
    sourceFileName: input.fileName,
    sourceFileType: input.fileType,
    sourceSheetName: sourceTitle || undefined,
    createdAt: now,
    updatedAt: now,
    rowCount: normalized.rows.length,
    columns,
    rows: normalized.rows,
    warnings: refreshLabelWarnings(normalized.warnings, columns, normalized.rows),
  }
}
