import type { DatasetColumn } from '@/domain/dataset.types'
import type { ChartWidgetConfig } from '@/domain/dashboard.types'
import type { ActiveFilterState, ChartFilterSelection } from '@/domain/filter.types'
import { getDateBucketRange } from '@/services/filter.service'

export function isChartKeySelected(
  field: DatasetColumn,
  key: string,
  filterState: ActiveFilterState,
  dateGroup: ChartWidgetConfig['dateGroup'],
): boolean {
  if (field.type !== 'date') return filterState.categoryValues[field.id]?.includes(key) ?? false
  const range = filterState.dateRanges[field.id]
  const bucket = getDateBucketRange(key, dateGroup)
  return Boolean(range && bucket && (range.start || range.end)
    && (!range.start || bucket.end >= range.start)
    && (!range.end || bucket.start <= range.end))
}

export function chartFilterSelection(
  field: DatasetColumn,
  key: string,
  dateGroup: ChartWidgetConfig['dateGroup'],
): ChartFilterSelection {
  return { fieldId: field.id, key, dateGroup }
}