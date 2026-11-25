import type { Aggregation, ChartType, DateGroup } from './dataset.types'
import type { DashboardFilterConfig } from './filter.types'

export interface WidgetCardStyle {
  /** Card background color (hex). Omitted = follow the dashboard theme. */
  background?: string
  /** Accent color (hex) driving this card's single-color charts and KPI chip. */
  accent?: string
}

/** Bento cell span on the shared 12-column grid. w=columns, h=rows. */
export interface BentoSpan {
  w: number
  h: number
  /** Optional pinned placement (1-based) used by layout presets for the hero card. */
  colStart?: number
  rowStart?: number
}

export type BentoPresetId = 'default' | 'besar-kiri' | 'besar-kanan' | 'besar-atas' | 'kpi-fokus'

export interface DashboardLayout {
  mode: 'bento' | 'freeform'
  preset?: BentoPresetId
  /** True when widget pins come from an intentional apply (BentoBuilder), not legacy data. */
  pinned?: boolean
  /** Id of the saved BentoBuilder layout currently applied (pinned placements). */
  savedLayoutId?: string
}

export interface FreeformPos {
  x: number
  y: number
  w: number
  h: number
}

export interface BaseWidgetConfig {
  id: string
  title: string
  visible: boolean
  order: number
  description?: string
  cardStyle?: WidgetCardStyle
  /** Bento grid span; only used when the dashboard layout mode is 'bento'. */
  span?: BentoSpan
  /** Freeform canvas position; used when the dashboard layout mode is 'freeform'. */
  freeformPos?: FreeformPos
}

export type NumberFormat = 'default' | 'integer' | 'decimal' | 'compact' | 'percent'
export type KpiMetric = Aggregation | 'margin' | 'rate'

export interface KpiWidgetConfig extends BaseWidgetConfig {
  kind: 'kpi'
  metric: KpiMetric
  fieldId?: string
  secondaryFieldId?: string
  numberFormat: NumberFormat
  comparisonType?: ComparisonType
  comparisonValue?: number
  comparisonFieldId?: string
  comparisonValueA?: string
  comparisonValueB?: string
  comparisonDateGroup?: DateGroup
}

export type ChartSort = 'ascending' | 'descending' | 'none'
export type StackMode = 'clustered' | 'stacked'
export type ChartLayoutSize = 'small' | 'medium' | 'large' | 'wide' | 'tall'

export type ComparisonType = 'none' | 'period' | 'category' | 'segment' | 'target'

export type ChartColorMode = 'single' | 'category'

export interface ChartSpec {
  chartType: ChartType
  colorMode?: ChartColorMode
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
  comparisonType?: ComparisonType
  comparisonValue?: number
  comparisonFieldId?: string
  comparisonValueA?: string
  comparisonValueB?: string
}

export interface ChartWidgetConfig extends BaseWidgetConfig, ChartSpec {
  kind: 'chart'
  /** Width and height preset used by the responsive dashboard mosaic. */
  layoutSize?: ChartLayoutSize
}

export interface TextboxWidgetConfig extends BaseWidgetConfig {
  kind: 'textbox'
  content: string
  fontSize?: 'sm' | 'base' | 'lg' | 'xl' | '2xl'
  textAlign?: 'left' | 'center' | 'right'
}

export interface ContainerWidgetConfig extends BaseWidgetConfig {
  kind: 'container'
  label?: string
  borderStyle?: 'solid' | 'dashed' | 'subtle'
  bgColor?: string
}

export type DashboardWidget = KpiWidgetConfig | ChartWidgetConfig | TextboxWidgetConfig | ContainerWidgetConfig

export type DashboardBackground =
  | { kind: 'theme' }
  | { kind: 'solid'; color: string }
  | { kind: 'gradient'; from: string; to: string; angle: number }
  | { kind: 'image'; dataUrl: string }

export interface Dashboard {
  id: string
  name: string
  datasetId: string
  createdAt: string
  updatedAt: string
  widgets: DashboardWidget[]
  filters: DashboardFilterConfig[]
  background?: DashboardBackground
  layout?: DashboardLayout
  /** User-authored overrides for generated insight cards, keyed by stable slide id. */
  insightEdits?: Record<string, string>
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
