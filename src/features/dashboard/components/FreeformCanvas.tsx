import { useState, useRef, useLayoutEffect, useEffect, useMemo } from 'react'
import { Rnd } from 'react-rnd'
import type { DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { ChartLayoutSize, ChartWidgetConfig, DashboardWidget, KpiWidgetConfig } from '@/domain/dashboard.types'
import { ensureFreeformPositions, FREEFORM_CANVAS_WIDTH, getFreeformCanvasHeight } from '@/services/freeform-layout.service'
import type { ActiveFilterState, ChartFilterSelection } from '@/domain/filter.types'
import { ChartCard } from './ChartCard'
import { KpiCard } from './KpiCard'
import { Button } from '@/components/ui/button'
import { RotateCcw, Undo2, Redo2, Save, Move } from 'lucide-react'
import { toast } from 'sonner'

interface FreeformCanvasProps {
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
  onDelete: (widget: KpiWidgetConfig | ChartWidgetConfig) => void
  onWidgetsChange: (widgets: DashboardWidget[]) => void
  onSave: () => void
}

export function FreeformCanvas({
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
  onWidgetsChange,
  onSave,
}: FreeformCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [containerWidth, setContainerWidth] = useState<number>(FREEFORM_CANVAS_WIDTH)
  const [zIndexMap, setZIndexMap] = useState<Record<string, number>>({})
  const [highestZ, setHighestZ] = useState<number>(10)

  // Undo / Redo history
  const [history, setHistory] = useState<DashboardWidget[][]>(() => [ensureFreeformPositions(widgets)])
  const [historyIndex, setHistoryIndex] = useState<number>(0)

  useLayoutEffect(() => {
    const node = containerRef.current
    if (!node) return
    const updateWidth = () => {
      const w = node.clientWidth
      if (w > 0) setContainerWidth(w)
    }
    updateWidth()
    const observer = new ResizeObserver(updateWidth)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const scale = containerWidth / FREEFORM_CANVAS_WIDTH
  const positionedWidgets = useMemo(() => ensureFreeformPositions(widgets), [widgets])
  const activeWidgets = positionedWidgets.filter((widget) => widget.visible)

  useEffect(() => {
    if (!widgets.some((widget) => !widget.freeformPos)) return
    onWidgetsChange(positionedWidgets)
  }, [widgets, onWidgetsChange, positionedWidgets])

  function pushHistory(nextWidgets: DashboardWidget[]) {
    const newHistory = history.slice(0, historyIndex + 1)
    const currentSnapshot = newHistory[newHistory.length - 1] ?? []
    const hasSameWidgets = currentSnapshot.length === positionedWidgets.length
      && currentSnapshot.every((widget, index) => widget.id === positionedWidgets[index]?.id)
    if (!hasSameWidgets) newHistory.push(positionedWidgets)
    newHistory.push(nextWidgets)
    setHistory(newHistory)
    setHistoryIndex(newHistory.length - 1)
    onWidgetsChange(nextWidgets)
  }

  function handleUndo() {
    if (historyIndex > 0) {
      const prevIndex = historyIndex - 1
      setHistoryIndex(prevIndex)
      onWidgetsChange(history[prevIndex])
      toast.success('Undo perubahan layout')
    }
  }

  function handleRedo() {
    if (historyIndex < history.length - 1) {
      const nextIndex = historyIndex + 1
      setHistoryIndex(nextIndex)
      onWidgetsChange(history[nextIndex])
      toast.success('Redo perubahan layout')
    }
  }

  function handleResetLayout() {
    const resetWidgets = ensureFreeformPositions(
      widgets.map((widget) => ({ ...widget, freeformPos: undefined })),
    )
    pushHistory(resetWidgets)
    toast.success('Layout bebas direset ke posisi awal')
  }

  function bringToFront(widgetId: string) {
    const nextZ = highestZ + 1
    setHighestZ(nextZ)
    setZIndexMap((prev) => ({ ...prev, [widgetId]: nextZ }))
  }

  const maxCanvasHeight = getFreeformCanvasHeight(positionedWidgets)

  return (
    <div className="relative flex flex-col gap-3">
      {/* Freeform Toolbar */}
      <div className="flex items-center justify-between rounded-lg border border-border/60 bg-card/60 px-4 py-2 backdrop-blur-sm" data-export-exclude>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Mode Kanvas Bebas (Freeform)</span>
          <span>· Geser header widget untuk memindahkan, tarik sudut untuk mengubah ukuran.</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            variant="default"
            size="sm"
            onClick={onSave}
            className="h-7 px-2.5 text-xs gap-1"
            title="Simpan Layout"
          >
            <Save className="size-3.5" />
            Simpan
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleUndo}
            disabled={historyIndex <= 0}
            className="h-7 px-2.5 text-xs gap-1"
            title="Undo perubahan layout"
          >
            <Undo2 className="size-3.5" />
            Undo
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRedo}
            disabled={historyIndex >= history.length - 1}
            className="h-7 px-2.5 text-xs gap-1"
            title="Redo perubahan layout"
          >
            <Redo2 className="size-3.5" />
            Redo
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleResetLayout}
            className="h-7 px-2.5 text-xs gap-1"
            title="Reset posisi semua widget"
          >
            <RotateCcw className="size-3.5" />
            Reset
          </Button>
        </div>
      </div>

      {/* Canvas Area */}
      <div
        ref={containerRef}
        className="relative w-full rounded-xl border border-dashed border-border/80 bg-background/40 overflow-hidden"
        style={{ minHeight: `${maxCanvasHeight}px` }}
      >
        {activeWidgets.map((widget, index) => {
          const pos = widget.freeformPos ?? { x: 20, y: 20, w: 570, h: 380 }
          const pxX = pos.x * scale
          const pxY = pos.y
          const pxW = pos.w * scale
          const pxH = pos.h
          const zIndex = zIndexMap[widget.id] ?? (10 + index)
          const isSelected = selectedWidgetId === widget.id

          return (
            <Rnd
              key={widget.id}
              size={{ width: pxW, height: pxH }}
              position={{ x: pxX, y: pxY }}
              scale={1}
              dragHandleClassName="freeform-drag-handle"
              bounds="parent"
              style={{ zIndex }}
              onDragStart={() => {
                bringToFront(widget.id)
                onSelect(widget.id)
              }}
              onResizeStart={() => {
                bringToFront(widget.id)
                onSelect(widget.id)
              }}
              onDragStop={(_e, d) => {
                const logicalX = Math.round(d.x / scale)
                const logicalY = Math.round(d.y)
                const updated = positionedWidgets.map((item) =>
                  item.id === widget.id
                    ? { ...item, freeformPos: { ...pos, x: Math.max(0, logicalX), y: Math.max(0, logicalY) } }
                    : item,
                )
                pushHistory(updated)
              }}
              onResizeStop={(_e, _direction, ref, _delta, position) => {
                const logicalW = Math.round(ref.offsetWidth / scale)
                const logicalH = Math.round(ref.offsetHeight)
                const logicalX = Math.round(position.x / scale)
                const logicalY = Math.round(position.y)
                const updated = positionedWidgets.map((item) =>
                  item.id === widget.id
                    ? {
                        ...item,
                        freeformPos: {
                          x: Math.max(0, logicalX),
                          y: Math.max(0, logicalY),
                          w: Math.max(200, logicalW),
                          h: Math.max(100, logicalH),
                        },
                      }
                    : item,
                )
                pushHistory(updated)
              }}
              className="group absolute transition-shadow hover:shadow-md"
            >
              <div
                className="size-full overflow-hidden rounded-xl border bg-card shadow-sm flex flex-col"
                onClick={() => {
                  bringToFront(widget.id)
                  onSelect(widget.id)
                }}
              >
                {/* Dedicated Drag Handle Bar */}
                <div className="freeform-drag-handle flex items-center justify-between bg-muted/40 px-3 py-1.5 border-b border-border/40 cursor-grab active:cursor-grabbing select-none">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground truncate">
                    <Move className="size-3.5 text-muted-foreground/60 shrink-0" />
                    <span className="truncate">{widget.title}</span>
                  </div>
                  <span className="text-[10px] text-muted-foreground/50 uppercase tracking-wider">
                    {widget.kind}
                  </span>
                </div>

                <div className="flex-1 overflow-auto">
                  {widget.kind === 'kpi' ? (
                    <KpiCard
                      widget={widget}
                      rows={rows}
                      totalRowCount={totalRowCount}
                      columns={columns}
                      selected={isSelected}
                      onSelect={() => onSelect(widget.id)}
                      onEdit={() => onEdit(widget.id)}
                      onCode={() => onCode(widget.id)}
                      onDuplicate={() => onDuplicate(widget.id)}
                      onMoveUp={() => onMove(widget.id, 'up')}
                      onMoveDown={() => onMove(widget.id, 'down')}
                      onDelete={() => onDelete(widget)}
                      canMoveUp={false}
                      canMoveDown={false}
                    />
                  ) : (
                    <ChartCard
                      widget={widget}
                      rows={rows}
                      columns={columns}
                      filterState={filterState}
                      onFilterSelect={onFilterSelect}
                      selected={isSelected}
                      onEdit={() => onEdit(widget.id)}
                      onCode={() => onCode(widget.id)}
                      onResize={(size) => onResize(widget, size)}
                      onDuplicate={() => onDuplicate(widget.id)}
                      onMoveUp={() => onMove(widget.id, 'up')}
                      onMoveDown={() => onMove(widget.id, 'down')}
                      onDelete={() => onDelete(widget)}
                      canMoveUp={false}
                      canMoveDown={false}
                    />
                  )}
                </div>
              </div>
            </Rnd>
          )
        })}
      </div>
    </div>
  )
}
