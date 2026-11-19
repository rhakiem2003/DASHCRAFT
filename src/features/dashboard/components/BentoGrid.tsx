import { useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { GripVertical } from 'lucide-react'
import type { DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { BentoPresetId, BentoSpan, ChartLayoutSize, ChartWidgetConfig, DashboardWidget, KpiWidgetConfig } from '@/domain/dashboard.types'
import type { ActiveFilterState, ChartFilterSelection } from '@/domain/filter.types'
import { cn } from '@/lib/utils'
import { BENTO_CELL, BENTO_COLUMNS, BENTO_GAP, bentoChartHeight, clampSpan, composeBentoLayout, effectiveSpan, type BentoPlacement } from '@/services/bento.service'
import { ChartCard } from './ChartCard'
import { KpiCard } from './KpiCard'

interface BentoGridProps {
  widgets: DashboardWidget[]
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
  editMode: boolean
  preset: BentoPresetId
  onWidgetsChange: (widgets: DashboardWidget[]) => void
  onSpanChange: (widget: DashboardWidget, span: BentoSpan) => void
  fit?: boolean
  stacked?: boolean
}

interface ResizeSession {
  id: string
  x: number
  y: number
  span: BentoSpan
  cellW: number
  cellH: number
}

export function BentoGrid({
  widgets,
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
  editMode,
  preset,
  onWidgetsChange,
  onSpanChange,
  fit = false,
  stacked = false,
}: BentoGridProps) {
  const gridRef = useRef<HTMLDivElement>(null)
  const resizeRef = useRef<ResizeSession | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)
  const placements = useMemo(() => {
    if (!stacked) return composeBentoLayout(widgets, preset)
    const stackedPlacements = new Map<string, BentoPlacement>()
    widgets.forEach((widget, index) => {
      stackedPlacements.set(widget.id, { w: BENTO_COLUMNS, h: 1, colStart: 1, rowStart: index + 1 })
    })
    return stackedPlacements
  }, [widgets, preset, stacked])
  const rowCount = useMemo(() => {
    let rows = 0
    for (const span of placements.values()) rows = Math.max(rows, span.rowStart + span.h - 1)
    return Math.max(1, rows)
  }, [placements])

  function handleDrop(targetId: string) {
    if (!dragId || dragId === targetId) return
    const from = widgets.findIndex((widget) => widget.id === dragId)
    const to = widgets.findIndex((widget) => widget.id === targetId)
    if (from === -1 || to === -1) return
    const next = [...widgets]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    onWidgetsChange(next)
  }

  function startResize(event: ReactPointerEvent<HTMLButtonElement>, widget: DashboardWidget) {
    event.preventDefault()
    event.stopPropagation()
    const grid = gridRef.current
    if (!grid) return
    const cellW = (grid.getBoundingClientRect().width - (BENTO_COLUMNS - 1) * BENTO_GAP) / BENTO_COLUMNS
    const cellH = fit
      ? (grid.getBoundingClientRect().height - (rowCount - 1) * BENTO_GAP) / rowCount + BENTO_GAP
      : BENTO_CELL + BENTO_GAP
    resizeRef.current = {
      id: widget.id,
      x: event.clientX,
      y: event.clientY,
      span: placements.get(widget.id) ?? effectiveSpan(widget),
      cellW: Math.max(24, cellW),
      cellH: Math.max(24, cellH),
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveResize(event: ReactPointerEvent<HTMLButtonElement>, widget: DashboardWidget) {
    const session = resizeRef.current
    if (!session || session.id !== widget.id) return
    const dw = Math.round((event.clientX - session.x) / session.cellW)
    const dh = Math.round((event.clientY - session.y) / session.cellH)
    const next = clampSpan({ w: session.span.w + dw, h: session.span.h + dh })
    if (next.w !== effectiveSpan(widget).w || next.h !== effectiveSpan(widget).h) {
      onSpanChange(widget, next)
    }
  }

  function endResize(event: ReactPointerEvent<HTMLButtonElement>) {
    resizeRef.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  return (
    <div
      ref={gridRef}
      className={cn('dashboard-bento-grid mt-4 grid', editMode && 'bento-edit-mode')}
      style={{
        gridTemplateColumns: stacked ? 'minmax(0, 1fr)' : `repeat(${BENTO_COLUMNS}, minmax(0, 1fr))`,
        gridTemplateRows: fit ? `repeat(${rowCount}, minmax(56px, 1fr))` : undefined,
        gridAutoRows: fit ? undefined : `${BENTO_CELL}px`,
        gap: `${BENTO_GAP}px`,
      }}
    >
      {widgets.map((widget, index) => {
        const span = placements.get(widget.id) ?? { ...effectiveSpan(widget), colStart: 1, rowStart: 1 }
        const style = {
          gridColumn: stacked ? '1 / -1' : `${span.colStart} / span ${span.w}`,
          gridRow: `${span.rowStart} / span ${span.h}`,
          ...(widget.kind === 'chart'
            ? { '--bento-chart-h': `${bentoChartHeight(span, Boolean(widget.description))}px` }
            : {}),
        } as CSSProperties
        return (
          <div
            key={widget.id}
            data-bento-kind={widget.kind}
            data-widget-id={widget.id}
            className={cn(
              'bento-cell relative min-w-0',
              editMode && 'bento-editing',
              dragId === widget.id && 'bento-dragging',
              overId === widget.id && dragId !== widget.id && 'bento-drop-target',
            )}
            style={style}
            draggable={editMode}
            onDragStart={(event) => {
              if (!editMode) return
              event.dataTransfer.setData('text/plain', widget.id)
              event.dataTransfer.effectAllowed = 'move'
              setDragId(widget.id)
            }}
            onDragOver={(event) => {
              if (!editMode || !dragId) return
              event.preventDefault()
              event.dataTransfer.dropEffect = 'move'
              if (overId !== widget.id) setOverId(widget.id)
            }}
            onDrop={(event) => {
              if (!editMode) return
              event.preventDefault()
              handleDrop(widget.id)
              setDragId(null)
              setOverId(null)
            }}
            onDragEnd={() => {
              setDragId(null)
              setOverId(null)
            }}
          >
            {editMode ? (
              <span className="bento-drag-handle" aria-hidden="true">
                <GripVertical className="size-4" />
              </span>
            ) : null}

            {widget.kind === 'kpi' ? (
              <KpiCard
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
                canMoveDown={index < widgets.length - 1}
              />
            ) : (
              <ChartCard
                widget={widget}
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
                canMoveDown={index < widgets.length - 1}
              />
            )}

            {editMode ? (
              <button
                type="button"
                aria-label={`Ubah ukuran ${widget.title}`}
                className="bento-resize-handle"
                onPointerDown={(event) => startResize(event, widget)}
                onPointerMove={(event) => moveResize(event, widget)}
                onPointerUp={endResize}
                onPointerCancel={endResize}
                onClick={(event) => event.stopPropagation()}
              />
            ) : null}
          </div>
        )
      })}
    </div>
  )
}