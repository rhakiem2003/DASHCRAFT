import type {
  AggregatedPoint,
  AggregateMatrixResult,
} from '@/services/aggregation.service'

export interface ChartViewProps {
  points: AggregatedPoint[]
  valueLabel: string
  totalGroups: number
  truncated: boolean
  onSelectKey?: (key: string) => void
  selectedKeys?: string[]
}

export interface ChartTableProps extends ChartViewProps {
  categoryLabel: string
}

export interface TwoMeasureViewProps extends ChartViewProps {
  secondaryLabel: string
}

export interface MatrixViewProps {
  matrix: AggregateMatrixResult
  valueLabel: string
  categoryLabel: string
  seriesLabel: string
  onSelectKey?: (key: string, seriesLabel?: string) => void
  onSelectSeries?: (seriesLabel: string) => void
  selectedKeys?: string[]
  selectedSeries?: string[]
}

export type SeriesChartKind = 'column' | 'bar' | 'line' | 'area'
