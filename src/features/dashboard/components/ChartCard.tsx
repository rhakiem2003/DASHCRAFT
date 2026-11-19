import type { CSSProperties } from 'react'
import type { DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { ChartLayoutSize, ChartWidgetConfig } from '@/domain/dashboard.types'
import type { ActiveFilterState, ChartFilterSelection } from '@/domain/filter.types'
import { Pencil } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { CHART_TYPE_LABELS } from '@/services/chart-advisor.service'
import { makeWidgetCardStyle } from '@/services/dashboard-theme.service'
import { chartCanStack, chartUsesSeries } from '@/services/widget-validation'
import { ChartRenderer } from '@/features/dashboard/charts/ChartRenderer'
import { ChartFilterSubmenu } from './ChartFilterSubmenu'
import { ChartSizeMenu } from './ChartSizeMenu'
import { WidgetMenu } from './WidgetMenu'

function seriesNote(widget: ChartWidgetConfig): string {
  if (widget.chartType === 'heatmap' || !chartUsesSeries(widget.chartType)) return ''
  if (!widget.seriesFieldId) return ''
  return widget.stackMode === 'stacked' && chartCanStack(widget.chartType)
    ? ' · bertumpuk'
    : ' · per seri'
}

export function ChartCard({
  widget,
  rows,
  columns,
  filterState,
  onFilterSelect,
  selected,
  onEdit,
  onCode,
  onResize,
  onDuplicate,
  onMoveUp,
  onMoveDown,
  onDelete,
  canMoveUp,
  canMoveDown,
  style,
}: {
  widget: ChartWidgetConfig
  rows: DatasetRow[]
  columns: DatasetColumn[]
  filterState: ActiveFilterState
  onFilterSelect: (selection: ChartFilterSelection[]) => void
  selected: boolean
  onEdit: () => void
  onCode?: () => void
  onResize: (size: ChartLayoutSize) => void
  onDuplicate: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onDelete: () => void
  canMoveUp: boolean
  canMoveDown: boolean
  style?: CSSProperties
}) {
  return (
    <Card
      data-widget-id={widget.id}
      data-chart-size={widget.layoutSize ?? 'medium'}
      aria-label={widget.title}
      style={{ ...makeWidgetCardStyle(widget.cardStyle), ...style }}
      className={cn(
        'min-w-0 gap-0 overflow-hidden py-0 transition-shadow hover:shadow-sm',
        selected && 'border-brand/60 ring-2 ring-brand/20',
      )}
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <button type="button" onClick={onEdit} aria-label={`Edit ${widget.title}`} className="group min-w-0 rounded text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="flex items-center gap-2 text-sm font-semibold text-primary"><span className="truncate">{widget.title}</span><Pencil className="size-3 shrink-0 text-muted-foreground group-hover:text-brand" /></span>
          <span className="block text-[11px] text-muted-foreground">
            {CHART_TYPE_LABELS[widget.chartType]}
            {seriesNote(widget)}
          </span>
        </button>
        <div className="flex shrink-0 items-center" onClick={(event) => event.stopPropagation()}>
          <ChartSizeMenu value={widget.layoutSize ?? 'medium'} onChange={onResize} />
          <WidgetMenu
            onEdit={onEdit}
            onCode={onCode}
            filterSection={
              <ChartFilterSubmenu
                config={widget}
                columns={columns}
                rows={rows}
                filterState={filterState}
                onFilterSelect={onFilterSelect}
              />
            }
            onDuplicate={onDuplicate}
            onMoveUp={onMoveUp}
            onMoveDown={onMoveDown}
            onDelete={onDelete}
            canMoveUp={canMoveUp}
            canMoveDown={canMoveDown}
          />
        </div>
      </div>

      <div className="chart-body flex min-h-0 flex-1 flex-col">
        <ChartRenderer config={widget} columns={columns} rows={rows} filterState={filterState} onFilterSelect={onFilterSelect} />
      </div>

      {widget.description ? (
        <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">
          {widget.description}
        </p>
      ) : null}
    </Card>
  )
}
