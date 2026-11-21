import type { Dataset, DatasetColumn } from '@/domain/dataset.types'
import { getCategoryLabel, toDate, toNumber } from '@/lib/value-utils'

function formatNumber(value: number): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(value)
}

function numericSummary(dataset: Dataset, column: DatasetColumn): string | undefined {
  let count = 0
  let total = 0
  for (const row of dataset.rows) {
    const value = toNumber(row[column.id])
    if (value === null) continue
    count += 1
    total += value
  }
  if (count === 0) return undefined
  return `${column.displayName}: total ${formatNumber(total)}, rata-rata ${formatNumber(total / count)} dari ${formatNumber(count)} nilai.`
}

function categorySummary(dataset: Dataset, column: DatasetColumn, measure?: DatasetColumn): string | undefined {
  const maxCategories = 100
  const totals = new Map<string, number>()
  for (const row of dataset.rows) {
    const label = getCategoryLabel(row[column.id])
    if (!label || label.length > 80) continue
    // Protect the render path even if the column profiler's distinct count is stale.
    if (!totals.has(label) && totals.size >= maxCategories) return undefined
    totals.set(label, (totals.get(label) ?? 0) + (measure ? toNumber(row[measure.id]) ?? 0 : 1))
  }
  const top = [...totals].sort((a, b) => b[1] - a[1])[0]
  return top ? column.displayName + ' tertinggi: ' + top[0] + ' (' + formatNumber(top[1]) + (measure ? ' ' + measure.displayName : ' baris') + ').' : undefined
}

export function buildAutoInsights(dataset: Dataset): string[] {
  const insights: string[] = []
  const cellCount = Math.max(1, dataset.rows.length * dataset.columns.length)
  const emptyCount = dataset.columns.reduce((sum, column) => sum + column.nullCount, 0)
  const mismatchCount = dataset.columns.reduce((sum, column) => sum + column.typeMismatchCount, 0)
  if (emptyCount > 0) insights.push(`${formatNumber((emptyCount / cellCount) * 100)}% sel kosong (${formatNumber(emptyCount)} dari ${formatNumber(cellCount)} sel). Periksa kolom dengan nilai kosong sebelum membandingkan total.`)
  else insights.push('Tidak ditemukan sel kosong berdasarkan profil kolom.')

  if (mismatchCount > 0) insights.push(`${formatNumber(mismatchCount)} nilai tidak cocok dengan tipe kolom saat ini. Tinjau badge peringatan sebelum memakai kolom tersebut sebagai angka atau tanggal.`)

  const measure = dataset.columns.find((column) => column.type === 'number')
  if (measure) {
    const numericInsight = numericSummary(dataset, measure)
    if (numericInsight) insights.push(numericInsight)
  }

  const dimension = dataset.columns.find((column) => (column.type === 'text' || column.type === 'boolean') && column.distinctCount >= 2 && column.distinctCount <= 100)
  if (dimension) {
    const insight = categorySummary(dataset, dimension, measure)
    if (insight) insights.push(insight)
  }

  const dateColumn = dataset.columns.find((column) => column.type === 'date')
  if (dateColumn) {
    let dateMin: Date | null = null
    let dateMax: Date | null = null
    for (const row of dataset.rows) {
      const date = toDate(row[dateColumn.id])
      if (!date) continue
      if (!dateMin || date < dateMin) dateMin = date
      if (!dateMax || date > dateMax) dateMax = date
    }
    if (dateMin && dateMax) {
      insights.push(`Rentang ${dateColumn.displayName}: ${dateMin.toLocaleDateString('id-ID')} hingga ${dateMax.toLocaleDateString('id-ID')}; grafik garis bulanan cocok untuk meninjau tren.`)
    }
  }

  return insights.slice(0, 5)
}

const MAX_AI_SUMMARY_CATEGORIES = 64
const MAX_AI_CATEGORY_LABEL_LENGTH = 80
const AI_SUMMARY_CHUNK_SIZE = 4000

interface AiColumnAccumulator {
  numericCount: number
  numericSum: number
  numericMin: number
  numericMax: number
  categoryCounts: Map<string, number> | null
  dateMin: number
  dateMax: number
}

/**
 * Build a bounded, privacy-conscious summary without materializing an array of
 * every numeric value or a map of every unique text value. Work is chunked so
 * large datasets do not monopolize the browser main thread.
 */
export async function buildAiSafeDatasetSummary(dataset: Dataset, signal?: AbortSignal): Promise<object> {
  const columns = dataset.columns
  const accumulators: AiColumnAccumulator[] = columns.map((column) => ({
    numericCount: 0,
    numericSum: 0,
    numericMin: Number.POSITIVE_INFINITY,
    numericMax: Number.NEGATIVE_INFINITY,
    categoryCounts:
      (column.type === 'text' || column.type === 'boolean') && column.distinctCount <= MAX_AI_SUMMARY_CATEGORIES
        ? new Map<string, number>()
        : null,
    dateMin: Number.POSITIVE_INFINITY,
    dateMax: Number.NEGATIVE_INFINITY,
  }))

  for (let start = 0; start < dataset.rows.length; start += AI_SUMMARY_CHUNK_SIZE) {
    if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
    const end = Math.min(dataset.rows.length, start + AI_SUMMARY_CHUNK_SIZE)

    for (let rowIndex = start; rowIndex < end; rowIndex += 1) {
      const row = dataset.rows[rowIndex]!
      for (let columnIndex = 0; columnIndex < columns.length; columnIndex += 1) {
        const column = columns[columnIndex]!
        const stats = accumulators[columnIndex]!

        if (column.type === 'number') {
          const value = toNumber(row[column.id])
          if (value === null) continue
          stats.numericCount += 1
          stats.numericSum += value
          stats.numericMin = Math.min(stats.numericMin, value)
          stats.numericMax = Math.max(stats.numericMax, value)
        } else if (column.type === 'date') {
          const date = toDate(row[column.id])
          if (!date) continue
          stats.dateMin = Math.min(stats.dateMin, date.getTime())
          stats.dateMax = Math.max(stats.dateMax, date.getTime())
        } else if (stats.categoryCounts) {
          const label = getCategoryLabel(row[column.id])
          if (!label || label.length > MAX_AI_CATEGORY_LABEL_LENGTH) continue
          if (!stats.categoryCounts.has(label) && stats.categoryCounts.size >= MAX_AI_SUMMARY_CATEGORIES) {
            // A profiler estimate can be stale; stop collecting rather than
            // allowing high-cardinality data to grow memory without a bound.
            stats.categoryCounts = null
            continue
          }
          stats.categoryCounts.set(label, (stats.categoryCounts.get(label) ?? 0) + 1)
        }
      }
    }

    if (end < dataset.rows.length) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
  }

  return {
    rowCount: dataset.rows.length,
    columnCount: columns.length,
    columns: columns.map((column, index) => {
      const stats = accumulators[index]!
      return {
        name: column.displayName,
        type: column.type,
        emptyCount: column.nullCount,
        distinctCount: column.distinctCount,
        numeric: stats.numericCount
          ? {
              sum: stats.numericSum,
              average: stats.numericSum / stats.numericCount,
              min: stats.numericMin,
              max: stats.numericMax,
            }
          : undefined,
        topCategories: stats.categoryCounts
          ? [...stats.categoryCounts]
              .sort((a, b) => b[1] - a[1])
              .slice(0, 8)
              .map(([label, count]) => ({ label, count }))
          : undefined,
        dateRange: Number.isFinite(stats.dateMin)
          ? {
              start: new Date(stats.dateMin).toISOString().slice(0, 10),
              end: new Date(stats.dateMax).toISOString().slice(0, 10),
            }
          : undefined,
      }
    }),
    warningCount: dataset.warnings.length,
  }
}
