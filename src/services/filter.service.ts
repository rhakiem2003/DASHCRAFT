import type { DatasetColumn, DatasetRow, DateGroup } from '@/domain/dataset.types'
import type {
  ActiveFilterState,
  ChartFilterSelection,
  DashboardFilterConfig,
  TimelineLevel,
  TimelinePeriod,
} from '@/domain/filter.types'
import { formatDateForGroup } from '@/lib/formatters'
import { getCategoryLabel, toDate } from '@/lib/value-utils'

const MAX_CATEGORY_FILTERS = 2
const MAX_CATEGORY_OPTIONS = 100

const CATEGORY_PRIORITY: Array<[RegExp, number]> = [
  [/(cabang|branch|wilayah|region|area|kota|city|daerah)/i, 30],
  [/(kategori|category|segmen|segment|tipe|type)/i, 20],
  [/(produk|product|item|barang)/i, 10],
  [/(salesperson|sales|petugas|agent|staff)/i, 5],
]

function categoryFilterScore(column: DatasetColumn): number {
  for (const [pattern, score] of CATEGORY_PRIORITY) {
    if (pattern.test(column.displayName)) return score
  }
  return 0
}

function looksLikeIdentifier(name: string): boolean {
  return /(^|\s)(id|no\.?|nomor|kode|code)(\s|$)/i.test(name)
}

export function deriveFilterConfigs(columns: DatasetColumn[]): DashboardFilterConfig[] {
  const filters: DashboardFilterConfig[] = []

  const categoryColumns = columns
    .filter(
      (column) =>
        (column.type === 'text' || column.type === 'boolean') &&
        column.distinctCount >= 2 &&
        column.distinctCount <= 12 &&
        !looksLikeIdentifier(column.displayName),
    )
    .sort((a, b) => categoryFilterScore(b) - categoryFilterScore(a))
    .slice(0, MAX_CATEGORY_FILTERS)

  for (const column of categoryColumns) {
    filters.push({
      id: `filter_${column.id}`,
      fieldId: column.id,
      kind: 'category',
      label: column.displayName,
    })
  }

  const dateColumn = columns.find((column) => column.type === 'date')
  if (dateColumn) {
    filters.push({
      id: `filter_${dateColumn.id}`,
      fieldId: dateColumn.id,
      kind: 'dateRange',
      label: dateColumn.displayName,
    })
  }

  return filters
}

export function getAvailableFilterConfigs(columns: DatasetColumn[]): DashboardFilterConfig[] {
  return columns
    .filter(
      (column) =>
        column.type === 'date' ||
        ((column.type === 'text' || column.type === 'boolean') &&
          column.distinctCount >= 2 &&
          column.distinctCount <= MAX_CATEGORY_OPTIONS &&
          !looksLikeIdentifier(column.displayName.replace(/[_-]+/g, ' ')) &&
          !looksLikeIdentifier(column.originalName.replace(/[_-]+/g, ' '))),
    )
    .map((column) => ({
      id: `filter_${column.id}`,
      fieldId: column.id,
      kind: column.type === 'date' ? 'dateRange' : 'category',
      label: column.displayName,
    }))
}

export function getInteractionFilters(
  configuredFilters: DashboardFilterConfig[],
  columns: DatasetColumn[],
  state: ActiveFilterState,
): DashboardFilterConfig[] {
  const filters = new Map<string, DashboardFilterConfig>()
  const columnsById = new Map(columns.map((column) => [column.id, column]))
  for (const filter of configuredFilters) {
    if (columnsById.has(filter.fieldId) && !filters.has(filter.fieldId)) {
      filters.set(filter.fieldId, filter)
    }
  }
  const activeFieldIds = [
    ...Object.keys(state.categoryValues).filter((fieldId) => state.categoryValues[fieldId].length > 0),
    ...Object.keys(state.dateRanges).filter((fieldId) => {
      const range = state.dateRanges[fieldId]
      return range.start || range.end
    }),
  ]
  for (const fieldId of activeFieldIds) {
    const column = columnsById.get(fieldId)
    if (!column || filters.has(fieldId)) continue
    filters.set(fieldId, {
      id: `filter_${fieldId}`,
      fieldId,
      kind: column.type === 'date' ? 'dateRange' : 'category',
      label: column.displayName,
    })
  }
  return Array.from(filters.values())
}

/** Date inputs use ISO YYYY-MM-DD values, so lexical order matches calendar order. */
export function isValidDateRange(range: { start?: string; end?: string }): boolean {
  return !range.start || !range.end || range.start <= range.end
}

export function withoutFieldFilters(state: ActiveFilterState, fieldIds: string[]): ActiveFilterState {
  const categoryValues = { ...state.categoryValues }
  const dateRanges = { ...state.dateRanges }
  for (const fieldId of fieldIds) {
    delete categoryValues[fieldId]
    delete dateRanges[fieldId]
  }
  return { categoryValues, dateRanges }
}

function localDateKey(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function calendarRange(date: Date, months: number): { start: string; end: string } {
  const start = new Date(date)
  start.setHours(0, 0, 0, 0)
  start.setDate(1)
  const end = new Date(start)
  end.setMonth(start.getMonth() + months, 0)
  return { start: localDateKey(start), end: localDateKey(end) }
}

export function getDateBucketRange(
  key: string,
  group: DateGroup,
): { start: string; end: string } | null {
  let startKey: string
  switch (group) {
    case 'year':
      if (key.length !== 4 || !/^\d{4}$/.test(key)) return null
      startKey = `${key}-01-01`
      break
    case 'month':
      if (key.length !== 7 || !/^\d{4}-\d{2}$/.test(key)) return null
      startKey = `${key}-01`
      break
    case 'day':
      if (key.length !== 10 || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null
      startKey = key
      break
    default:
      return null
  }
  const date = toDate(startKey)
  if (!date) return null
  if (group === 'day') return { start: key, end: key }
  return calendarRange(date, group === 'year' ? 12 : 1)
}

export function getTimelinePeriods(
  rows: DatasetRow[],
  fieldId: string,
  level: TimelineLevel,
): TimelinePeriod[] {
  const periods = new Map<string, TimelinePeriod>()
  for (const row of rows) {
    const date = toDate(row[fieldId])
    if (!date) continue
    const year = String(date.getFullYear()).padStart(4, '0')
    const quarter = Math.floor(date.getMonth() / 3) + 1
    const key = level === 'year'
      ? year
      : level === 'quarter'
        ? `${year}-Q${quarter}`
        : localDateKey(date).slice(0, 7)
    if (periods.has(key)) continue

    const start = new Date(date)
    start.setDate(1)
    if (level === 'year') start.setMonth(0)
    else if (level === 'quarter') start.setMonth((quarter - 1) * 3)
    const range = calendarRange(start, level === 'year' ? 12 : level === 'quarter' ? 3 : 1)
    const label = level === 'year'
      ? year
      : level === 'quarter'
        ? `Q${quarter} ${year}`
        : formatDateForGroup(start, 'month')
    periods.set(key, { key, label, ...range })
  }
  return Array.from(periods.values()).sort((a, b) => a.key.localeCompare(b.key))
}

export function toggleChartFilters(
  state: ActiveFilterState,
  selections: ChartFilterSelection[],
  columns: DatasetColumn[],
): ActiveFilterState {
  const columnsById = new Map(columns.map((column) => [column.id, column]))
  const changes = new Map<
    string,
    | { kind: 'category'; key: string }
    | { kind: 'dateRange'; range: { start: string; end: string } }
  >()
  for (const selection of selections) {
    const column = columnsById.get(selection.fieldId)
    if (!column) continue
    if (column.type === 'date') {
      const range = getDateBucketRange(selection.key, selection.dateGroup ?? 'day')
      if (range) changes.set(column.id, { kind: 'dateRange', range })
    } else {
      changes.set(column.id, { kind: 'category', key: selection.key })
    }
  }
  if (changes.size === 0) return state

  const allMatch = Array.from(changes).every(([fieldId, change]) => {
    if (change.kind === 'category') {
      const values = state.categoryValues[fieldId] ?? []
      return values.length === 1 && values[0] === change.key
    }
    const range = state.dateRanges[fieldId]
    return range?.start === change.range.start && range?.end === change.range.end
  })
  const next = withoutFieldFilters(state, Array.from(changes.keys()))
  if (allMatch) return next
  for (const [fieldId, change] of changes) {
    if (change.kind === 'category') next.categoryValues[fieldId] = [change.key]
    else next.dateRanges[fieldId] = change.range
  }
  return next
}

export function getCategoryOptions(rows: DatasetRow[], fieldId: string): string[] {
  const values = new Set<string>()
  for (const row of rows) {
    values.add(getCategoryLabel(row[fieldId]))
    if (values.size >= MAX_CATEGORY_OPTIONS) break
  }
  return Array.from(values).sort((a, b) => a.localeCompare(b, 'id-ID'))
}

export function applyFilters(
  rows: DatasetRow[],
  filters: DashboardFilterConfig[],
  state: ActiveFilterState,
): DatasetRow[] {
  if (filters.length === 0) return rows

  return rows.filter((row) =>
    filters.every((filter) => {
      if (filter.kind === 'category') {
        const selected = state.categoryValues[filter.fieldId] ?? []
        if (selected.length === 0) return true
        return selected.includes(getCategoryLabel(row[filter.fieldId]))
      }

      const range = state.dateRanges[filter.fieldId]
      if (!range || (!range.start && !range.end)) return true
      const date = toDate(row[filter.fieldId])
      if (!date) return false
      if (range.start) {
        const start = new Date(`${range.start}T00:00:00`)
        if (date.getTime() < start.getTime()) return false
      }
      if (range.end) {
        const end = new Date(`${range.end}T23:59:59.999`)
        if (date.getTime() > end.getTime()) return false
      }
      return true
    }),
  )
}

export function countActiveFilters(state: ActiveFilterState): number {
  let count = 0
  for (const values of Object.values(state.categoryValues)) {
    if (values.length > 0) count += 1
  }
  for (const range of Object.values(state.dateRanges)) {
    if (range.start || range.end) count += 1
  }
  return count
}
