import { useMemo } from 'react'
import { TriangleAlert } from 'lucide-react'
import type { Aggregation, DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { ChartWidgetConfig } from '@/domain/dashboard.types'
import type { ActiveFilterState, ChartFilterSelection } from '@/domain/filter.types'
import { chartFilterSelection, isChartKeySelected } from './chart-filter'
import { formatNumber } from '@/lib/formatters'
import { getCategoryLabel } from '@/lib/value-utils'
import {
  aggregateHistogram,
  aggregateMatrix,
  aggregateSeries,
  computeMetric,
  getAggregationLabel,
} from '@/services/aggregation.service'
import {
  chartCanColorCategories,
  chartCanStack,
  chartUsesSecondaryValue,
  chartUsesSeries,
  defaultColorMode,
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
    <div className="chart-placeholder flex min-h-[280px] items-center justify-center px-6 text-center text-sm text-muted-foreground">
      Tidak ada data untuk filter yang aktif.
    </div>
  )
}

export function ChartRenderer({
  config,
  columns,
  rows,
  filterState,
  onFilterSelect,
}: {
  config: ChartWidgetConfig
  columns: DatasetColumn[]
  rows: DatasetRow[]
  filterState: ActiveFilterState
  onFilterSelect: (selection: ChartFilterSelection[]) => void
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
        comparisonType: config.comparisonType,
        comparisonValue: config.comparisonValue,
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
    config.comparisonType,
    config.comparisonValue,
    isInvalid,
  ])

  if (isInvalid) {
    return (
      <div className="chart-placeholder flex min-h-[280px] flex-col items-center justify-center gap-2 px-6 text-center">
        <TriangleAlert className="size-5 text-warning" />
        <p className="text-sm font-medium">Konfigurasi grafik belum lengkap</p>
        <p className="max-w-sm text-xs text-muted-foreground">{problems[0]}</p>
      </div>
    )
  }

  if (!result || !categoryField) return <EmptyData />

  const category = categoryField
  const valueLabel = metricLabel(config.aggregation, valueField)
  const categoryLabel = category.displayName

  function isSelected(field: DatasetColumn, key: string): boolean {
    return isChartKeySelected(field, key, filterState, config.dateGroup)
  }

  function selection(field: DatasetColumn, key: string): ChartFilterSelection {
    return chartFilterSelection(field, key, config.dateGroup)
  }

  function selectCategory(key: string) {
    onFilterSelect([selection(category, key)])
  }

  if (result.kind === 'matrix') {
    const { matrix } = result
    if (matrix.rows.length === 0 || !seriesField) return <EmptyData />
    const seriesColumn = seriesField
    const selectedKeys = matrix.rows.filter((row) => isSelected(category, row.key)).map((row) => row.key)
    const selectedSeriesKeys = matrix.series.filter((item) => isSelected(seriesColumn, item.key)).map((item) => item.key)
    const selectedSeries = matrix.series.filter((item) => selectedSeriesKeys.includes(item.key)).map((item) => item.label)

    function selectSeries(label: string) {
      const item = matrix.series.find((candidate) => candidate.label === label)
      if (item) onFilterSelect([selection(seriesColumn, item.key)])
    }

    function selectCell(key: string, seriesLabel?: string) {
      const selections = [selection(category, key)]
      const item = matrix.series.find((candidate) => candidate.label === seriesLabel)
      if (item) selections.push(selection(seriesColumn, item.key))
      onFilterSelect(selections)
    }

    const matrixProps = {
      matrix,
      valueLabel,
      categoryLabel,
      seriesLabel: seriesColumn.displayName,
      onSelectKey: selectCell,
      onSelectSeries: selectSeries,
      selectedKeys,
      selectedSeries,
    }
    return (
      <>
        {config.chartType === 'heatmap' ? <HeatmapView {...matrixProps} /> : (
          <SeriesChartView
            {...matrixProps}
            kind={config.chartType as 'column' | 'bar' | 'line' | 'area'}
            stacked={config.stackMode === 'stacked' && chartCanStack(config.chartType)}
          />
        )}
        {config.comparisonType === 'category' ? (
          <div className="border-t px-4 py-2 text-[11px] text-muted-foreground">
            Perbandingan kategori berdasarkan <span className="font-medium text-foreground">{seriesColumn.displayName}</span>.
            Setiap seri mewakili satu nilai kategori.
          </div>
        ) : null}
      </>
    )
  }

  const { series } = result
  if (series.points.length === 0) return <EmptyData />

  const interactive = config.chartType !== 'histogram'
  const colorByCategory = chartCanColorCategories(config.chartType)
    && (config.colorMode ?? defaultColorMode(config.chartType, category.type)) === 'category'
  const selectedKeys = interactive
    ? series.points.filter((point) => isSelected(category, point.key)).map((point) => point.key)
    : []
  const viewProps = {
    points: series.points,
    valueLabel,
    totalGroups: series.totalGroups,
    truncated: series.truncated,
    onSelectKey: interactive ? selectCategory : undefined,
    selectedKeys,
  }
  const secondaryLabel = metricLabel(secondaryAggregation, secondaryField)
  const comparisonPoints = result.kind === 'series' ? result.series.points : []

  function comparisonSummary() {
    if (config.comparisonType === 'period') {
      const latest = [...comparisonPoints]
        .filter((point) => point.delta !== undefined)
        .sort((a, b) => b.key.localeCompare(a.key))[0]
      if (!latest || latest.delta === undefined) return null
      const tone = latest.delta > 0 ? 'text-emerald-600' : latest.delta < 0 ? 'text-rose-600' : 'text-muted-foreground'
      return (
        <div className="border-t px-4 py-2">
          <p className="text-[11px] text-muted-foreground">Perubahan periode terakhir · {latest.label}</p>
          <p className={`mt-0.5 text-xs font-semibold tabular-nums ${tone}`}>
            Δ {latest.delta > 0 ? '+' : ''}{formatNumber(latest.delta)}
            {latest.deltaPct === undefined ? '' : ` · ${formatNumber(latest.deltaPct, 'percent')}`}
          </p>
        </div>
      )
    }

    if (config.comparisonType === 'target' && config.comparisonValue !== undefined) {
      const current = computeMetric(rows, config.aggregation, valueField)
      const delta = current - config.comparisonValue
      const deltaPct = config.comparisonValue === 0 ? undefined : delta / Math.abs(config.comparisonValue)
      const tone = delta >= 0 ? 'text-emerald-600' : 'text-rose-600'
      return (
        <div className="border-t px-4 py-2">
          <p className="text-[11px] text-muted-foreground">
            Total {formatNumber(current)} · Target {formatNumber(config.comparisonValue)}
          </p>
          <p className={`mt-0.5 text-xs font-semibold tabular-nums ${tone}`}>
            Δ {delta > 0 ? '+' : ''}{formatNumber(delta)}
            {deltaPct === undefined ? '' : ` · ${formatNumber(deltaPct, 'percent')}`}
          </p>
        </div>
      )
    }

    if (config.comparisonType === 'segment') {
      const segmentField = findDatasetColumn(columns, config.comparisonFieldId)
      if (!segmentField || !config.comparisonValueA || !config.comparisonValueB) return null
      const rowsA = rows.filter((row) => getCategoryLabel(row[segmentField.id]) === config.comparisonValueA)
      const rowsB = rows.filter((row) => getCategoryLabel(row[segmentField.id]) === config.comparisonValueB)
      const valueA = computeMetric(rowsA, config.aggregation, valueField)
      const valueB = computeMetric(rowsB, config.aggregation, valueField)
      const delta = valueA - valueB
      const deltaPct = valueB === 0 ? undefined : delta / Math.abs(valueB)
      const tone = delta > 0 ? 'text-emerald-600' : delta < 0 ? 'text-rose-600' : 'text-muted-foreground'
      return (
        <div className="border-t px-4 py-2">
          <p className="text-[11px] text-muted-foreground">
            {config.comparisonValueA}: {formatNumber(valueA)} · {config.comparisonValueB}: {formatNumber(valueB)}
          </p>
          <p className={`mt-0.5 text-xs font-semibold tabular-nums ${tone}`}>
            Δ A−B {delta > 0 ? '+' : ''}{formatNumber(delta)}
            {deltaPct === undefined ? '' : ` · ${formatNumber(deltaPct, 'percent')}`}
          </p>
        </div>
      )
    }

    return null
  }

  function renderView() {
    switch (config.chartType) {
      case 'table': return <ChartTable {...viewProps} categoryLabel={categoryLabel} />
      case 'pie': return <DonutChartView {...viewProps} />
      case 'bar': return <BarChartView {...viewProps} colorByCategory={colorByCategory} />
      case 'column': return <ColumnChartView {...viewProps} colorByCategory={colorByCategory} />
      case 'histogram': return <ColumnChartView {...viewProps} gapless />
      case 'area': return <AreaChartView {...viewProps} />
      case 'line': return <LineChartView {...viewProps} />
      case 'combo': return <ComboChartView {...viewProps} secondaryLabel={secondaryLabel} />
      case 'scatter': return <ScatterChartView {...viewProps} secondaryLabel={secondaryLabel} />
      case 'heatmap': return <EmptyData />
    }
  }

  return (
    <div className="flex flex-1 min-h-0 w-full flex-col overflow-hidden">
      <div className="flex-1 min-h-0 w-full overflow-hidden">
        {renderView()}
      </div>
      {comparisonSummary()}
    </div>
  )
}
