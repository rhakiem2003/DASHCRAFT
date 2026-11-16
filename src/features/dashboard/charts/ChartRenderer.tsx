import { useMemo } from 'react'
import { TriangleAlert } from 'lucide-react'
import type { Aggregation, DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { ChartWidgetConfig } from '@/domain/dashboard.types'
import {
  aggregateHistogram,
  aggregateMatrix,
  aggregateSeries,
  getAggregationLabel,
} from '@/services/aggregation.service'
import {
  chartCanStack,
  chartUsesSecondaryValue,
  chartUsesSeries,
  findDatasetColumn,
  validateChartConfig,
} from '@/services/widget-validation'
import { AreaChartView } from './AreaChartView'
import { BarChartView } from './BarChartView'
import { ChartTable } from './ChartTable'
import { ColumnChartView } from './ColumnChartView'
import { ComboChartView } from './ComboChartView'
import { DonutChartView } from './DonutChartView'
import { HeatmapView } from './HeatmapView'
import { LineChartView } from './LineChartView'
import { ScatterChartView } from './ScatterChartView'
import { SeriesChartView } from './SeriesChartView'

function metricLabel(aggregation: Aggregation, field?: DatasetColumn): string {
  return `${getAggregationLabel(aggregation)}${field ? ` ${field.displayName}` : ''}`
}

function EmptyData() {
  return (
    <div className="flex min-h-[280px] items-center justify-center px-6 text-center text-sm text-muted-foreground">
      Tidak ada data untuk filter yang aktif.
    </div>
  )
}

export function ChartRenderer({
  config,
  columns,
  rows,
}: {
  config: ChartWidgetConfig
  columns: DatasetColumn[]
  rows: DatasetRow[]
}) {
  const categoryField = findDatasetColumn(columns, config.categoryFieldId)
  const valueField = findDatasetColumn(columns, config.valueFieldId)
  const seriesField = chartUsesSeries(config.chartType)
    ? findDatasetColumn(columns, config.seriesFieldId)
    : undefined
  const secondaryField = chartUsesSecondaryValue(config.chartType)
    ? findDatasetColumn(columns, config.secondaryValueFieldId)
    : undefined
  const secondaryAggregation = config.secondaryAggregation ?? 'sum'
  const problems = validateChartConfig(config, columns)
  const isInvalid = problems.length > 0

  const result = useMemo(() => {
    if (isInvalid || !categoryField) return null
    const base = {
      categoryField,
      valueField,
      aggregation: config.aggregation,
      dateGroup: config.dateGroup,
      sort: config.sort,
      limit: config.limit,
    }
    if (config.chartType === 'histogram') {
      return {
        kind: 'series' as const,
        series: aggregateHistogram(rows, {
          field: categoryField,
          binCount: config.limit,
          aggregation: config.aggregation,
          valueField,
        }),
      }
    }
    if (seriesField) {
      return { kind: 'matrix' as const, matrix: aggregateMatrix(rows, { ...base, seriesField }) }
    }
    return {
      kind: 'series' as const,
      series: aggregateSeries(rows, {
        ...base,
        secondaryValueField: secondaryField,
        secondaryAggregation,
      }),
    }
  }, [
    rows,
    categoryField,
    valueField,
    seriesField,
    secondaryField,
    secondaryAggregation,
    config.chartType,
    config.aggregation,
    config.dateGroup,
    config.sort,
    config.limit,
    isInvalid,
  ])

  if (isInvalid) {
    return (
      <div className="flex min-h-[280px] flex-col items-center justify-center gap-2 px-6 text-center">
        <TriangleAlert className="size-5 text-warning" />
        <p className="text-sm font-medium">Konfigurasi grafik belum lengkap</p>
        <p className="max-w-sm text-xs text-muted-foreground">{problems[0]}</p>
      </div>
    )
  }

  if (!result) return <EmptyData />

  const valueLabel = metricLabel(config.aggregation, valueField)
  const categoryLabel = categoryField?.displayName ?? 'Kategori'

  if (result.kind === 'matrix') {
    const { matrix } = result
    if (matrix.rows.length === 0) return <EmptyData />
    const matrixProps = {
      matrix,
      valueLabel,
      categoryLabel,
      seriesLabel: seriesField?.displayName ?? 'Seri',
    }
    if (config.chartType === 'heatmap') return <HeatmapView {...matrixProps} />
    return (
      <SeriesChartView
        {...matrixProps}
        kind={config.chartType as 'column' | 'bar' | 'line' | 'area'}
        stacked={config.stackMode === 'stacked' && chartCanStack(config.chartType)}
      />
    )
  }

  const { series } = result
  if (series.points.length === 0) return <EmptyData />

  const viewProps = {
    points: series.points,
    valueLabel,
    totalGroups: series.totalGroups,
    truncated: series.truncated,
  }
  const secondaryLabel = metricLabel(secondaryAggregation, secondaryField)

  switch (config.chartType) {
    case 'table':
      return <ChartTable {...viewProps} categoryLabel={categoryLabel} />
    case 'pie':
      return <DonutChartView {...viewProps} />
    case 'bar':
      return <BarChartView {...viewProps} />
    case 'column':
      return <ColumnChartView {...viewProps} />
    case 'histogram':
      return <ColumnChartView {...viewProps} gapless />
    case 'area':
      return <AreaChartView {...viewProps} />
    case 'line':
      return <LineChartView {...viewProps} />
    case 'combo':
      return <ComboChartView {...viewProps} secondaryLabel={secondaryLabel} />
    case 'scatter':
      return <ScatterChartView {...viewProps} secondaryLabel={secondaryLabel} />
    case 'heatmap':
      return <EmptyData />
  }
}
