import type { Dataset, DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import { toDate, toNumber } from '@/lib/value-utils'

export type InsightPeriodMode = 'auto' | 'month' | 'day'

export interface InsightPeriodBucket {
  key: string
  label: string
  value: number | null
  rows: number
  validRows: number
  coveragePct: number
  delta: number | null
  changePct: number | null
}

export interface InsightPeriodAnalysis {
  mode: Exclude<InsightPeriodMode, 'auto'>
  metricMode: 'sum' | 'average'
  metricLabel: string
  dateLabel: string
  rangeLabel: string
  selectedRangeLabel: string
  partialStartPeriod: boolean
  partialEndPeriod: boolean
  buckets: InsightPeriodBucket[]
  totalRows: number
  datedRows: number
  validRows: number
  coveragePct: number
  comparisonCount: number
  increaseCount: number
  decreaseCount: number
  stableCount: number
  missingBucketCount: number
  netChange: number | null
  netChangePct: number | null
  trendLabel: string
  highest: InsightPeriodBucket | null
  lowest: InsightPeriodBucket | null
  largestIncrease: InsightPeriodBucket | null
  largestDecrease: InsightPeriodBucket | null
  truncated: boolean
}

const MAX_DAILY_BUCKETS = 1500

function normalizeName(value: string): string {
  return value.toLocaleLowerCase('id-ID').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim()
}

function findNamedColumn(columns: DatasetColumn[], aliases: string[]): DatasetColumn | undefined {
  const normalizedAliases = aliases.map(normalizeName)
  const exact = columns.find((column) =>
    normalizedAliases.includes(normalizeName(column.originalName))
    || normalizedAliases.includes(normalizeName(column.displayName)),
  )
  if (exact) return exact
  return columns.find((column) => {
    const name = normalizeName(column.originalName + ' ' + column.displayName)
    return normalizedAliases.some((alias) => name.includes(alias))
  })
}

function canMeasure(column: DatasetColumn | undefined): column is DatasetColumn {
  return Boolean(column && (column.type === 'number' ||
    column.sampleValues.some((value) => toNumber(value) !== null)))
}

function findMeasurableNamedColumn(columns: DatasetColumn[], aliases: string[]): DatasetColumn | undefined {
  const normalizedAliases = aliases.map(normalizeName)
  const exact = columns.find((column) => canMeasure(column) && (
    normalizedAliases.includes(normalizeName(column.originalName))
    || normalizedAliases.includes(normalizeName(column.displayName))
  ))
  if (exact) return exact
  return columns.find((column) => canMeasure(column) && normalizedAliases.some((alias) =>
    normalizeName(column.originalName + ' ' + column.displayName).includes(alias),
  ))
}

function resolvePrimaryMetric(columns: DatasetColumn[]): { column: DatasetColumn; mode: 'sum' | 'average' } | null {
  const revenue = findMeasurableNamedColumn(columns, ['revenue', 'sales amount', 'sales value', 'sales', 'pendapatan', 'omzet', 'nilai penjualan'])
  const units = findMeasurableNamedColumn(columns, ['units sold', 'unit sold', 'quantity', 'qty', 'jumlah unit', 'kuantitas', 'volume unit'])
  const price = findMeasurableNamedColumn(columns, ['unit price', 'selling price', 'price', 'harga satuan', 'harga jual', 'harga'])
  if (canMeasure(revenue)) return { column: revenue, mode: 'sum' }
  if (canMeasure(units)) return { column: units, mode: 'sum' }
  if (canMeasure(price)) return { column: price, mode: 'average' }
  const fallback = columns.find((column) => column.type === 'number')
  return fallback ? { column: fallback, mode: 'sum' } : null
}

function dateKey(date: Date, mode: 'month' | 'day'): string {
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return mode === 'month' ? year + '-' + month : year + '-' + month + '-' + day
}

function parseDateKey(key: string): Date {
  return new Date(key.length === 7 ? key + '-01T00:00:00' : key + 'T00:00:00')
}

function shiftPeriod(date: Date, mode: 'month' | 'day', amount: number): Date {
  const next = new Date(date)
  if (mode === 'month') next.setMonth(next.getMonth() + amount)
  else next.setDate(next.getDate() + amount)
  return next
}

function labelForPeriod(key: string, mode: 'month' | 'day'): string {
  const date = parseDateKey(key)
  return date.toLocaleDateString('id-ID', mode === 'month'
    ? { month: 'long', year: 'numeric' }
    : { day: 'numeric', month: 'short', year: 'numeric' })
}

export function buildPeriodAnalysis(
  dataset: Dataset,
  rows: DatasetRow[] = dataset.rows,
  requestedMode: InsightPeriodMode = 'auto',
  dateFieldId?: string,
  selectedRange?: { start?: string; end?: string },
): InsightPeriodAnalysis | null {
  const metric = resolvePrimaryMetric(dataset.columns)
  const dateColumn = dataset.columns.find((column) => column.id === dateFieldId && column.type === 'date')
    ?? dataset.columns.find((column) => column.type === 'date')
    ?? findNamedColumn(dataset.columns, ['date', 'tanggal', 'transaction date'])
  if (!metric || !dateColumn) return null

  const parsedDated = rows.map((row) => ({ row, date: toDate(row[dateColumn.id]) }))
    .filter((item): item is { row: DatasetRow; date: Date } => item.date !== null)
  const observedMin = parsedDated.reduce<Date | null>((min, item) => !min || item.date < min ? item.date : min, null)
  const observedMax = parsedDated.reduce<Date | null>((max, item) => !max || item.date > max ? item.date : max, null)
  const rangeStart = selectedRange?.start ? toDate(selectedRange.start) : observedMin
  const rangeEnd = selectedRange?.end ? toDate(selectedRange.end) : observedMax
  if (!rangeStart || !rangeEnd) return null

  const start = rangeStart <= rangeEnd ? rangeStart : rangeEnd
  const end = rangeStart <= rangeEnd ? rangeEnd : rangeStart
  const startDay = Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())
  const endDay = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate())
  const dated = parsedDated.filter(({ date }) => {
    const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
    return day >= startDay && day <= endDay
  })
  if (dated.length === 0) return null
  const daySpan = Math.floor((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) -
    Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86_400_000) + 1
  const mode: 'month' | 'day' = requestedMode === 'auto'
    ? daySpan <= 31 ? 'day' : 'month'
    : requestedMode

  const firstPeriod = new Date(start.getFullYear(), start.getMonth(), mode === 'month' ? 1 : start.getDate())
  const lastPeriod = new Date(end.getFullYear(), end.getMonth(), mode === 'month' ? 1 : end.getDate())
  const periodLimit = mode === 'day' ? MAX_DAILY_BUCKETS : 1200
  const keys: string[] = []
  let cursor = firstPeriod
  let truncated = false
  while (cursor <= lastPeriod) {
    if (keys.length >= periodLimit) {
      truncated = true
      break
    }
    keys.push(dateKey(cursor, mode))
    cursor = shiftPeriod(cursor, mode, 1)
  }
  if (keys.length === 0) return null
  const includedKeys = new Set(keys)
  const analyzedDated = dated.filter(({ date }) => includedKeys.has(dateKey(date, mode)))

  const aggregates = new Map<string, { rows: number; validRows: number; sum: number }>()
  for (const { row, date } of analyzedDated) {
    const key = dateKey(date, mode)
    const current = aggregates.get(key) ?? { rows: 0, validRows: 0, sum: 0 }
    current.rows += 1
    const value = toNumber(row[metric.column.id])
    if (value !== null) {
      current.validRows += 1
      current.sum += value
    }
    aggregates.set(key, current)
  }

  const buckets: InsightPeriodBucket[] = keys.map((key, index) => {
    const aggregate = aggregates.get(key) ?? { rows: 0, validRows: 0, sum: 0 }
    const value = aggregate.validRows === 0 ? null
      : metric.mode === 'average' ? aggregate.sum / aggregate.validRows : aggregate.sum
    const previous = index > 0 ? aggregates.get(keys[index - 1]!) : undefined
    const previousValue = previous && previous.validRows > 0
      ? metric.mode === 'average' ? previous.sum / previous.validRows : previous.sum
      : null
    const delta = value !== null && previousValue !== null ? value - previousValue : null
    const changePct = delta !== null && previousValue !== null && previousValue !== 0
      ? (delta / Math.abs(previousValue)) * 100
      : null
    return {
      key,
      label: labelForPeriod(key, mode),
      value,
      rows: aggregate.rows,
      validRows: aggregate.validRows,
      coveragePct: aggregate.rows > 0 ? (aggregate.validRows / aggregate.rows) * 100 : 0,
      delta,
      changePct,
    }
  })

  const measured = buckets.filter((bucket): bucket is InsightPeriodBucket & { value: number } => bucket.value !== null)
  const changes = buckets.filter((bucket): bucket is InsightPeriodBucket & { delta: number } => bucket.delta !== null)
  const increases = changes.filter((bucket) => bucket.delta > 0)
  const decreases = changes.filter((bucket) => bucket.delta < 0)
  const increaseCount = increases.length
  const decreaseCount = decreases.length
  const stableCount = changes.length - increaseCount - decreaseCount
  const firstMeasured = measured[0]
  const lastMeasured = measured.at(-1)
  const netChange = firstMeasured && lastMeasured && measured.length > 1
    ? lastMeasured.value - firstMeasured.value
    : null
  const netChangePct = netChange !== null && firstMeasured && firstMeasured.value !== 0
    ? (netChange / Math.abs(firstMeasured.value)) * 100
    : null
  const trendLabel = changes.length === 0
    ? 'Belum cukup periode untuk membandingkan perubahan'
    : netChange !== null && netChange > 0 && increaseCount > decreaseCount
      ? 'Cenderung meningkat'
      : netChange !== null && netChange < 0 && decreaseCount > increaseCount
        ? 'Cenderung menurun'
        : increaseCount === decreaseCount && netChange === 0
          ? 'Relatif stabil'
          : 'Berfluktuasi'

  const byValue = [...measured].sort((a, b) => b.value - a.value)
  const byIncrease = [...increases].sort((a, b) => b.delta - a.delta)
  const byDecrease = [...decreases].sort((a, b) => a.delta - b.delta)
  const totalRows = rows.length
  const datedRows = analyzedDated.length
  const validRows = analyzedDated.reduce((total, { row }) => total + (toNumber(row[metric.column.id]) === null ? 0 : 1), 0)
  const lastKey = keys[keys.length - 1]!
  const rangeLabel = labelForPeriod(keys[0]!, mode) + (keys.length > 1 ? ' – ' + labelForPeriod(lastKey, mode) : '')
  const selectedRangeLabel = start.toLocaleDateString('id-ID') + ' – ' + end.toLocaleDateString('id-ID')
  const lastDayOfEndMonth = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate()
  const partialStartPeriod = mode === 'month' && start.getDate() > 1
  const partialEndPeriod = mode === 'month' && end.getDate() < lastDayOfEndMonth
  const missingBucketCount = buckets.filter((bucket) => bucket.rows === 0).length

  return {
    mode,
    metricMode: metric.mode,
    metricLabel: metric.column.displayName,
    dateLabel: dateColumn.displayName,
    rangeLabel,
    selectedRangeLabel,
    partialStartPeriod,
    partialEndPeriod,
    buckets,
    totalRows,
    datedRows,
    validRows,
    coveragePct: datedRows > 0 ? (validRows / datedRows) * 100 : 0,
    comparisonCount: changes.length,
    increaseCount,
    decreaseCount,
    stableCount,
    missingBucketCount,
    netChange,
    netChangePct,
    trendLabel,
    highest: byValue[0] ?? null,
    lowest: byValue.at(-1) ?? null,
    largestIncrease: byIncrease[0] ?? null,
    largestDecrease: byDecrease[0] ?? null,
    truncated,
  }
}
