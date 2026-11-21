import type { Dataset, DatasetColumn } from '@/domain/dataset.types'
import { getCategoryLabel, toDate, toNumber } from '@/lib/value-utils'

function formatNumber(value: number): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(value)
}

export function buildAutoInsights(dataset: Dataset): string[] {
  const insights: string[] = []
  const rowCount = dataset.rows.length
  const cellCount = Math.max(1, rowCount * dataset.columns.length)
  const emptyCount = dataset.columns.reduce((sum, column) => sum + column.nullCount, 0)
  const mismatchCount = dataset.columns.reduce((sum, column) => sum + column.typeMismatchCount, 0)

  const measure = dataset.columns.find((column) => column.type === 'number')
  const dimension = dataset.columns.find((column) =>
    (column.type === 'text' || column.type === 'boolean') &&
    column.distinctCount >= 2 &&
    column.distinctCount <= 100,
  )
  const dateColumn = dataset.columns.find((column) => column.type === 'date')

  let numericCount = 0
  let numericTotal = 0
  let dateMin: Date | null = null
  let dateMax: Date | null = null
  const categoryTotals = new Map<string, number>()
  let categoryOverflow = false

  // One pass over rows replaces three independent map/filter/sort pipelines.
  for (const row of dataset.rows) {
    if (measure) {
      const value = toNumber(row[measure.id])
      if (value !== null) {
        numericCount += 1
        numericTotal += value
      }
    }

    if (dimension && !categoryOverflow) {
      const label = getCategoryLabel(row[dimension.id])
      if (label && label.length <= 80) {
        if (!categoryTotals.has(label) && categoryTotals.size >= 100) {
          categoryTotals.clear()
          categoryOverflow = true
        } else {
          categoryTotals.set(label, (categoryTotals.get(label) ?? 0) + (measure ? toNumber(row[measure.id]) ?? 0 : 1))
        }
      }
    }

    if (dateColumn) {
      const date = toDate(row[dateColumn.id])
      if (date) {
        if (!dateMin || date < dateMin) dateMin = date
        if (!dateMax || date > dateMax) dateMax = date
      }
    }
  }

  if (emptyCount > 0) {
    insights.push(
      formatNumber((emptyCount / cellCount) * 100) +
      '% sel kosong (' + formatNumber(emptyCount) + ' dari ' + formatNumber(cellCount) +
      ' sel). Periksa kolom dengan nilai kosong sebelum membandingkan total.',
    )
  } else {
    insights.push('Tidak ditemukan sel kosong berdasarkan profil kolom.')
  }

  if (mismatchCount > 0) {
    insights.push(
      formatNumber(mismatchCount) +
      ' nilai tidak cocok dengan tipe kolom saat ini. Tinjau badge peringatan sebelum memakai kolom tersebut sebagai angka atau tanggal.',
    )
  }

  if (measure && numericCount > 0) {
    insights.push(
      measure.displayName + ': total ' + formatNumber(numericTotal) +
      ', rata-rata ' + formatNumber(numericTotal / numericCount) +
      ' dari ' + formatNumber(numericCount) + ' nilai.',
    )
  }

  if (dimension && !categoryOverflow && categoryTotals.size > 0) {
    const top = [...categoryTotals].sort((a, b) => b[1] - a[1])[0]
    if (top) {
      insights.push(
        dimension.displayName + ' tertinggi: ' + top[0] + ' (' +
        formatNumber(top[1]) + (measure ? ' ' + measure.displayName : ' baris') + ').',
      )
    }
  }

  if (dateColumn && dateMin && dateMax) {
    insights.push(
      'Rentang ' + dateColumn.displayName + ': ' +
      dateMin.toLocaleDateString('id-ID') + ' hingga ' + dateMax.toLocaleDateString('id-ID') +
      '; grafik garis bulanan cocok untuk meninjau tren.',
    )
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
