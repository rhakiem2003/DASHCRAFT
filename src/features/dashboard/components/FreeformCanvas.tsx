import { useState, useRef, useLayoutEffect, useEffect, useMemo } from 'react'
import { Rnd } from 'react-rnd'
import type { DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { ChartLayoutSize, ChartWidgetConfig, DashboardWidget, KpiWidgetConfig } from '@/domain/dashboard.types'
import { ensureFreeformPositions, findFreeformAlignment, FREEFORM_CANVAS_WIDTH, FREEFORM_GRID_SIZE, getFreeformCanvasHeight, snapFreeformToGrid } from '@/services/freeform-layout.service'
import type { ActiveFilterState, ChartFilterSelection } from '@/domain/filter.types'
import { ChartCard } from './ChartCard'
import { KpiCard } from './KpiCard'
import { Button } from '@/components/ui/button'
import { RotateCcw, Undo2, Redo2, Save, Move, Grid3X3, Magnet, Check, PencilRuler } from 'lucide-react'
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
  onSave: () => Promise<boolean>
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
  const [showGrid, setShowGrid] = useState(true)
  const [isEditing, setIsEditing] = useState(true)
  const previousWidgetIds = useRef(new Set(widgets.map((widget) => widget.id)))
  const [snapToGrid, setSnapToGrid] = useState(true)
  const [alignmentGuides, setAlignmentGuides] = useState<{ vertical: number | null; horizontal: number | null }>({ vertical: null, horizontal: null })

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

  // Adding from the sidebar should reveal the new widget immediately, even
  // when the layout is taller than the current viewport.
  useEffect(() => {
    const addedWidget = positionedWidgets.find((widget) => !previousWidgetIds.current.has(widget.id))
    if (addedWidget) {
      setIsEditing(true)
      requestAnimationFrame(() => {
        const nodes = containerRef.current?.querySelectorAll<HTMLElement>('[data-freeform-widget-id]')
        const target = Array.from(nodes ?? []).find((node) => node.dataset.freeformWidgetId === addedWidget.id)
        target?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
      })
    }
    previousWidgetIds.current = new Set(widgets.map((widget) => widget.id))
  }, [widgets, positionedWidgets])

  // Legacy dashboards may not have persisted `visible`; only explicit false hides a widget.
  const activeWidgets = positionedWidgets.filter((widget) => widget.visible !== false)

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

  function getGuides(widgetId: string, position: { x: number; y: number; w: number; h: number }) {
    return findFreeformAlignment(positionedWidgets, widgetId, position)
  }

  const maxCanvasHeight = getFreeformCanvasHeight(positionedWidgets)
  const gridBackground = showGrid && isEditing ? {
    backgroundImage: [
      'linear-gradient(to right, color-mix(in srgb, var(--border) 70%, transparent) 1px, transparent 1px)',
      'linear-gradient(to bottom, color-mix(in srgb, var(--border) 70%, transparent) 1px, transparent 1px)',
      'linear-gradient(to right, color-mix(in srgb, var(--border) 38%, transparent) 1px, transparent 1px)',
      'linear-gradient(to bottom, color-mix(in srgb, var(--border) 38%, transparent) 1px, transparent 1px)',
    ].join(', '),
    backgroundSize: [
      `${FREEFORM_GRID_SIZE * 5 * scale}px ${FREEFORM_GRID_SIZE * 5}px`,
      `${FREEFORM_GRID_SIZE * 5 * scale}px ${FREEFORM_GRID_SIZE * 5}px`,
      `${FREEFORM_GRID_SIZE * scale}px ${FREEFORM_GRID_SIZE}px`,
      `${FREEFORM_GRID_SIZE * scale}px ${FREEFORM_GRID_SIZE}px`,
    ].join(', '),
    backgroundPosition: '0 0',
  } : undefined

  function handleSaveAndViewDashboard() {
    void onSave().then((saved) => {
      if (saved) setIsEditing(false)
    })
  }

  return (
    <div className="freeform-workspace relative flex flex-col gap-3">
      {/* Freeform Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-card/60 px-4 py-2 backdrop-blur-sm" data-export-exclude>
        <div className="min-w-0 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Mode Kanvas Bebas (Freeform)</span>
          <span className="ml-2">{isEditing ? '· Edit posisi dan ukuran widget sesuka Anda.' : '· Tampilan dashboard menggunakan posisi Freeform yang tersimpan.'}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {isEditing ? (
            <>
              <Button variant={showGrid ? 'default' : 'outline'} size="sm" aria-pressed={showGrid} onClick={() => setShowGrid((value) => !value)} className="h-7 gap-1 px-2.5 text-xs" title="Tampilkan/sembunyikan garis grid">
                <Grid3X3 className="size-3.5" /> Grid
              </Button>
              <Button variant={snapToGrid ? 'default' : 'outline'} size="sm" aria-pressed={snapToGrid} onClick={() => setSnapToGrid((value) => !value)} className="h-7 gap-1 px-2.5 text-xs" title="Snap ke grid dan garis sejajar">
                <Magnet className="size-3.5" /> Snap
              </Button>
              <Button variant="outline" size="sm" onClick={handleUndo} disabled={historyIndex <= 0} className="h-7 gap-1 px-2.5 text-xs" title="Undo perubahan layout">
                <Undo2 className="size-3.5" /> Undo
              </Button>
              <Button variant="outline" size="sm" onClick={handleRedo} disabled={historyIndex >= history.length - 1} className="h-7 gap-1 px-2.5 text-xs" title="Redo perubahan layout">
                <Redo2 className="size-3.5" /> Redo
              </Button>
              <Button variant="outline" size="sm" onClick={handleResetLayout} className="h-7 gap-1 px-2.5 text-xs" title="Reset posisi semua widget">
                <RotateCcw className="size-3.5" /> Reset
              </Button>
              <Button variant="default" size="sm" onClick={() => void onSave()} className="h-7 gap-1 px-2.5 text-xs" title="Simpan posisi Freeform tanpa keluar dari mode ini">
                <Save className="size-3.5" /> Simpan
              </Button>
              <Button variant="outline" size="sm" onClick={handleSaveAndViewDashboard} className="h-7 gap-1 px-2.5 text-xs" title="Simpan dan lihat dashboard dengan layout Freeform">
                <Check className="size-3.5" /> Simpan & lihat dashboard
              </Button>
            </>
          ) : (
            <Button variant="default" size="sm" onClick={() => setIsEditing(true)} className="h-7 gap-1 px-2.5 text-xs" title="Kembali mengedit posisi widget">
              <PencilRuler className="size-3.5" /> Edit layout
            </Button>
          )}
        </div>
      </div>

      {/* Canvas Area */}
      <div
        ref={containerRef}
        className="relative w-full rounded-xl border border-dashed border-border/80 bg-background/40 overflow-hidden"
        style={{ minHeight: `${maxCanvasHeight}px`, ...gridBackground }}
      >
        {activeWidgets.length === 0 ? (
          <div className="flex min-h-[320px] items-center justify-center p-6 text-center text-sm text-muted-foreground">
            Belum ada visual. Gunakan tombol KPI atau Grafik di sidebar untuk menambahkan widget ke kanvas Freeform.
          </div>
        ) : null}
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
              disableDragging={!isEditing}
              enableResizing={isEditing}
              bounds="parent"
              dragGrid={snapToGrid ? [FREEFORM_GRID_SIZE * scale, FREEFORM_GRID_SIZE] : undefined}
              resizeGrid={snapToGrid ? [FREEFORM_GRID_SIZE * scale, FREEFORM_GRID_SIZE] : undefined}
              style={{ zIndex }}
              onDragStart={() => {
                bringToFront(widget.id)
                onSelect(widget.id)
              }}
              onResizeStart={() => {
                bringToFront(widget.id)
                onSelect(widget.id)
              }}
              onDrag={(_e, data) => {
                const guides = getGuides(widget.id, { ...pos, x: data.x / scale, y: data.y })
                setAlignmentGuides({
                  vertical: showGrid ? guides.verticalGuide ?? null : null,
                  horizontal: showGrid ? guides.horizontalGuide ?? null : null,
                })
              }}
              onDragStop={(_e, data) => {
                const raw = { ...pos, x: data.x / scale, y: data.y }
                const guides = getGuides(widget.id, raw)
                const logicalX = snapToGrid ? guides.x ?? snapFreeformToGrid(raw.x) : Math.round(raw.x)
                const logicalY = snapToGrid ? guides.y ?? snapFreeformToGrid(raw.y) : Math.round(raw.y)
                setAlignmentGuides({ vertical: null, horizontal: null })
                const updated = positionedWidgets.map((item) =>
                  item.id === widget.id
                    ? { ...item, freeformPos: { ...pos, x: logicalX, y: logicalY } }
                    : item,
                )
                pushHistory(updated)
              }}
              onResize={(_e, _direction, ref, _delta, position) => {
                const current = {
                  x: position.x / scale,
                  y: position.y,
                  w: ref.offsetWidth / scale,
                  h: ref.offsetHeight,
                }
                const guides = getGuides(widget.id, current)
                setAlignmentGuides({
                  vertical: showGrid ? guides.verticalGuide ?? null : null,
                  horizontal: showGrid ? guides.horizontalGuide ?? null : null,
                })
              }}
              onResizeStop={(_e, _direction, ref, _delta, position) => {
                const logicalW = Math.max(200, Math.round(ref.offsetWidth / scale))
                const logicalH = Math.max(100, Math.round(ref.offsetHeight))
                const raw = { x: position.x / scale, y: position.y, w: logicalW, h: logicalH }
                const guides = getGuides(widget.id, raw)
                const logicalX = snapToGrid ? guides.x ?? snapFreeformToGrid(raw.x) : Math.round(raw.x)
                const logicalY = snapToGrid ? guides.y ?? snapFreeformToGrid(raw.y) : Math.round(raw.y)
                setAlignmentGuides({ vertical: null, horizontal: null })
                const updated = positionedWidgets.map((item) =>
                  item.id === widget.id
                    ? {
                        ...item,
                        freeformPos: {
                          x: logicalX,
                          y: logicalY,
                          w: snapToGrid ? snapFreeformToGrid(logicalW) : logicalW,
                          h: snapToGrid ? snapFreeformToGrid(logicalH) : logicalH,
                        },
                      }
                    : item,
                )
                pushHistory(updated)
              }}
              className="group absolute transition-shadow hover:shadow-md"
            >
              <div
                data-freeform-widget-id={widget.id}
                className="size-full overflow-hidden rounded-xl border bg-card shadow-sm flex flex-col"
                onClick={() => {
                  bringToFront(widget.id)
                  onSelect(widget.id)
                }}
              >
                {/* Dedicated Drag Handle Bar */}
                <div className={`freeform-drag-handle flex items-center justify-between bg-muted/40 px-3 py-1.5 border-b border-border/40 select-none ${isEditing ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'}`}>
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
        {alignmentGuides.vertical !== null ? (
          <div
            className="pointer-events-none absolute inset-y-0 z-[1000] border-l-2 border-dashed border-brand/90"
            style={{ left: alignmentGuides.vertical * scale }}
            aria-hidden="true"
          />
        ) : null}
        {alignmentGuides.horizontal !== null ? (
          <div
            className="pointer-events-none absolute inset-x-0 z-[1000] border-t-2 border-dashed border-brand/90"
            style={{ top: alignmentGuides.horizontal }}
            aria-hidden="true"
          />
        ) : null}
      </div>
    </div>
  )
}
