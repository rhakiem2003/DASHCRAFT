import type { Dataset, DatasetColumn } from '@/domain/dataset.types'
import { getCategoryLabel, toDate, toNumber } from '@/lib/value-utils'

function formatNumber(value: number): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(value)
}

function numericSummary(dataset: Dataset, column: DatasetColumn): string | undefined {
  const values = dataset.rows.map((row) => toNumber(row[column.id])).filter((value): value is number => value !== null)
  if (!values.length) return undefined
  const total = values.reduce((sum, value) => sum + value, 0)
  return `${column.displayName}: total ${formatNumber(total)}, rata-rata ${formatNumber(total / values.length)} dari ${formatNumber(values.length)} nilai.`
}

function categorySummary(dataset: Dataset, column: DatasetColumn, measure?: DatasetColumn): string | undefined {
  const totals = new Map<string, number>()
  for (const row of dataset.rows) {
    const label = getCategoryLabel(row[column.id])
    if (!label) continue
    totals.set(label, (totals.get(label) ?? 0) + (measure ? toNumber(row[measure.id]) ?? 0 : 1))
  }
  const top = [...totals].sort((a, b) => b[1] - a[1])[0]
  return top ? `${column.displayName} tertinggi: ${top[0]} (${formatNumber(top[1])}${measure ? ` ${measure.displayName}` : ' baris'}).` : undefined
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
    const dates = dataset.rows.map((row) => toDate(row[dateColumn.id])).filter((value): value is Date => value !== null).sort((a, b) => a.getTime() - b.getTime())
    if (dates.length) insights.push(`Rentang ${dateColumn.displayName}: ${dates[0]!.toLocaleDateString('id-ID')} hingga ${dates[dates.length - 1]!.toLocaleDateString('id-ID')}; grafik garis bulanan cocok untuk meninjau tren.`)
  }

  return insights.slice(0, 5)
}

export function buildAiSafeDatasetSummary(dataset: Dataset): object {
  const columns = dataset.columns.map((column) => {
    const numericValues = column.type === 'number'
      ? dataset.rows.map((row) => toNumber(row[column.id])).filter((value): value is number => value !== null)
      : []
    const categories = new Map<string, number>()
    if (column.type === 'text' || column.type === 'boolean') {
      for (const row of dataset.rows) {
        const label = getCategoryLabel(row[column.id])
        if (label) categories.set(label, (categories.get(label) ?? 0) + 1)
      }
    }
    let dateMin = Number.POSITIVE_INFINITY
    let dateMax = Number.NEGATIVE_INFINITY
    if (column.type === 'date') {
      for (const row of dataset.rows) {
        const date = toDate(row[column.id])
        if (!date) continue
        dateMin = Math.min(dateMin, date.getTime())
        dateMax = Math.max(dateMax, date.getTime())
      }
    }
    return {
      name: column.displayName,
      type: column.type,
      emptyCount: column.nullCount,
      distinctCount: column.distinctCount,
      numeric: numericValues.length ? {
        sum: numericValues.reduce((sum, value) => sum + value, 0),
        average: numericValues.reduce((sum, value) => sum + value, 0) / numericValues.length,
        min: numericValues.reduce((min, value) => Math.min(min, value), Number.POSITIVE_INFINITY),
        max: numericValues.reduce((max, value) => Math.max(max, value), Number.NEGATIVE_INFINITY),
      } : undefined,
      topCategories: categories.size ? [...categories].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, count]) => ({ label, count })) : undefined,
      dateRange: Number.isFinite(dateMin) ? {
        start: new Date(dateMin).toISOString().slice(0, 10),
        end: new Date(dateMax).toISOString().slice(0, 10),
      } : undefined,
    }
  })
  return {
    rowCount: dataset.rowCount,
    columnCount: dataset.columns.length,
    columns,
    warningCount: dataset.warnings.length,
  }
}
