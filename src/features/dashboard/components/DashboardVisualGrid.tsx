import { useLayoutEffect, useMemo, useRef, useState, forwardRef } from 'react'
import type { DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { BentoPresetId, BentoSpan, ChartLayoutSize, ChartWidgetConfig, DashboardWidget, KpiWidgetConfig } from '@/domain/dashboard.types'
import type { ActiveFilterState, ChartFilterSelection } from '@/domain/filter.types'
import { composeFlowLayout } from '@/services/flow-layout.service'
import { BentoGrid } from './BentoGrid'
import { FreeformCanvas } from './FreeformCanvas'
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
  onEdit: (widgetId: string) => void
  onCode: (widgetId: string) => void
  onResize: (widget: ChartWidgetConfig, size: ChartLayoutSize) => void
  onDuplicate: (widgetId: string) => void
  onMove: (widgetId: string, direction: 'up' | 'down') => void
  onDelete: (widget: DashboardWidget) => void
  onUpdateWidget?: (widget: DashboardWidget) => void
  layoutMode?: 'flow' | 'bento' | 'freeform'
  orderedWidgets?: DashboardWidget[]
  freeformEditMode?: boolean
  onFreeformEditModeChange?: (editing: boolean) => void
  bentoEditMode?: boolean
  cardEditMode?: boolean
  bentoPreset?: BentoPresetId
  onBentoWidgetsChange?: (widgets: DashboardWidget[]) => void
  onBentoSpanChange?: (widget: DashboardWidget, span: BentoSpan) => void
  onSave: () => Promise<boolean>
  fit?: boolean
  mobileStacked?: boolean
  stacked?: boolean
  compact?: boolean
  showGrid?: boolean
  snapToGrid?: boolean
}

export const DashboardVisualGrid = forwardRef<any, DashboardVisualGridProps>((props, ref) => {
  const {
    kpiWidgets,
    chartWidgets,
    columns,
    rows,
    totalRowCount,
    filterState,
    onFilterSelect,
    selectedWidgetId,
    onSelect,
    onEdit,
    onCode,
    onResize,
    onDuplicate,
    onMove,
    onDelete,
    onUpdateWidget,
    layoutMode = 'flow',
    orderedWidgets = [],
    freeformEditMode = false,
    onFreeformEditModeChange = () => {},
    bentoEditMode = false,
    cardEditMode = false,
    bentoPreset = 'default',
    onBentoWidgetsChange,
    onBentoSpanChange,
    onSave,
    fit = false,
    mobileStacked = false,
    stacked = false,
    compact = false,
    showGrid = true,
    snapToGrid = true,
  } = props
  const flowLayout = useMemo(() => composeFlowLayout(chartWidgets, stacked), [chartWidgets, stacked])

  // Fit-to-screen: bagi tinggi ruang grafik yang terukur ke tiap baris sehingga
  // dashboard pas satu layar tanpa scroll, dengan batas bawah agar tetap terbaca.
  const chartGridRef = useRef<HTMLElement | null>(null)
  const [chartGridHeight, setChartGridHeight] = useState(0)
  const flowFit = fit && layoutMode === 'flow'
  useLayoutEffect(() => {
    const node = chartGridRef.current
    if (!flowFit || !node) return
    const measure = () => setChartGridHeight(node.clientHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [flowFit, chartWidgets.length])

  const flowRowPx = useMemo(() => {
    const rows = flowLayout.rows
    if (!flowFit || chartGridHeight <= 0 || rows <= 0) return compact ? 110 : 150
    const gap = 16 // gap-4 pada .dashboard-chart-grid
    return Math.max(1, (chartGridHeight - gap * (rows - 1)) / rows)
  }, [flowFit, chartGridHeight, flowLayout.rows, compact])

  if (layoutMode === 'freeform' && onBentoWidgetsChange) {
    return (
      <FreeformCanvas
        ref={ref}
        widgets={orderedWidgets}
        isEditing={freeformEditMode}
        onEditingChange={onFreeformEditModeChange}
        columns={columns}
        rows={rows}
        totalRowCount={totalRowCount}
        filterState={filterState}
        onFilterSelect={onFilterSelect}
        selectedWidgetId={selectedWidgetId}
        onSelect={onSelect}
        onEdit={onEdit}
        onCode={onCode}
        onResize={onResize}
        onDuplicate={onDuplicate}
        onMove={onMove}
        onDelete={onDelete}
        onWidgetsChange={onBentoWidgetsChange}
        onSave={onSave}
        fit={fit}
        mobileStacked={mobileStacked}
        showGrid={showGrid}
        snapToGrid={snapToGrid}
      />
    )
  }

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
        onEdit={onEdit}
        onCode={onCode}
        onResize={onResize}
        onDuplicate={onDuplicate}
        onMove={onMove}
        onDelete={onDelete}
        onUpdateWidget={(_id, updated) => onUpdateWidget?.(updated)}
        editMode={bentoEditMode}
        preset={bentoPreset}
        onWidgetsChange={onBentoWidgetsChange}
        onSpanChange={onBentoSpanChange}
        fit={fit}
        stacked={stacked}
        compact={compact}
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
              isEditing={cardEditMode}
              onSelect={() => onSelect(widget.id)}
              onEdit={() => onEdit(widget.id)}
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
          ref={chartGridRef}
          aria-label="Grafik"
          className="dashboard-chart-grid mt-4 grid gap-4"
          style={fit ? {
            gridTemplateColumns: stacked ? 'minmax(0, 1fr)' : 'repeat(12, minmax(0, 1fr))',
            gridTemplateRows: `repeat(${flowLayout.rows}, ${flowFit ? `${flowRowPx}px` : `minmax(${compact ? 110 : 230}px, 1fr)`})`,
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
              isEditing={cardEditMode}
              onEdit={() => onEdit(widget.id)}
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
})
