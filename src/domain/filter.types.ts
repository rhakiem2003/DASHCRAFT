import type { DateGroup } from '@/domain/dataset.types'

export type TimelineLevel = 'month' | 'quarter' | 'year'

export interface TimelinePeriod {
  key: string
  label: string
  start: string
  end: string
}

export interface ChartFilterSelection {
  fieldId: string
  key: string
  dateGroup?: DateGroup
}

export interface DashboardFilterConfig {
  id: string
  fieldId: string
  kind: 'category' | 'dateRange'
  label: string
}

export interface ActiveFilterState {
  categoryValues: Record<string, string[]>
  dateRanges: Record<string, { start?: string; end?: string }>
}

export const EMPTY_FILTER_STATE: ActiveFilterState = {
  categoryValues: {},
  dateRanges: {},
}
