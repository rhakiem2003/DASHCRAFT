import { useMemo } from 'react'
import { ListFilter } from 'lucide-react'
import type { DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { ChartWidgetConfig } from '@/domain/dashboard.types'
import type { ActiveFilterState, ChartFilterSelection } from '@/domain/filter.types'
import { aggregateMatrix, aggregateSeries } from '@/services/aggregation.service'
import {
  chartUsesSeries,
  findDatasetColumn,
  validateChartConfig,
} from '@/services/widget-validation'
import {
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@/components/ui/dropdown-menu'
import { chartFilterSelection, isChartKeySelected } from '../charts/chart-filter'

function FilterChipGroup({
  field,
  label,
  options,
  filterState,
  dateGroup,
  onFilterSelect,
}: {
  field: DatasetColumn
  label: string
  options: Array<{ key: string; label: string }>
  filterState: ActiveFilterState
  dateGroup: ChartWidgetConfig['dateGroup']
  onFilterSelect: (selection: ChartFilterSelection[]) => void
}) {
  return (
    <div className="mt-2 first:mt-0">
      <p className="mb-1 text-[11px] font-medium text-muted-foreground">{label}</p>
      <div className="flex flex-wrap gap-1" role="group" aria-label={`Filter grafik ${label}`}>
        {options.map((option) => {
          const selected = isChartKeySelected(field, option.key, filterState, dateGroup)
          return (
            <button
              key={option.key}
              type="button"
              aria-label={`Filter grafik ${label}: ${option.label}`}
              aria-pressed={selected}
              onClick={(event) => {
                event.stopPropagation()
                onFilterSelect([chartFilterSelection(field, option.key, dateGroup)])
              }}
              className="rounded border px-2 py-1 text-xs text-primary outline-none hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-white"
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function ChartFilterSubmenu({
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
  const problems = validateChartConfig(config, columns)

  const groups = useMemo(() => {
    if (problems.length > 0 || !categoryField || config.chartType === 'histogram') return null
    const base = {
      categoryField,
      valueField,
      aggregation: config.aggregation,
      dateGroup: config.dateGroup,
      sort: config.sort,
      limit: config.limit,
    }
    if (seriesField) {
      const matrix = aggregateMatrix(rows, { ...base, seriesField })
      if (matrix.rows.length === 0) return null
      return [
        { field: categoryField, label: categoryField.displayName, options: matrix.rows },
        ...(matrix.series.length > 0
          ? [{ field: seriesField, label: seriesField.displayName, options: matrix.series }]
          : []),
      ]
    }
    const series = aggregateSeries(rows, base)
    if (series.points.length === 0) return null
    return [{ field: categoryField, label: categoryField.displayName, options: series.points }]
  }, [
    problems.length,
    categoryField,
    valueField,
    seriesField,
    rows,
    config.chartType,
    config.aggregation,
    config.dateGroup,
    config.sort,
    config.limit,
  ])

  if (!groups) return null

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <ListFilter className="size-3.5" />
        Filter nilai
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="max-h-72 w-60 overflow-y-auto p-2">
        {groups.map((group) => (
          <FilterChipGroup
            key={group.field.id}
            field={group.field}
            label={group.label}
            options={group.options}
            filterState={filterState}
            dateGroup={config.dateGroup}
            onFilterSelect={onFilterSelect}
          />
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}