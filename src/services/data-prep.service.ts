import type {
  ColumnType,
  Dataset,
  DatasetColumn,
  DatasetRow,
} from '@/domain/dataset.types'
import { distinctKey, isBlank, matchesType, toBoolean, toDate, toNumber } from '@/lib/value-utils'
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
  | 'duplicate-identifiers'
  | 'nulls'

export interface PrepFixPreview {
  before: string
  after: string
  context?: string
}

export interface PrepFix {
  id: string
  label: string
  description: string
  recommended: boolean
  columnType?: ColumnType
  /** Destructive or value-changing actions must be reviewed before application. */
  confirmation?: {
    title: string
    message: string
    confirmLabel: string
    variant?: 'default' | 'destructive'
  }
  preview?: PrepFixPreview[]
  /** Optional extra field created by a transformation, e.g. a missing-value flag. */
  newColumn?: DatasetColumn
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
  'duplicate-rows': 55,
  'duplicate-identifiers': 48,
  nulls: 35,
}

// Trim and label fixes run before dedupe so their results feed the later step
// (e.g. trimmed rows dedupe correctly).
const APPLY_ORDER: PrepProblemCode[] = [
  'whitespace',
  'label-inconsistency',
  'type-mismatch',
  'unknown-type',
  'nulls',
  'duplicate-rows',
  'duplicate-identifiers',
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
        confirmation: {
          title: 'Kosongkan nilai yang tidak cocok pada ' + column.displayName + '?',
          message: column.typeMismatchCount + ' nilai akan diubah menjadi kosong (null). Nilai aslinya tidak dapat dipulihkan melalui Undo Data Prep setelah perubahan tersimpan. Periksa data sumber sebelum melanjutkan.',
          confirmLabel: 'Kosongkan nilai',
          variant: 'destructive',
        },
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

function median(values: number[]): number | null {
  if (values.length === 0 || values.some((value) => !Number.isFinite(value))) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  const value = sorted.length % 2 === 0
    ? sorted[middle - 1] / 2 + sorted[middle] / 2
    : sorted[middle]
  return Number.isFinite(value) ? value : null
}

function safeMean(values: number[]): number | null {
  if (values.length === 0 || values.some((value) => !Number.isFinite(value))) return null
  const scale = values.reduce((maximum, value) => Math.max(maximum, Math.abs(value)), 0)
  if (scale === 0) return 0
  const normalizedMean = values.reduce((total, value) => total + value / scale, 0) / values.length
  const value = normalizedMean * scale
  return Number.isFinite(value) ? value : null
}

function makeMissingIndicatorId(column: DatasetColumn, columns: DatasetColumn[]): string {
  const existing = new Set(columns.map((item) => item.id))
  const base = `missing_${column.id}`
  let id = base
  let suffix = 2
  while (existing.has(id)) {
    id = `${base}_${suffix}`
    suffix += 1
  }
  return id
}

function detectNulls(
  column: DatasetColumn,
  rows: DatasetRow[],
  columns: DatasetColumn[],
): PrepProblem | null {
  const missingRows = rows.filter((row) => isBlank(row[column.id]))
  const missingCount = missingRows.length
  if (missingCount === 0) return null

  const missingRatio = missingCount / Math.max(1, rows.length)
  const missingPercent = Math.round(missingRatio * 100)
  const observedCount = rows.length - missingCount
  const fixes: PrepFix[] = []
  const samples = missingRows.slice(0, 3)
  const flagId = makeMissingIndicatorId(column, columns)
  const flagColumn: DatasetColumn = {
    id: flagId,
    originalName: `${column.originalName}_missing`,
    displayName: `${column.displayName} · Kosong?`,
    type: 'boolean',
    nullCount: 0,
    distinctCount: 2,
    sampleValues: [false, true],
    inferenceConfidence: 1,
    typeMismatchCount: 0,
  }

  fixes.push({
    id: `flag-missing:${column.id}`,
    label: 'Tambahkan penanda nilai kosong',
    description: 'Buat kolom boolean baru (true = nilai asli kosong, false = terisi). Nilai asli tidak diubah.',
    recommended: false,
    confirmation: {
      title: 'Tambahkan penanda missing value?',
      message: `DASHCRAFT akan menambah kolom “${flagColumn.displayName}” untuk menandai ${missingCount} baris yang kosong. Kolom asli tetap tidak berubah.`,
      confirmLabel: 'Tambahkan penanda',
    },
    preview: [
      ...samples.map(() => ({ before: 'Kosong', after: 'true', context: column.displayName })),
      ...(rows.find((row) => !isBlank(row[column.id]))
        ? [{ before: 'Terisi', after: 'false', context: column.displayName }]
        : []),
    ].slice(0, 4),
    newColumn: flagColumn,
    transform: (currentRows, columnId) =>
      currentRows.map((row) => ({ ...row, [flagId]: isBlank(row[columnId]) })),
  })

  if (column.type === 'number' && observedCount > 0) {
    const values = rows
      .filter((row) => !isBlank(row[column.id]))
      .map((row) => toNumber(row[column.id]))
      .filter((value): value is number => value !== null)
    const medianValue = median(values)
    if (medianValue !== null && values.length >= 3) {
      fixes.push({
        id: `impute-median:${column.id}`,
        label: `Isi dengan median (${medianValue.toLocaleString('id-ID')})`,
        description: 'Mengisi sel kosong dengan nilai tengah dari data teramati. Median lebih tahan terhadap pencilan daripada rata-rata, tetapi tetap mengubah distribusi; gunakan hanya bila masuk akal secara konteks.',
        recommended: false,
        confirmation: {
          title: 'Isi nilai kosong dengan median?',
          message: `${missingCount} nilai kosong pada “${column.displayName}” akan diisi dengan median ${medianValue.toLocaleString('id-ID')}. Data asli yang kosong tidak lagi kosong pada kolom ini. Tinjau apakah metode ini sesuai dengan konteks bisnis sebelum menerapkan.`,
          confirmLabel: 'Terapkan median',
        },
        preview: samples.map(() => ({
          before: 'Kosong',
          after: medianValue.toLocaleString('id-ID'),
          context: column.displayName,
        })),
        transform: (currentRows, columnId) =>
          currentRows.map((row) => isBlank(row[columnId])
            ? { ...row, [columnId]: medianValue }
            : row),
      })
    }
  } else if (
    column.type === 'text' &&
    column.distinctCount > 0 &&
    column.distinctCount <= 50
  ) {
    const existingLabels = new Set(
      rows
        .map((row) => row[column.id])
        .filter((value): value is string => typeof value === 'string' && !isBlank(value)),
    )
    let unknownLabel = 'Tidak diketahui'
    if (existingLabels.has(unknownLabel)) unknownLabel = 'Tidak diketahui (kosong)'
    while (existingLabels.has(unknownLabel)) unknownLabel += ' (data kosong)'
    fixes.push({
      id: `impute-unknown:${column.id}`,
      label: `Tandai sebagai “${unknownLabel}”`,
      description: 'Mengubah sel kosong menjadi kategori eksplisit agar tidak tercampur dengan nilai nol atau kategori lain. Pilihan ini mempertahankan ketidakpastian, bukan menebak kategori sebenarnya.',
      recommended: false,
      confirmation: {
        title: 'Tandai nilai kosong sebagai tidak diketahui?',
        message: `${missingCount} sel pada “${column.displayName}” akan diisi label “${unknownLabel}”. Pilihan ini cocok untuk kolom kategori, tetapi tidak cocok untuk teks bebas atau kolom yang secara bisnis wajib diisi.`,
        confirmLabel: 'Terapkan label',
      },
      preview: samples.map(() => ({
        before: 'Kosong',
        after: unknownLabel,
        context: column.displayName,
      })),
      transform: (currentRows, columnId) =>
        currentRows.map((row) => isBlank(row[columnId])
          ? { ...row, [columnId]: unknownLabel }
          : row),
    })
  }

  fixes.push({
    id: `drop-nulls:${column.id}`,
    label: `Hapus ${missingCount} baris kosong pada kolom ini`,
    description: 'Menghapus seluruh baris yang kosong pada kolom ini (kolom lain ikut hilang pada baris tersebut). Risiko bias dan kehilangan data harus dipertimbangkan; jangan gunakan hanya untuk menaikkan skor kelengkapan.',
    recommended: false,
    confirmation: {
      title: 'Hapus baris yang tidak lengkap?',
      message: `${missingCount} dari ${rows.length} baris memiliki nilai kosong pada “${column.displayName}”. Seluruh baris tersebut akan dihapus, termasuk nilai valid pada kolom lain. Tindakan ini tidak dapat dibatalkan dari panel Data Prep.`,
      confirmLabel: `Hapus ${missingCount} baris`,
      variant: 'destructive',
    },
    preview: [
      ...samples.map((_, index) => ({
        before: 'Baris memiliki nilai kosong',
        after: 'Baris dihapus seluruhnya',
        context: `Baris data ${rows.indexOf(missingRows[index]) + 1}`,
      })),
    ],
    transform: (currentRows, columnId) =>
      currentRows.filter((row) => !isBlank(row[columnId])),
  })

  const emptyColumn = observedCount === 0
  const contextNote = emptyColumn
    ? 'Seluruh kolom kosong; tidak ada informasi yang dapat dipakai untuk mengestimasi nilai. Jangan imputasi statistik.'
    : missingRatio >= 0.5
      ? 'Proporsi kosong sangat tinggi. Selidiki penyebab dan pola missingness terlebih dahulu; imputasi dapat menyesatkan.'
      : missingRatio >= 0.2
        ? 'Proporsi kosong cukup besar. Periksa apakah kekosongan terkait periode, cabang, atau kelompok tertentu sebelum imputasi.'
        : 'Jangan anggap kosong sebagai nol. Pertahankan nilai missing kecuali ada alasan bisnis atau metode imputasi yang dapat dipertanggungjawabkan.'

  return {
    id: `nulls:${column.id}`,
    code: 'nulls',
    columnId: column.id,
    title: `${column.displayName}: nilai tidak lengkap`,
    description: `${missingCount} dari ${rows.length} baris kosong (${missingPercent}%). ${contextNote}`,
    affectedCount: missingCount,
    priority: PRIORITY.nulls + (missingRatio >= 0.2 ? 10 : 0),
    fixes,
  }
}

function rowKey(row: DatasetRow, columns: DatasetColumn[]): string {
  // JSON encoding avoids delimiter collisions (e.g. ["a|b", "c"] vs ["a", "b|c"]).
  return JSON.stringify(columns.map((column) => distinctKey(row[column.id])))
}

function detectDuplicateRows(dataset: Dataset): PrepProblem | null {
  const groups = new Map<string, number[]>()
  dataset.rows.forEach((row, index) => {
    const key = rowKey(row, dataset.columns)
    const group = groups.get(key) ?? []
    group.push(index)
    groups.set(key, group)
  })

  const duplicateGroups = [...groups.values()].filter((indexes) => indexes.length > 1)
  const duplicates = duplicateGroups.reduce((total, indexes) => total + indexes.length - 1, 0)
  if (duplicates === 0) return null

  const preview = duplicateGroups.slice(0, 3).flatMap((indexes) =>
    indexes.slice(1, 3).map((index) => ({
      before: 'Salinan baris identik',
      after: 'Akan dihapus; baris pertama dipertahankan',
      context: `Baris data ${index + 1}`,
    })),
  ).slice(0, 4)

  return {
    id: 'duplicate-rows:all',
    code: 'duplicate-rows',
    title: 'Duplikasi baris identik',
    description: `${duplicates} baris duplikat ditemukan dalam ${duplicateGroups.length} kelompok. Pencocokan memakai seluruh kolom dan nilai yang sama persis; transaksi yang tampak identik tetap perlu diperiksa sebelum dihapus.`,
    affectedCount: duplicates,
    priority: PRIORITY['duplicate-rows'],
    fixes: [
      {
        id: 'dedupe:all',
        label: `Tinjau & hapus ${duplicates} salinan identik`,
        description: 'Menghapus salinan persis setelah konfirmasi dan mempertahankan kemunculan pertama. Tidak menggabungkan record yang hanya mirip atau memiliki ID berbeda.',
        recommended: false,
        confirmation: {
          title: 'Hapus salinan baris yang identik?',
          message: `${duplicates} salinan dari ${duplicateGroups.length} kelompok ditemukan dengan nilai yang sama pada seluruh kolom. Ini bisa berasal dari impor ganda, tetapi transaksi yang benar-benar terjadi dua kali juga dapat terlihat identik. Pastikan setiap salinan memang duplikat sebelum melanjutkan.`,
          confirmLabel: `Hapus ${duplicates} salinan`,
          variant: 'destructive',
        },
        preview,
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

function isLikelyUniqueKeyColumn(column: DatasetColumn): boolean {
  const normalized = column.displayName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  return /^(id|uuid|record id|row id|transaction id|transaction number|transaction no|order id|order number|order no|invoice id|invoice number|invoice no|nomor transaksi|no transaksi|nomor pesanan|no pesanan|nomor invoice|no invoice|kode transaksi)$/.test(normalized)
}

function detectDuplicateIdentifiers(dataset: Dataset): PrepProblem[] {
  const problems: PrepProblem[] = []
  for (const column of dataset.columns) {
    if (!isLikelyUniqueKeyColumn(column)) continue
    const counts = new Map<string, { value: unknown; count: number }>()
    for (const row of dataset.rows) {
      const value = row[column.id]
      if (isBlank(value)) continue
      const key = distinctKey(value)
      const current = counts.get(key)
      if (current) current.count += 1
      else counts.set(key, { value, count: 1 })
    }
    const repeated = [...counts.values()].filter((item) => item.count > 1)
    const affected = repeated.reduce((total, item) => total + item.count - 1, 0)
    if (affected === 0) continue
    const examples = repeated.slice(0, 3).map((item) => String(item.value))
    problems.push({
      id: `duplicate-identifiers:${column.id}`,
      code: 'duplicate-identifiers',
      columnId: column.id,
      title: `${column.displayName}: kunci berulang`,
      description: `${affected} baris memakai nilai kunci yang berulang (${repeated.length} nilai unik terdampak). Karena kolom ini tampak seperti ID transaksi/record, periksa aturan bisnisnya. DASHCRAFT tidak menghapus atau menggabungkan record berdasarkan kolom ini.${examples.length ? ` Contoh: ${examples.join(', ')}.` : ''}`,
      affectedCount: affected,
      priority: PRIORITY['duplicate-identifiers'],
      fixes: [],
    })
  }
  return problems
}

export function detectProblems(dataset: Dataset): PrepProblem[] {
  const problems: PrepProblem[] = []
  for (const column of dataset.columns) {
    const detectors = [
      detectTypeMismatch(column, dataset.rows),
      detectUnknownType(column, dataset.rows),
      detectWhitespace(column, dataset.rows),
      detectLabelInconsistency(column, dataset.rows),
      detectNulls(column, dataset.rows, dataset.columns),
    ]
    for (const problem of detectors) {
      if (problem) problems.push(problem)
    }
  }
  const duplicates = detectDuplicateRows(dataset)
  if (duplicates) problems.push(duplicates)
  problems.push(...detectDuplicateIdentifiers(dataset))

  return problems.sort(
    (a, b) => b.priority - a.priority || b.affectedCount - a.affectedCount,
  )
}

export function recommendedFix(problem: PrepProblem): PrepFix | undefined {
  return problem.fixes.find((fix) => fix.recommended)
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
  const addedColumns: DatasetColumn[] = []
  const typeOverrides = new Map<string, ColumnType>()
  const appliedAt = new Date().toISOString()
  const auditEntries = sorted.map(({ problem, fix }) => ({
    id: crypto.randomUUID(),
    appliedAt,
    problemCode: problem.code,
    columnId: problem.columnId,
    actionLabel: fix.label,
    affectedCount: problem.affectedCount,
    description: fix.description,
  }))

  for (const { problem, fix } of sorted) {
    if (fix.transform) rows = fix.transform(rows, problem.columnId ?? '')
    if (fix.columnType && problem.columnId) typeOverrides.set(problem.columnId, fix.columnType)
    if (fix.newColumn && !dataset.columns.some((column) => column.id === fix.newColumn?.id)
      && !addedColumns.some((column) => column.id === fix.newColumn?.id)) {
      addedColumns.push(fix.newColumn)
    }
  }

  const workingDataset = addedColumns.length > 0
    ? { ...dataset, columns: [...dataset.columns, ...addedColumns] }
    : dataset
  const columns = reprofileColumns(workingDataset, rows, typeOverrides)
  return {
    ...dataset,
    rows,
    columns,
    rowCount: rows.length,
    warnings: refreshLabelWarnings(dataset.warnings, columns, rows),
    prepAudit: [...(dataset.prepAudit ?? []), ...auditEntries].slice(-100),
    updatedAt: appliedAt,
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

export type MissingFillStrategy =
  | 'median'
  | 'mean'
  | 'zero'
  | 'mode'
  | 'unknown'
  | 'custom'

export type DuplicateResolutionMode = 'mark' | 'keep-first' | 'keep-last'

export interface DuplicateResolution {
  problem: PrepProblem
  fix: PrepFix
  duplicateCount: number
  duplicateGroups: number
  conflictingGroups: number
  markedCount: number
}

function mostFrequentValue(values: unknown[]): unknown | undefined {
  const counts = new Map<string, { value: unknown; count: number }>()
  for (const value of values) {
    if (isBlank(value)) continue
    const key = distinctKey(value)
    const current = counts.get(key)
    if (current) current.count += 1
    else counts.set(key, { value, count: 1 })
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count)[0]?.value
}

function resolveMissingFillValue(
  dataset: Dataset,
  column: DatasetColumn,
  strategy: MissingFillStrategy,
  customValue: string,
): { value: unknown; label: string; caution: string } | null {
  const values = dataset.rows
    .map((row) => row[column.id])
    .filter((value) => !isBlank(value))

  if (strategy === 'unknown') {
    if (column.type !== 'text' && column.type !== 'unknown') return null
    const existing = new Set(values.map((value) => String(value).trim().toLowerCase()))
    let label = 'Tidak diketahui'
    if (existing.has(label.toLowerCase())) label = 'Tidak diketahui (kosong)'
    while (existing.has(label.toLowerCase())) label += ' (data kosong)'
    return {
      value: label,
      label,
      caution: 'Label ini mempertahankan ketidakpastian; bukan tebakan nilai sebenarnya.',
    }
  }

  if (strategy === 'mode') {
    if (column.type === 'date' || column.type === 'unknown') return null
    const candidate = mostFrequentValue(values)
    if (candidate === undefined) return null
    const value = column.type === 'number'
      ? toNumber(candidate)
      : column.type === 'boolean'
        ? toBoolean(candidate)
        : String(candidate)
    if (value === null || value === undefined) return null
    if (typeof value === 'number' && !Number.isFinite(value)) return null
    return {
      value,
      label: String(value),
      caution: 'Modus dapat menggelembungkan kategori/nilai yang paling sering muncul. Pastikan distribusi dan konteksnya cocok.',
    }
  }

  if (column.type === 'number') {
    if (strategy === 'zero') {
      return {
        value: 0,
        label: '0',
        caution: 'Nol hanya benar bila kosong memang berarti tidak ada aktivitas/nilai, bukan belum diketahui.',
      }
    }
    if (strategy === 'custom') {
      const normalizedInput = customValue.trim()
      if (!normalizedInput) return null
      const value = Number(normalizedInput)
      if (!Number.isFinite(value)) return null
      return {
        value,
        label: value.toLocaleString('id-ID', { maximumFractionDigits: 20 }),
        caution: 'Nilai tetap harus didukung aturan bisnis; angka pengganti akan memengaruhi agregasi.',
      }
    }
    const numeric = values
      .map((value) => toNumber(value))
      .filter((value): value is number => value !== null)
    if (numeric.length < 3) return null
    const value = strategy === 'median'
      ? median(numeric)
      : strategy === 'mean'
        ? safeMean(numeric)
        : null
    if (value === null || !Number.isFinite(value)) return null
    return {
      value,
      label: value.toLocaleString('id-ID'),
      caution: strategy === 'median'
        ? 'Median lebih tahan pencilan, tetapi tetap mengubah distribusi. Gunakan hanya bila kehilangan data masuk akal untuk diimputasi.'
        : 'Rata-rata sensitif terhadap pencilan dan dapat mengubah distribusi. Pastikan pola kehilangan data tidak sistematis.',
    }
  }

  if (column.type === 'date') {
    if (strategy !== 'custom') return null
    const parsed = toDate(customValue)
    if (!parsed) return null
    const value = `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`
    return {
      value,
      label: value,
      caution: 'Tanggal tidak ditebak dari tanggal lain. Gunakan hanya bila tanggal pengganti diketahui dari sumber yang tepercaya.',
    }
  }

  if (column.type === 'boolean') {
    if (strategy !== 'custom') return null
    const normalized = customValue.trim().toLowerCase()
    if (normalized !== 'true' && normalized !== 'false') return null
    const value = normalized === 'true'
    return {
      value,
      label: value ? 'true' : 'false',
      caution: 'Boolean dipaksa ke nilai yang dipilih. Pastikan nilai tersebut benar menurut aturan bisnis.',
    }
  }

  if (strategy === 'custom') {
    const value = customValue.trim()
    if (!value) return null
    return {
      value,
      label: value,
      caution: 'Nilai teks yang sama akan diisikan ke seluruh sel kosong pada kolom ini.',
    }
  }

  return null
}

/** Build a manually selected, previewable missing-value imputation action. */
export function createMissingFillApplication(
  dataset: Dataset,
  columnId: string,
  strategy: MissingFillStrategy,
  customValue = '',
  knownProblem?: PrepProblem | null,
): PrepApplication | null {
  const column = dataset.columns.find((item) => item.id === columnId)
  if (!column || column.nullCount === 0) return null
  const problem = knownProblem === undefined
    ? detectProblems(dataset).find((item) => item.code === 'nulls' && item.columnId === columnId)
    : knownProblem
  if (!problem) return null

  const resolved = resolveMissingFillValue(dataset, column, strategy, customValue)
  if (!resolved) return null

  const missingIndexes = dataset.rows
    .map((row, index) => isBlank(row[columnId]) ? index : -1)
    .filter((index) => index >= 0)
  const missingPercent = Math.round((missingIndexes.length / Math.max(1, dataset.rowCount)) * 100)
  const strategyLabel: Record<MissingFillStrategy, string> = {
    median: 'Median',
    mean: 'Rata-rata',
    zero: 'Nol',
    mode: 'Modus',
    unknown: 'Tidak diketahui',
    custom: 'Nilai manual',
  }
  const fix: PrepFix = {
    id: `fill-${strategy}:${columnId}`,
    label: `Isi ${missingIndexes.length} nilai kosong dengan ${resolved.label}`,
    description: `${strategyLabel[strategy]} · ${resolved.caution}`,
    recommended: false,
    confirmation: {
      title: `Konfirmasi pengisian “${column.displayName}”`,
      message: `${missingIndexes.length} dari ${dataset.rowCount} baris kosong (${missingPercent}%) akan diisi dengan nilai “${resolved.label}”. ${resolved.caution} Nilai yang sudah terisi tidak diubah.`,
      confirmLabel: 'Isi nilai yang dipilih',
    },
    preview: missingIndexes.slice(0, 5).map((index) => ({
      before: 'Kosong',
      after: resolved.label,
      context: `Baris data ${index + 1} · ${column.displayName}`,
    })),
    transform: (rows, id) => rows.map((row) =>
      isBlank(row[id]) ? { ...row, [id]: resolved.value } : row,
    ),
  }
  return { problem, fix }
}

function duplicateKey(row: DatasetRow, columns: DatasetColumn[]): string {
  return JSON.stringify(columns.map((column) => distinctKey(row[column.id])))
}

/** Preview a duplicate rule against checked key columns before user approves it. */
export function createDuplicateResolution(
  dataset: Dataset,
  columnIds: string[],
  mode: DuplicateResolutionMode,
): DuplicateResolution | null {
  const selectedColumns = dataset.columns.filter((column) => columnIds.includes(column.id))
  if (selectedColumns.length === 0) return null

  const groups = new Map<string, number[]>()
  dataset.rows.forEach((row, index) => {
    // Missing keys are not considered equal: otherwise all unkeyed records
    // could be collapsed into one false duplicate group.
    if (selectedColumns.some((column) => isBlank(row[column.id]))) return
    const key = duplicateKey(row, selectedColumns)
    const current = groups.get(key) ?? []
    current.push(index)
    groups.set(key, current)
  })

  const duplicateGroups = [...groups.entries()].filter(([, indexes]) => indexes.length > 1)
  const duplicateCount = duplicateGroups.reduce((total, [, indexes]) => total + indexes.length - 1, 0)
  if (duplicateCount === 0) return null
  const markedCount = duplicateGroups.reduce((total, [, indexes]) => total + indexes.length, 0)

  const allColumnsSelected = selectedColumns.length === dataset.columns.length
  const problem: PrepProblem = {
    id: allColumnsSelected ? 'duplicate-rows:configured-all' : 'duplicate-identifiers:configured',
    code: allColumnsSelected ? 'duplicate-rows' : 'duplicate-identifiers',
    title: allColumnsSelected ? 'Baris identik berdasarkan seluruh kolom' : 'Kunci duplikat berdasarkan kolom pilihan',
    description: `${duplicateCount} record tambahan ditemukan pada ${duplicateGroups.length} kelompok berdasarkan ${selectedColumns.map((column) => column.displayName).join(', ')}. Baris dengan nilai kunci kosong dikecualikan.`,
    affectedCount: mode === 'mark' ? markedCount : duplicateCount,
    priority: PRIORITY[allColumnsSelected ? 'duplicate-rows' : 'duplicate-identifiers'],
    fixes: [],
  }

  const fullRowKey = (row: DatasetRow) => duplicateKey(row, dataset.columns)
  const conflictingGroups = duplicateGroups.filter(([, indexes]) => {
    const first = dataset.rows[indexes[0]]
    return indexes.some((index) => fullRowKey(dataset.rows[index]) !== fullRowKey(first))
  }).length
  const preview = duplicateGroups.slice(0, 4).flatMap(([, indexes]) => {
    const label = selectedColumns.map((column) => String(dataset.rows[indexes[0]][column.id])).join(' · ')
    return indexes.slice(1, 3).map((index) => ({
      before: `Record duplikat · kunci ${label}`,
      after: mode === 'mark'
        ? 'Ditandai sebagai duplikat; tidak ada record dihapus'
        : mode === 'keep-first'
          ? 'Dihapus; record pertama dipertahankan'
          : 'Dipertahankan hanya bila ini record terakhir',
      context: `Baris data ${index + 1}`,
    }))
  }).slice(0, 5)

  const duplicateFlagIdBase = 'duplicate_flag'
  const existingIds = new Set(dataset.columns.map((column) => column.id))
  let duplicateFlagId = duplicateFlagIdBase
  let suffix = 2
  while (existingIds.has(duplicateFlagId)) {
    duplicateFlagId = `${duplicateFlagIdBase}_${suffix++}`
  }
  const flagColumn: DatasetColumn = {
    id: duplicateFlagId,
    originalName: 'duplicate_flag',
    displayName: 'Duplikat?',
    type: 'boolean',
    nullCount: 0,
    distinctCount: 2,
    sampleValues: [false, true],
    inferenceConfidence: 1,
    typeMismatchCount: 0,
  }

  const keepLabel = mode === 'mark'
    ? 'Tandai baris duplikat tanpa menghapus'
    : mode === 'keep-first'
      ? 'Hapus duplikat, pertahankan yang pertama'
      : 'Hapus duplikat, pertahankan yang terakhir'
  const conflictWarning = conflictingGroups > 0
    ? ` Ada ${conflictingGroups} kelompok yang memiliki nilai berbeda di kolom lain. Menghapus record dalam kelompok ini berisiko menghilangkan informasi yang berbeda.`
    : ''
  const fix: PrepFix = {
    id: `resolve-duplicates:${mode}:${selectedColumns.map((column) => column.id).join(',')}`,
    label: keepLabel,
    description: `Kunci: ${selectedColumns.map((column) => column.displayName).join(', ')}. ${conflictWarning || 'Nilai kolom lain dalam setiap kelompok juga sama.'}`,
    recommended: false,
    confirmation: {
      title: mode === 'mark' ? 'Tandai record yang memiliki kunci sama?' : 'Hapus record dengan kunci berulang?',
      message: mode === 'mark'
        ? `${markedCount} record pada ${duplicateGroups.length} kelompok berkunci sama akan ditandai pada kolom “Duplikat?”. Penanda mencakup semua record dalam kelompok, termasuk record pertama; ${duplicateCount} di antaranya merupakan record tambahan setelah record pertama. Tidak ada baris yang dihapus.${conflictWarning}`
        : `${duplicateCount} record tambahan pada ${duplicateGroups.length} kelompok akan dihapus dengan aturan ${mode === 'keep-first' ? 'pertahankan record pertama' : 'pertahankan record terakhir'}. Kunci yang dipakai: ${selectedColumns.map((column) => column.displayName).join(', ')}.${conflictWarning} Pastikan aturan keunikan ini benar untuk grain data Anda.`,
      confirmLabel: mode === 'mark' ? 'Tambahkan penanda' : `Hapus ${duplicateCount} record`,
      variant: mode === 'mark' ? 'default' : 'destructive',
    },
    preview,
    newColumn: mode === 'mark' ? flagColumn : undefined,
    transform: (rows) => {
      // Rebuild groups from the rows that actually reach this transform. Earlier
      // batch rules (for example, dropping incomplete rows) may change indexes.
      const currentGroups = new Map<string, number[]>()
      rows.forEach((row, index) => {
        if (selectedColumns.some((column) => isBlank(row[column.id]))) return
        const key = duplicateKey(row, selectedColumns)
        const indexes = currentGroups.get(key) ?? []
        indexes.push(index)
        currentGroups.set(key, indexes)
      })
      const groups = [...currentGroups.values()].filter((indexes) => indexes.length > 1)
      if (mode === 'mark') {
        const duplicateIndexes = new Set(groups.flat())
        return rows.map((row, index) => ({ ...row, [duplicateFlagId]: duplicateIndexes.has(index) }))
      }
      const duplicated = new Set<number>()
      for (const indexes of groups) {
        const keepIndex = mode === 'keep-first' ? indexes[0] : indexes[indexes.length - 1]
        for (const index of indexes) {
          if (index !== keepIndex) duplicated.add(index)
        }
      }
      return rows.filter((_, index) => !duplicated.has(index))
    },
  }
  problem.fixes = [fix]
  return { problem, fix, duplicateCount, duplicateGroups: duplicateGroups.length, conflictingGroups, markedCount }
}
