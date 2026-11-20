import type {
  Aggregation,
  DatasetColumn,
  DatasetRow,
  DateGroup,
} from '@/domain/dataset.types'
import type { ComparisonType, KpiMetric } from '@/domain/dashboard.types'
import { formatCompactNumber, formatDateForGroup } from '@/lib/formatters'
import {
  distinctKey,
  getCategoryLabel,
  getDateBucket,
  isBlank,
  toDate,
  toNumber,
} from '@/lib/value-utils'

export interface AggregatedPoint {
  key: string
  label: string
  value: number
  secondaryValue?: number
  comparisonValue?: number
  delta?: number
  deltaPct?: number
}

export interface AggregateSeriesOptions {
  categoryField: DatasetColumn
  valueField?: DatasetColumn
  aggregation: Aggregation
  dateGroup: DateGroup
  sort: 'ascending' | 'descending' | 'none'
  limit?: number
  secondaryValueField?: DatasetColumn
  secondaryAggregation?: Aggregation
  comparisonType?: ComparisonType
  comparisonValue?: number
}

function calculateComparison(
  point: AggregatedPoint,
  previousValue: number | undefined,
  options: AggregateSeriesOptions,
): { comparisonValue?: number; delta?: number; deltaPct?: number } {
  const { comparisonType, comparisonValue } = options
  if (comparisonType === 'target' && comparisonValue !== undefined) {
    const delta = point.value - comparisonValue
    return {
      comparisonValue,
      delta,
      deltaPct: comparisonValue !== 0 ? delta / Math.abs(comparisonValue) : undefined,
    }
  }
  if (comparisonType === 'period' && previousValue !== undefined) {
    const delta = point.value - previousValue
    return {
      comparisonValue: previousValue,
      delta,
      deltaPct: previousValue !== 0 ? delta / Math.abs(previousValue) : undefined,
    }
  }
  return {}
}

export interface AggregateSeriesResult {
  points: AggregatedPoint[]
  totalGroups: number
  truncated: boolean
}

export interface MatrixSeries {
  key: string
  label: string
}

export interface MatrixRow {
  key: string
  label: string
  total: number
  values: Record<string, number>
}

export interface AggregateMatrixOptions extends AggregateSeriesOptions {
  seriesField: DatasetColumn
  seriesLimit?: number
}

export interface AggregateMatrixResult {
  rows: MatrixRow[]
  series: MatrixSeries[]
  totalGroups: number
  truncated: boolean
  totalSeries: number
  seriesTruncated: boolean
}

export const DEFAULT_SERIES_LIMIT = 8

export function computeMetric(
  rows: DatasetRow[],
  aggregation: Aggregation,
  field?: DatasetColumn,
): number {
  if (aggregation === 'count') return rows.length
  if (!field) return 0

  if (aggregation === 'distinctCount') {
    const seen = new Set<string>()
    for (const row of rows) {
      const value = row[field.id]
      if (isBlank(value)) continue
      seen.add(distinctKey(value))
    }
    return seen.size
  }

  const numbers: number[] = []
  for (const row of rows) {
    const parsed = toNumber(row[field.id])
    if (parsed !== null) numbers.push(parsed)
  }
  if (numbers.length === 0) return 0

  // Spreading numbers into Math.min/max overflows the call stack past ~125k rows.
  switch (aggregation) {
    case 'sum':
      return numbers.reduce((total, value) => total + value, 0)
    case 'average':
      return numbers.reduce((total, value) => total + value, 0) / numbers.length
    case 'min':
      return numbers.reduce((lowest, value) => (value < lowest ? value : lowest), numbers[0])
    case 'max':
      return numbers.reduce((highest, value) => (value > highest ? value : highest), numbers[0])
    default:
      return 0
  }
}

export function computeKpiMetric(
  rows: DatasetRow[],
  metric: KpiMetric,
  field?: DatasetColumn,
  secondaryField?: DatasetColumn,
): number {
  if (metric === 'margin') {
    return computeMetric(rows, 'sum', field) - computeMetric(rows, 'sum', secondaryField)
  }
  if (metric === 'rate') {
    const denominator = computeMetric(rows, 'sum', secondaryField)
    return denominator === 0 ? 0 : computeMetric(rows, 'sum', field) / denominator
  }
  return computeMetric(rows, metric, field)
}

interface RowGroup {
  key: string
  label: string
  rows: DatasetRow[]
}

function groupRows(rows: DatasetRow[], field: DatasetColumn, dateGroup: DateGroup): RowGroup[] {
  const groups = new Map<string, RowGroup>()

  for (const row of rows) {
    const rawValue = row[field.id]
    let key: string
    let date: Date | null = null

    if (field.type === 'date') {
      date = toDate(rawValue)
      if (!date) continue
      key = getDateBucket(date, dateGroup)
    } else {
      key = getCategoryLabel(rawValue)
    }

    const group = groups.get(key)
    if (group) {
      group.rows.push(row)
    } else {
      groups.set(key, {
        key,
        label: date ? formatDateForGroup(date, dateGroup) : key,
        rows: [row],
      })
    }
  }

  return Array.from(groups.values())
}

function orderGroups<T extends { key: string; value: number }>(
  items: T[],
  isDateSeries: boolean,
  sort: 'ascending' | 'descending' | 'none',
): T[] {
  if (isDateSeries) {
    return items.sort((a, b) =>
      sort === 'descending' ? b.key.localeCompare(a.key) : a.key.localeCompare(b.key),
    )
  }
  if (sort !== 'none') {
    items.sort((a, b) => (sort === 'descending' ? b.value - a.value : a.value - b.value))
  }
  return items
}

export function aggregateSeries(
  rows: DatasetRow[],
  options: AggregateSeriesOptions,
): AggregateSeriesResult {
  const {
    categoryField,
    valueField,
    aggregation,
    dateGroup,
    sort,
    limit,
    secondaryValueField,
    secondaryAggregation = 'sum',
  } = options

  let points: AggregatedPoint[] = groupRows(rows, categoryField, dateGroup).map((group) => {
    const point: AggregatedPoint = {
      key: group.key,
      label: group.label,
      value: computeMetric(group.rows, aggregation, valueField),
    }
    if (secondaryValueField) {
      point.secondaryValue = computeMetric(group.rows, secondaryAggregation, secondaryValueField)
    }
    return point
  })

  const totalGroups = points.length
  const isDateSeries = categoryField.type === 'date'
  points = orderGroups(points, isDateSeries, sort)

  if (options.comparisonType === 'target') {
    points = points.map((point) => ({
      ...point,
      ...calculateComparison(point, undefined, options),
    }))
  } else if (options.comparisonType === 'period') {
    // Compare chronologically even when the visible chart is sorted newest-first.
    const chronological = [...points].sort((a, b) => a.key.localeCompare(b.key))
    const previousByKey = new Map<string, number>()
    chronological.forEach((point, index) => {
      if (index > 0) previousByKey.set(point.key, chronological[index - 1].value)
    })
    points = points.map((point) => ({
      ...point,
      ...calculateComparison(point, previousByKey.get(point.key), options),
    }))
  }

  let truncated = false
  if (!isDateSeries && limit && limit > 0 && points.length > limit) {
    points = points.slice(0, limit)
    truncated = true
  }

  return { points, totalGroups, truncated }
}

export function aggregateMatrix(
  rows: DatasetRow[],
  options: AggregateMatrixOptions,
): AggregateMatrixResult {
  const {
    categoryField,
    seriesField,
    valueField,
    aggregation,
    dateGroup,
    sort,
    limit,
    seriesLimit = DEFAULT_SERIES_LIMIT,
  } = options

  const seriesGroups = orderGroups(
    groupRows(rows, seriesField, dateGroup).map((group) => ({
      key: group.key,
      label: group.label,
      value: computeMetric(group.rows, aggregation, valueField),
    })),
    seriesField.type === 'date',
    'descending',
  )
  const totalSeries = seriesGroups.length
  const series = seriesGroups.slice(0, seriesLimit).map(({ key, label }) => ({ key, label }))

  let matrixRows = groupRows(rows, categoryField, dateGroup).map((group) => {
    const values: Record<string, number> = {}
    for (const cell of groupRows(group.rows, seriesField, dateGroup)) {
      values[cell.key] = computeMetric(cell.rows, aggregation, valueField)
    }
    return {
      key: group.key,
      label: group.label,
      total: computeMetric(group.rows, aggregation, valueField),
      values,
      value: 0,
    }
  })
  for (const row of matrixRows) row.value = row.total

  const totalGroups = matrixRows.length
  const isDateSeries = categoryField.type === 'date'
  matrixRows = orderGroups(matrixRows, isDateSeries, sort)

  let truncated = false
  if (!isDateSeries && limit && limit > 0 && matrixRows.length > limit) {
    matrixRows = matrixRows.slice(0, limit)
    truncated = true
  }

  return {
    rows: matrixRows.map(({ key, label, total, values }) => ({ key, label, total, values })),
    series,
    totalGroups,
    truncated,
    totalSeries,
    seriesTruncated: totalSeries > series.length,
  }
}

export interface HistogramOptions {
  field: DatasetColumn
  binCount: number
  aggregation: Aggregation
  valueField?: DatasetColumn
}

export function aggregateHistogram(
  rows: DatasetRow[],
  options: HistogramOptions,
): AggregateSeriesResult {
  const { field, aggregation, valueField } = options
  const entries: Array<{ value: number; row: DatasetRow }> = []
  for (const row of rows) {
    const value = toNumber(row[field.id])
    if (value !== null) entries.push({ value, row })
  }
  if (entries.length === 0) return { points: [], totalGroups: 0, truncated: false }

  let min = entries[0].value
  let max = entries[0].value
  for (const { value } of entries) {
    if (value < min) min = value
    if (value > max) max = value
  }

  const binCount = max === min ? 1 : Math.max(1, Math.min(50, Math.trunc(options.binCount)))
  const width = (max - min) / binCount || 1
  const bins: DatasetRow[][] = Array.from({ length: binCount }, () => [])
  for (const { value, row } of entries) {
    const index = Math.min(binCount - 1, Math.floor((value - min) / width))
    bins[index].push(row)
  }

  const points = bins.map((binRows, index) => {
    const from = min + index * width
    const to = index === binCount - 1 ? max : from + width
    return {
      key: String(index).padStart(3, '0'),
      label: binCount === 1 ? formatCompactNumber(min) : `${formatCompactNumber(from)}–${formatCompactNumber(to)}`,
      value: computeMetric(binRows, aggregation, valueField),
    }
  })

  return { points, totalGroups: points.length, truncated: false }
}

const NUMERIC_AGGREGATIONS: Aggregation[] = ['sum', 'average', 'min', 'max']

export function requiresNumericColumn(aggregation: Aggregation): boolean {
  return NUMERIC_AGGREGATIONS.includes(aggregation)
}

export function requiresTargetColumn(aggregation: Aggregation): boolean {
  return requiresNumericColumn(aggregation) || aggregation === 'distinctCount'
}

export function getAggregationLabel(aggregation: Aggregation): string {
  switch (aggregation) {
    case 'count':
      return 'Jumlah data'
    case 'sum':
      return 'Total'
    case 'average':
      return 'Rata-rata'
    case 'min':
      return 'Nilai minimum'
    case 'max':
      return 'Nilai maksimum'
    case 'distinctCount':
      return 'Nilai unik'
    default:
      return aggregation
  }
}

export function getRowCountScopeLabel(rowCount: number, totalRowCount: number): string {
  return rowCount === totalRowCount ? 'semua baris' : `${rowCount} dari ${totalRowCount} baris`
}
