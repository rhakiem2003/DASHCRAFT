import { useMemo } from 'react'
import type { DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { BentoPresetId, BentoSpan, ChartLayoutSize, ChartWidgetConfig, DashboardWidget, KpiWidgetConfig } from '@/domain/dashboard.types'
import type { ActiveFilterState, ChartFilterSelection } from '@/domain/filter.types'
import { composeFlowLayout } from '@/services/flow-layout.service'
import { BentoGrid } from './BentoGrid'
import { ChartCard } from './ChartCard'
import { KpiCard } from './KpiCard'

interface DashboardVisualGridProps {
  kpiWidgets: KpiWidgetConfig[]
  chartWidgets: ChartWidgetConfig[]
  columns: DatasetColumn[]
  rows: DatasetRow[]
  totalRowCount: number
  filterState: ActiveFilterState
  onFilterSelect: (selection: ChartFilterSelection[]) => void
  selectedWidgetId: string | null
  onSelect: (widgetId: string) => void
  onCode: (widgetId: string) => void
  onResize: (widget: ChartWidgetConfig, size: ChartLayoutSize) => void
  onDuplicate: (widgetId: string) => void
  onMove: (widgetId: string, direction: 'up' | 'down') => void
  onDelete: (widget: KpiWidgetConfig | ChartWidgetConfig) => void
  layoutMode?: 'flow' | 'bento'
  orderedWidgets?: DashboardWidget[]
  bentoEditMode?: boolean
  bentoPreset?: BentoPresetId
  onBentoWidgetsChange?: (widgets: DashboardWidget[]) => void
  onBentoSpanChange?: (widget: DashboardWidget, span: BentoSpan) => void
  fit?: boolean
  stacked?: boolean
}

export function DashboardVisualGrid({
  kpiWidgets,
  chartWidgets,
  columns,
  rows,
  totalRowCount,
  filterState,
  onFilterSelect,
  selectedWidgetId,
  onSelect,
  onCode,
  onResize,
  onDuplicate,
  onMove,
  onDelete,
  layoutMode = 'flow',
  orderedWidgets = [],
  bentoEditMode = false,
  bentoPreset = 'default',
  onBentoWidgetsChange,
  onBentoSpanChange,
  fit = false,
  stacked = false,
}: DashboardVisualGridProps) {
  const flowLayout = useMemo(() => composeFlowLayout(chartWidgets, stacked), [chartWidgets, stacked])

  if (layoutMode === 'bento' && onBentoWidgetsChange && onBentoSpanChange) {
    return (
      <BentoGrid
        widgets={orderedWidgets.filter((widget) => widget.visible)}
        columns={columns}
        rows={rows}
        totalRowCount={totalRowCount}
        filterState={filterState}
        onFilterSelect={onFilterSelect}
        selectedWidgetId={selectedWidgetId}
        onSelect={onSelect}
        onCode={onCode}
        onResize={onResize}
        onDuplicate={onDuplicate}
        onMove={onMove}
        onDelete={onDelete}
        editMode={bentoEditMode}
        preset={bentoPreset}
        onWidgetsChange={onBentoWidgetsChange}
        onSpanChange={onBentoSpanChange}
        fit={fit}
        stacked={stacked}
      />
    )
  }

  return (
    <>
      {kpiWidgets.length > 0 ? (
        <section aria-label="KPI" className="dashboard-kpi-grid mt-5 grid gap-3">
          {kpiWidgets.map((widget, index) => (
            <KpiCard
              key={widget.id}
              widget={widget}
              rows={rows}
              totalRowCount={totalRowCount}
              columns={columns}
              selected={selectedWidgetId === widget.id}
              onSelect={() => onSelect(widget.id)}
              onEdit={() => onSelect(widget.id)}
              onCode={() => onCode(widget.id)}
              onDuplicate={() => onDuplicate(widget.id)}
              onMoveUp={() => onMove(widget.id, 'up')}
              onMoveDown={() => onMove(widget.id, 'down')}
              onDelete={() => onDelete(widget)}
              canMoveUp={index > 0}
              canMoveDown={index < kpiWidgets.length - 1}
            />
          ))}
        </section>
      ) : null}

      {chartWidgets.length > 0 ? (
        <section
          aria-label="Grafik"
          className="dashboard-chart-grid mt-4 grid gap-4"
          style={fit ? {
            gridTemplateColumns: stacked ? 'minmax(0, 1fr)' : 'repeat(12, minmax(0, 1fr))',
            gridTemplateRows: `repeat(${flowLayout.rows}, minmax(110px, 1fr))`,
          } : undefined}
        >
          {chartWidgets.map((widget, index) => {
            const placement = flowLayout.placements.get(widget.id)
            return (
            <ChartCard
              key={widget.id}
              widget={widget}
              style={fit && placement ? {
                gridColumn: stacked ? '1 / -1' : `${placement.colStart} / span ${placement.w}`,
                gridRow: `${placement.rowStart} / span ${placement.h}`,
              } : undefined}
              rows={rows}
              columns={columns}
              filterState={filterState}
              onFilterSelect={onFilterSelect}
              selected={selectedWidgetId === widget.id}
              onEdit={() => onSelect(widget.id)}
              onCode={() => onCode(widget.id)}
              onResize={(size) => onResize(widget, size)}
              onDuplicate={() => onDuplicate(widget.id)}
              onMoveUp={() => onMove(widget.id, 'up')}
              onMoveDown={() => onMove(widget.id, 'down')}
              onDelete={() => onDelete(widget)}
              canMoveUp={index > 0}
              canMoveDown={index < chartWidgets.length - 1}
            />
            )
          })}
        </section>
      ) : null}
    </>
  )
}
