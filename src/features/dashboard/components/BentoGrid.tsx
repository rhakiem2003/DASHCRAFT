import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowLeftRight } from 'lucide-react'
import { toast } from 'sonner'
import type { DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { BentoPresetId, BentoSpan, ChartLayoutSize, ChartWidgetConfig, DashboardWidget } from '@/domain/dashboard.types'
import type { ActiveFilterState, ChartFilterSelection } from '@/domain/filter.types'
import { cn } from '@/lib/utils'
import { BENTO_CELL, BENTO_COLUMNS, BENTO_GAP, bentoChartHeight, clampSpan, composeBentoLayout, effectiveSpan, swapWidgetSlots, type BentoPlacement } from '@/services/bento.service'
import { ChartCard } from './ChartCard'
import { KpiCard } from './KpiCard'
import { TextboxCard } from './TextboxCard'
import { ContainerCard } from './ContainerCard'

interface BentoGridProps {
  widgets: DashboardWidget[]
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
  onUpdateWidget: (widgetId: string, updated: DashboardWidget) => void
  editMode: boolean
  preset: BentoPresetId
  onWidgetsChange: (widgets: DashboardWidget[]) => void
  onSpanChange: (widget: DashboardWidget, span: BentoSpan) => void
  fit?: boolean
  stacked?: boolean
  compact?: boolean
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
  onEdit,
  onCode,
  onResize,
  onDuplicate,
  onMove,
  onDelete,
  onUpdateWidget,
  editMode,
  preset,
  onWidgetsChange,
  onSpanChange,
  fit = false,
  stacked = false,
  compact = false,
}: BentoGridProps) {
  const gridRef = useRef<HTMLDivElement>(null)
  const resizeRef = useRef<ResizeSession | null>(null)
  const [swapSourceId, setSwapSourceId] = useState<string | null>(null)
  const activeSourceId = editMode ? swapSourceId : null
  const swapSource = activeSourceId ? widgets.find((widget) => widget.id === activeSourceId) : undefined

  useEffect(() => {
    if (!editMode) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setSwapSourceId(null)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [editMode])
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
  const rowTemplate = useMemo(() => {
    if (!fit) return undefined
    const kpiRows = new Set<number>()
    widgets.forEach((widget) => {
      if (widget.kind !== 'kpi') return
      const span = placements.get(widget.id)
      if (!span) return
      for (let r = span.rowStart; r < span.rowStart + span.h; r += 1) kpiRows.add(r)
    })
    const tracks: string[] = []
    for (let r = 1; r <= rowCount; r += 1) {
      tracks.push(kpiRows.has(r) ? (compact ? '76px' : '88px') : 'minmax(0, 1fr)')
    }
    return tracks.join(' ')
  }, [fit, compact, widgets, placements, rowCount])

  function handleSwapPick(id: string) {
    if (!activeSourceId) {
      setSwapSourceId(id)
      return
    }
    if (activeSourceId === id) {
      setSwapSourceId(null)
      return
    }
    const source = widgets.find((widget) => widget.id === activeSourceId)
    const target = widgets.find((widget) => widget.id === id)
    const previous = widgets
    onWidgetsChange(swapWidgetSlots(widgets, activeSourceId, id, stacked))
    setSwapSourceId(null)
    toast('Posisi kartu ditukar', {
      description: source && target ? `${source.title} ↔ ${target.title}` : undefined,
      action: { label: 'Urungkan', onClick: () => onWidgetsChange(previous) },
    })
  }

  function startResize(event: ReactPointerEvent<HTMLButtonElement>, widget: DashboardWidget) {
    event.preventDefault()
    event.stopPropagation()
    const grid = gridRef.current
    if (!grid) return
    const cs = getComputedStyle(grid)
    const contentW = grid.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
    const contentH = grid.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom)
    const cellW = (contentW - (BENTO_COLUMNS - 1) * BENTO_GAP) / BENTO_COLUMNS
    const cellH = fit
      ? (contentH - (rowCount - 1) * BENTO_GAP) / rowCount + BENTO_GAP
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
    <>
      {editMode ? (
        <div
          role="status"
          className="mt-4 flex flex-wrap items-center gap-2.5 rounded-xl border border-brand/40 bg-brand-soft/60 px-3.5 py-2.5 text-xs text-foreground"
        >
          <ArrowLeftRight className="size-4 shrink-0 text-brand" aria-hidden="true" />
          {swapSource ? (
            <span className="min-w-0">
              <strong className="font-semibold">{swapSource.title}</strong> dipilih sebagai kartu pertama. Klik ikon tukar pada kartu kedua untuk menukar posisinya.
            </span>
          ) : (
            <span>Klik ikon tukar pada dua kartu untuk menukar posisi{stacked ? '' : ' dan ukurannya'}. Esc untuk membatalkan.</span>
          )}
          {swapSource ? (
            <button
              type="button"
              onClick={() => setSwapSourceId(null)}
              className="ml-auto shrink-0 rounded-md border border-border bg-card px-2 py-1 text-[11px] font-medium hover:border-brand/50"
            >
              Batal
            </button>
          ) : null}
        </div>
      ) : null}
      <div
        ref={gridRef}
        className={cn('dashboard-bento-grid grid', editMode ? 'mt-3' : 'mt-4', editMode && 'bento-edit-mode')}
        style={{
          gridTemplateColumns: stacked ? 'minmax(0, 1fr)' : `repeat(${BENTO_COLUMNS}, minmax(0, 1fr))`,
          gridTemplateRows: rowTemplate,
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
              activeSourceId === widget.id && 'bento-swap-source',
            )}
            style={style}
          >
            {editMode ? (
              <button
                type="button"
                aria-label={`Tukar posisi ${widget.title}`}
                aria-pressed={activeSourceId === widget.id}
                title={activeSourceId === widget.id ? 'Klik lagi untuk membatalkan pilihan' : 'Tukar posisi kartu ini dengan kartu lain'}
                className="bento-swap-handle"
                onClick={(event) => {
                  event.stopPropagation()
                  handleSwapPick(widget.id)
                }}
              >
                <ArrowLeftRight className="size-4" />
              </button>
            ) : null}

            {widget.kind === 'kpi' ? (
              <KpiCard
                widget={widget}
                rows={rows}
                totalRowCount={totalRowCount}
                columns={columns}
                selected={selectedWidgetId === widget.id}
                isEditing={editMode}
                onSelect={() => onSelect(widget.id)}
                onEdit={() => onEdit(widget.id)}
                onCode={() => onCode(widget.id)}
                onDuplicate={() => onDuplicate(widget.id)}
                onMoveUp={() => onMove(widget.id, 'up')}
                onMoveDown={() => onMove(widget.id, 'down')}
                onDelete={() => onDelete(widget)}
                canMoveUp={index > 0}
                canMoveDown={index < widgets.length - 1}
              />
            ) : widget.kind === 'textbox' ? (
              <TextboxCard
                widget={widget}
                selected={selectedWidgetId === widget.id}
                isEditing={editMode}
                onSelect={() => onSelect(widget.id)}
                onUpdate={(updated) => onUpdateWidget(widget.id, { ...widget, ...updated })}
                onDelete={() => onDelete(widget)}
              />
            ) : widget.kind === 'container' ? (
              <ContainerCard
                widget={widget}
                selected={selectedWidgetId === widget.id}
                isEditing={editMode}
                onSelect={() => onSelect(widget.id)}
                onUpdate={(updated) => onUpdateWidget(widget.id, { ...widget, ...updated })}
                onDelete={() => onDelete(widget)}
              />
            ) : (
              <ChartCard
                widget={widget}
                rows={rows}
                columns={columns}
                filterState={filterState}
                onFilterSelect={onFilterSelect}
                selected={selectedWidgetId === widget.id}
                isEditing={editMode}
                onEdit={() => onEdit(widget.id)}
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
    </>
  )
}