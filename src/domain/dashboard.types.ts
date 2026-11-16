import type { Aggregation, ChartType, DateGroup } from './dataset.types'
import type { DashboardFilterConfig } from './filter.types'

export interface BaseWidgetConfig {
  id: string
  title: string
  visible: boolean
  order: number
  description?: string
}

export type NumberFormat = 'default' | 'integer' | 'decimal' | 'compact'

export interface KpiWidgetConfig extends BaseWidgetConfig {
  kind: 'kpi'
  metric: Aggregation
  fieldId?: string
  numberFormat: NumberFormat
}

export type ChartSort = 'ascending' | 'descending' | 'none'
export type StackMode = 'clustered' | 'stacked'

export interface ChartSpec {
  chartType: ChartType
  categoryFieldId?: string
  valueFieldId?: string
  aggregation: Aggregation
  dateGroup: DateGroup
  sort: ChartSort
  limit: number
  seriesFieldId?: string
  stackMode?: StackMode
  secondaryValueFieldId?: string
  secondaryAggregation?: Aggregation
}

export interface ChartWidgetConfig extends BaseWidgetConfig, ChartSpec {
  kind: 'chart'
}

export type DashboardWidget = KpiWidgetConfig | ChartWidgetConfig

export interface Dashboard {
  id: string
  name: string
  datasetId: string
  createdAt: string
  updatedAt: string
  widgets: DashboardWidget[]
  filters: DashboardFilterConfig[]
}

export interface ChartRecommendation extends ChartSpec {
  title: string
  reason: string
}

export interface KpiRecommendation {
  title: string
  reason: string
  metric: Aggregation
  fieldId?: string
  numberFormat: NumberFormat
}

export interface DashboardRecommendation {
  kpis: KpiRecommendation[]
  charts: ChartRecommendation[]
  note?: string
}
