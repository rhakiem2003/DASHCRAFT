import type { Aggregation, ChartType } from '@/domain/dataset.types'
import type { ChartSort, NumberFormat, StackMode } from '@/domain/dashboard.types'
import { CHART_TYPE_LABELS } from '@/services/chart-advisor.service'

export const NO_COLUMN = '__none__'

export const AGGREGATION_OPTIONS: Aggregation[] = [
  'count',
  'sum',
  'average',
  'min',
  'max',
  'distinctCount',
]

const CHART_TYPE_ORDER: ChartType[] = [
  'column',
  'bar',
  'line',
  'area',
  'pie',
  'combo',
  'scatter',
  'heatmap',
  'histogram',
  'table',
]

export const CHART_TYPE_OPTIONS: Array<{ value: ChartType; label: string }> =
  CHART_TYPE_ORDER.map((value) => ({ value, label: CHART_TYPE_LABELS[value] }))

export const STACK_MODE_OPTIONS: Array<{ value: StackMode; label: string }> = [
  { value: 'clustered', label: 'Berdampingan' },
  { value: 'stacked', label: 'Bertumpuk' },
]

export const NUMBER_FORMAT_OPTIONS: Array<{ value: NumberFormat; label: string }> = [
  { value: 'default', label: 'Default (1.234,56)' },
  { value: 'integer', label: 'Bilangan bulat' },
  { value: 'decimal', label: 'Desimal' },
  { value: 'compact', label: 'Ringkas (1,2 rb)' },
  { value: 'percent', label: 'Persentase (0–100%)' },
]

export type { ChartSort }

export const SORT_OPTIONS: Array<{ value: ChartSort; label: string }> = [
  { value: 'descending', label: 'Nilai tertinggi' },
  { value: 'ascending', label: 'Nilai terendah' },
  { value: 'none', label: 'Urutan data' },
]
