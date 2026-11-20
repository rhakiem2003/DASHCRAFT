import type {
  ColumnType,
  Dataset,
  DatasetColumn,
  DatasetRow,
} from '@/domain/dataset.types'
import { distinctKey, isBlank, matchesType } from '@/lib/value-utils'
import {
  profileColumns,
  refreshLabelWarnings,
  suggestColumnType,
  withColumnType,
} from './data-profiler.service'

export type PrepProblemCode =
  | 'type-mismatch'
  | 'unknown-type'
  | 'label-inconsistency'
  | 'whitespace'
  | 'duplicate-rows'
  | 'nulls'

export interface PrepFix {
  id: string
  label: string
  description: string
  recommended: boolean
  columnType?: ColumnType
  transform?: (rows: DatasetRow[], columnId: string) => DatasetRow[]
}

export interface PrepProblem {
  id: string
  code: PrepProblemCode
  columnId?: string
  title: string
  description: string
  affectedCount: number
  priority: number
  fixes: PrepFix[]
}

export interface PrepApplication {
  problem: PrepProblem
  fix: PrepFix
}

const TYPE_LABEL: Record<ColumnType, string> = {
  text: 'Teks',
  number: 'Angka',
  date: 'Tanggal',
  boolean: 'Boolean',
  unknown: 'Tidak pasti',
}

const PRIORITY: Record<PrepProblemCode, number> = {
  'type-mismatch': 90,
  'unknown-type': 80,
  'label-inconsistency': 70,
  whitespace: 60,
  'duplicate-rows': 50,
  nulls: 30,
}

// Trim and label fixes run before dedupe so their results feed the later step
// (e.g. trimmed rows dedupe correctly).
const APPLY_ORDER: PrepProblemCode[] = [
  'whitespace',
  'label-inconsistency',
  'type-mismatch',
  'unknown-type',
  'duplicate-rows',
  'nulls',
]

const MAX_LABEL_CHECK_DISTINCT = 1000

function labelKey(label: string): string {
  return label.trim().toLowerCase().replace(/\s+/g, ' ')
}

function cleanWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

function columnValues(rows: DatasetRow[], columnId: string): unknown[] {
  return rows.map((row) => row[columnId])
}

function detectTypeMismatch(column: DatasetColumn, rows: DatasetRow[]): PrepProblem | null {
  if (column.typeMismatchCount === 0) return null
  if (column.type === 'text' || column.type === 'unknown') return null

  const values = columnValues(rows, column.id)
  const mismatched = values.filter((value) => !matchesType(value, column.type))
  const suggestion = suggestColumnType(mismatched)
  const alternativeType: ColumnType =
    suggestion && suggestion.type !== column.type ? suggestion.type : 'text'

  return {
    id: `type-mismatch:${column.id}`,
    code: 'type-mismatch',
    columnId: column.id,
    title: `${column.displayName}: tipe tidak cocok`,
    description: `${column.typeMismatchCount} nilai tidak cocok dengan tipe ${TYPE_LABEL[column.type]}.`,
    affectedCount: column.typeMismatchCount,
    priority: PRIORITY['type-mismatch'],
    fixes: [
      {
        id: `retype:${column.id}`,
        label: `Ganti tipe kolom ke ${TYPE_LABEL[alternativeType]}`,
        description: 'Tipe kolom diganti tanpa mengubah nilai; nilai yang tidak cocok tetap ditandai.',
        recommended: true,
        columnType: alternativeType,
      },
      {
        id: `nullify:${column.id}`,
        label: `Kosongkan ${column.typeMismatchCount} nilai tidak cocok`,
        description: 'Nilai yang tidak cocok dijadikan kosong agar perhitungan angka tetap akurat. Baris tidak dihapus.',
        recommended: false,
        transform: (currentRows, columnId) =>
          currentRows.map((row) =>
            matchesType(row[columnId], column.type)
              ? row
              : { ...row, [columnId]: null },
          ),
      },
    ],
  }
}

function detectUnknownType(column: DatasetColumn, rows: DatasetRow[]): PrepProblem | null {
  if (column.type !== 'unknown' || column.distinctCount === 0) return null
  const suggestion = suggestColumnType(columnValues(rows, column.id))
  if (!suggestion) return null

  const fixes: PrepFix[] = [
    {
      id: `set-type:${column.id}`,
      label: `Tetapkan tipe ${TYPE_LABEL[suggestion.type]}`,
      description: `Mayoritas nilai (${Math.round(suggestion.confidence * 100)}%) terbaca sebagai ${TYPE_LABEL[suggestion.type].toLowerCase()}.`,
      recommended: true,
      columnType: suggestion.type,
    },
  ]
  if (suggestion.type !== 'text') {
    fixes.push({
      id: `set-text:${column.id}`,
      label: 'Tetapkan sebagai Teks',
      description: 'Perlakukan kolom ini sebagai teks apa adanya.',
      recommended: false,
      columnType: 'text',
    })
  }

  return {
    id: `unknown-type:${column.id}`,
    code: 'unknown-type',
    columnId: column.id,
    title: `${column.displayName}: tipe belum pasti`,
    description: 'Tipe data tidak dapat dipastikan otomatis, sehingga agregasi belum akurat.',
    affectedCount: column.distinctCount,
    priority: PRIORITY['unknown-type'],
    fixes,
  }
}

function detectWhitespace(column: DatasetColumn, rows: DatasetRow[]): PrepProblem | null {
  let affected = 0
  for (const row of rows) {
    const value = row[column.id]
    if (typeof value === 'string' && cleanWhitespace(value) !== value) affected += 1
  }
  if (affected === 0) return null

  return {
    id: `whitespace:${column.id}`,
    code: 'whitespace',
    columnId: column.id,
    title: `${column.displayName}: spasi berantakan`,
    description: `${affected} sel memiliki spasi di awal/akhir atau spasi ganda.`,
    affectedCount: affected,
    priority: PRIORITY.whitespace,
    fixes: [
      {
        id: `trim:${column.id}`,
        label: `Rapikan spasi (${affected} sel)`,
        description: 'Spasi di awal/akhir dihapus dan spasi ganda dirapikan. Isi teks tidak berubah.',
        recommended: true,
        transform: (currentRows, columnId) =>
          currentRows.map((row) => {
            const value = row[columnId]
            if (typeof value !== 'string') return row
            const cleaned = cleanWhitespace(value)
            return { ...row, [columnId]: cleaned === '' ? null : cleaned }
          }),
      },
    ],
  }
}

function detectLabelInconsistency(
  column: DatasetColumn,
  rows: DatasetRow[],
): PrepProblem | null {
  if (column.type !== 'text' && column.type !== 'boolean') return null
  if (column.distinctCount < 2 || column.distinctCount > MAX_LABEL_CHECK_DISTINCT) return null

  const variants = new Map<string, Map<string, number>>()
  for (const row of rows) {
    const value = row[column.id]
    if (typeof value !== 'string' || isBlank(value)) continue
    const key = labelKey(value)
    const counts = variants.get(key) ?? new Map<string, number>()
    // Count trimmed spellings so the canonical form never re-introduces stray
    // whitespace when this fix runs after the whitespace fix.
    const trimmed = cleanWhitespace(value)
    counts.set(trimmed, (counts.get(trimmed) ?? 0) + 1)
    variants.set(key, counts)
  }

  const canonical = new Map<string, string>()
  let affected = 0
  let groups = 0
  for (const [key, counts] of variants) {
    if (counts.size < 2) continue
    groups += 1
    let bestLabel = ''
    let bestCount = -1
    for (const [label, count] of counts) {
      if (count > bestCount) {
        bestLabel = label
        bestCount = count
      }
    }
    canonical.set(key, bestLabel)
    affected += [...counts.values()].reduce((total, count) => total + count, 0) - bestCount
  }
  if (groups === 0) return null

  return {
    id: `label-inconsistency:${column.id}`,
    code: 'label-inconsistency',
    columnId: column.id,
    title: `${column.displayName}: kategori terpecah`,
    description: `${groups} kategori tertulis berbeda karena huruf besar/kecil atau spasi, sehingga dihitung terpisah di grafik.`,
    affectedCount: affected,
    priority: PRIORITY['label-inconsistency'],
    fixes: [
      {
        id: `canonicalize:${column.id}`,
        label: `Samakan penulisan (${affected} sel)`,
        description: 'Setiap kategori memakai penulisan yang paling sering muncul. Data lain tidak berubah.',
        recommended: true,
        transform: (currentRows, columnId) =>
          currentRows.map((row) => {
            const value = row[columnId]
            if (typeof value !== 'string' || isBlank(value)) return row
            const replacement = canonical.get(labelKey(value))
            return replacement === undefined || replacement === value
              ? row
              : { ...row, [columnId]: replacement }
          }),
      },
    ],
  }
}

function detectNulls(column: DatasetColumn): PrepProblem | null {
  if (column.nullCount === 0) return null
  return {
    id: `nulls:${column.id}`,
    code: 'nulls',
    columnId: column.id,
    title: `${column.displayName}: nilai kosong`,
    description: `${column.nullCount} baris kosong pada kolom ini. Baris tetap dihitung untuk kolom lain.`,
    affectedCount: column.nullCount,
    priority: PRIORITY.nulls,
    fixes: [
      {
        id: `drop-nulls:${column.id}`,
        label: `Hapus ${column.nullCount} baris kosong`,
        description: 'Baris dengan kolom ini kosong dihapus dari dataset. Pilihan manual — tidak ikut pembersihan otomatis.',
        recommended: false,
        transform: (currentRows, columnId) =>
          currentRows.filter((row) => !isBlank(row[columnId])),
      },
    ],
  }
}

function rowKey(row: DatasetRow, columns: DatasetColumn[]): string {
  return columns.map((column) => distinctKey(row[column.id])).join('|')
}

function detectDuplicateRows(dataset: Dataset): PrepProblem | null {
  const seen = new Set<string>()
  let duplicates = 0
  for (const row of dataset.rows) {
    const key = rowKey(row, dataset.columns)
    if (seen.has(key)) duplicates += 1
    else seen.add(key)
  }
  if (duplicates === 0) return null

  return {
    id: 'duplicate-rows:all',
    code: 'duplicate-rows',
    title: 'Baris duplikat',
    description: `${duplicates} baris adalah salinan persis dari baris lain dan dapat menggandakan perhitungan.`,
    affectedCount: duplicates,
    priority: PRIORITY['duplicate-rows'],
    fixes: [
      {
        id: 'dedupe:all',
        label: `Hapus ${duplicates} baris duplikat`,
        description: 'Salinan persis dihapus; kemunculan pertama setiap baris dipertahankan.',
        recommended: true,
        transform: (currentRows) => {
          const kept = new Set<string>()
          return currentRows.filter((row) => {
            const key = rowKey(row, dataset.columns)
            if (kept.has(key)) return false
            kept.add(key)
            return true
          })
        },
      },
    ],
  }
}

export function detectProblems(dataset: Dataset): PrepProblem[] {
  const problems: PrepProblem[] = []
  for (const column of dataset.columns) {
    const detectors = [
      detectTypeMismatch(column, dataset.rows),
      detectUnknownType(column, dataset.rows),
      detectWhitespace(column, dataset.rows),
      detectLabelInconsistency(column, dataset.rows),
      detectNulls(column),
    ]
    for (const problem of detectors) {
      if (problem) problems.push(problem)
    }
  }
  const duplicates = detectDuplicateRows(dataset)
  if (duplicates) problems.push(duplicates)

  return problems.sort(
    (a, b) => b.priority - a.priority || b.affectedCount - a.affectedCount,
  )
}

export function recommendedFix(problem: PrepProblem): PrepFix | undefined {
  return problem.fixes.find((fix) => fix.recommended) ?? problem.fixes[0]
}

function reprofileColumns(
  dataset: Dataset,
  rows: DatasetRow[],
  typeOverrides: Map<string, ColumnType>,
): DatasetColumn[] {
  const headers = dataset.columns.map((column) => ({
    id: column.id,
    originalName: column.originalName,
    displayName: column.displayName,
  }))
  const fresh = profileColumns(headers, rows)
  return fresh.map((column) => {
    const previous = dataset.columns.find((item) => item.id === column.id)
    const override = typeOverrides.get(column.id)
    // Keep the type the user already chose unless a fix explicitly changes it;
    // only undecided ('unknown') columns follow the fresh inference.
    const type =
      override ?? (previous && previous.type !== 'unknown' ? previous.type : column.type)
    return type === column.type ? column : withColumnType(column, rows, type)
  })
}

export function applyPrepFixes(dataset: Dataset, applications: PrepApplication[]): Dataset {
  if (applications.length === 0) return dataset

  const sorted = [...applications].sort(
    (a, b) => APPLY_ORDER.indexOf(a.problem.code) - APPLY_ORDER.indexOf(b.problem.code),
  )

  let rows = dataset.rows
  const typeOverrides = new Map<string, ColumnType>()
  for (const { problem, fix } of sorted) {
    if (fix.transform) rows = fix.transform(rows, problem.columnId ?? '')
    if (fix.columnType && problem.columnId) typeOverrides.set(problem.columnId, fix.columnType)
  }

  const columns = reprofileColumns(dataset, rows, typeOverrides)
  return {
    ...dataset,
    rows,
    columns,
    rowCount: rows.length,
    warnings: refreshLabelWarnings(dataset.warnings, columns, rows),
    updatedAt: new Date().toISOString(),
  }
}

export function autoClean(dataset: Dataset): { dataset: Dataset; appliedCount: number } {
  const applications = detectProblems(dataset)
    .map((problem) => {
      const fix = problem.fixes.find((item) => item.recommended)
      return fix ? { problem, fix } : null
    })
    .filter((application): application is PrepApplication => application !== null)

  if (applications.length === 0) return { dataset, appliedCount: 0 }
  return { dataset: applyPrepFixes(dataset, applications), appliedCount: applications.length }
}