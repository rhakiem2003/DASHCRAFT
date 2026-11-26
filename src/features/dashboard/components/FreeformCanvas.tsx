import { useState, useRef, useLayoutEffect, useEffect, useMemo, forwardRef, useImperativeHandle } from 'react'
import { Rnd } from 'react-rnd'
import type { DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { ChartLayoutSize, ChartWidgetConfig, DashboardWidget } from '@/domain/dashboard.types'
import { appendWidgetHistoryCheckpoint, areWidgetSnapshotsEqual, ensureFreeformPositions, findFreeformAlignment, FREEFORM_CANVAS_WIDTH, FREEFORM_GRID_SIZE, getFreeformCanvasHeight, snapFreeformToGrid, stackFreeformWidgetsForMobile } from '@/services/freeform-layout.service'
import type { ActiveFilterState, ChartFilterSelection } from '@/domain/filter.types'
import { ChartCard } from './ChartCard'
import { KpiCard } from './KpiCard'
import { TextboxCard } from './TextboxCard'
import { ContainerCard } from './ContainerCard'
import { Move } from 'lucide-react'
import { toast } from 'sonner'

export interface FreeformCanvasRef {
  toggleGrid: () => void
  showGrid: boolean
  toggleSnap: () => void
  snapToGrid: boolean
  undo: () => void
  canUndo: boolean
  redo: () => void
  canRedo: boolean
  resetLayout: () => void
  save: () => Promise<boolean>
  saveAndView: () => void
}

interface FreeformCanvasProps {
  widgets: DashboardWidget[]
  isEditing: boolean
  onEditingChange: (editing: boolean) => void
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
  onWidgetsChange: (widgets: DashboardWidget[]) => void
  onSave: () => Promise<boolean>
  fit?: boolean
  mobileStacked?: boolean
  showGrid?: boolean
  snapToGrid?: boolean
}

export const FreeformCanvas = forwardRef<FreeformCanvasRef, FreeformCanvasProps>(({
  widgets,
  isEditing,
  onEditingChange,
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
  fit = false,
  mobileStacked = false,
  showGrid = true,
  snapToGrid = true,
}, ref) => {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [containerWidth, setContainerWidth] = useState<number>(FREEFORM_CANVAS_WIDTH)
  const [containerHeight, setContainerHeight] = useState<number>(0)
  const [zIndexMap, setZIndexMap] = useState<Record<string, number>>({})
  const [highestZ, setHighestZ] = useState<number>(10)
  const previousWidgetIds = useRef(new Set(widgets.map((widget) => widget.id)))
  const [alignmentGuides, setAlignmentGuides] = useState<{ vertical: number | null; horizontal: number | null }>({ vertical: null, horizontal: null })

  // Undo / Redo history
  const [history, setHistory] = useState<DashboardWidget[][]>(() => [ensureFreeformPositions(widgets)])
  const [historyIndex, setHistoryIndex] = useState<number>(0)

  useImperativeHandle(ref, () => ({
    toggleGrid: () => {}, // Handled by parent now
    showGrid,
    toggleSnap: () => {}, // Handled by parent now
    snapToGrid,
    undo: handleUndo,
    canUndo: historyIndex > 0,
    redo: handleRedo,
    canRedo: historyIndex < history.length - 1,
    resetLayout: handleResetLayout,
    save: onSave,
    saveAndView: handleSaveAndViewDashboard
  }))

  useLayoutEffect(() => {
    const node = containerRef.current
    if (!node) return
    const updateSize = () => {
      const rect = node.getBoundingClientRect()
      const width = Math.round(rect.width)
      const height = Math.round(rect.height)
      if (width > 0) setContainerWidth((current) => current === width ? current : width)
      if (height > 0) setContainerHeight((current) => current === height ? current : height)
    }
    // Re-measure after the dashboard switches between its scrollable editor
    // canvas and the fitted view canvas, then keep tracking viewport changes.
    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(node)
    return () => observer.disconnect()
  }, [fit, isEditing, mobileStacked])

  const positionedWidgets = useMemo(() => ensureFreeformPositions(widgets), [widgets])
  const lastObservedWidgets = useRef<DashboardWidget[]>(positionedWidgets)

  // External edits from the widget editor arrive through props. Record them
  // before paint so an immediate Undo always has the previous widget state.
  useLayoutEffect(() => {
    if (areWidgetSnapshotsEqual(lastObservedWidgets.current, positionedWidgets)) return
    lastObservedWidgets.current = positionedWidgets
    const checkpoint = appendWidgetHistoryCheckpoint(history, historyIndex, positionedWidgets)
    if (checkpoint.history !== history) {
      setHistory(checkpoint.history)
      setHistoryIndex(checkpoint.index)
    }
  }, [positionedWidgets, history, historyIndex])
  // Hidden cards remain persisted at their original coordinates, but must not
  // determine the height or scale of the visible canvas.
  const visibleWidgets = useMemo(
    () => positionedWidgets.filter((widget) => widget.visible !== false),
    [positionedWidgets],
  )
  const mobileView = mobileStacked && !isEditing
  const renderWidgets = useMemo(
    () => mobileView ? stackFreeformWidgetsForMobile(visibleWidgets) : visibleWidgets,
    [mobileView, visibleWidgets],
  )
  const maxCanvasHeight = getFreeformCanvasHeight(renderWidgets, mobileView ? 320 : 800)
  const widthScale = containerWidth / FREEFORM_CANVAS_WIDTH
  // Desktop view scales vertically to fit one screen. Narrow view stacks cards
  // at natural heights and scrolls the page; editor mode keeps saved coordinates.
  const viewportFit = fit && !isEditing
  const scaleX = widthScale
  const scaleY = viewportFit && containerHeight > 0
    ? containerHeight / Math.max(1, maxCanvasHeight)
    : mobileView ? 1 : widthScale
  const interactionScale = widthScale
  const scaledCanvasHeight = Math.max(1, Math.ceil(maxCanvasHeight * scaleY))

  // Adding from the sidebar should reveal the new widget immediately, even
  // when the layout is taller than the current viewport.
  useEffect(() => {
    const addedWidget = positionedWidgets.find((widget) => !previousWidgetIds.current.has(widget.id))
    if (addedWidget) {
      onEditingChange(true)
      requestAnimationFrame(() => {
        const nodes = containerRef.current?.querySelectorAll<HTMLElement>('[data-freeform-widget-id]')
        const target = Array.from(nodes ?? []).find((node) => node.dataset.freeformWidgetId === addedWidget.id)
        if (!fit || isEditing) target?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' })
      })
    }
    previousWidgetIds.current = new Set(widgets.map((widget) => widget.id))
  }, [widgets, positionedWidgets, onEditingChange, fit, isEditing])

  // Legacy dashboards may not have persisted `visible`; only explicit false hides a widget.
  const activeWidgets = renderWidgets

  useEffect(() => {
    if (!widgets.some((widget) => !widget.freeformPos)) return
    onWidgetsChange(positionedWidgets)
  }, [widgets, onWidgetsChange, positionedWidgets])

  function pushHistory(nextWidgets: DashboardWidget[]) {
    const checkpoint = appendWidgetHistoryCheckpoint(history, historyIndex, positionedWidgets)
    const next = appendWidgetHistoryCheckpoint(checkpoint.history, checkpoint.index, nextWidgets)
    lastObservedWidgets.current = nextWidgets
    setHistory(next.history)
    setHistoryIndex(next.index)
    onWidgetsChange(nextWidgets)
  }

  function updateWidgetContent(widgetId: string, updates: Partial<DashboardWidget>) {
    const nextWidgets = positionedWidgets.map((item) => item.id === widgetId
      ? ({ ...item, ...updates } as DashboardWidget)
      : item,
    )
    pushHistory(nextWidgets)
  }

  function handleUndo() {
    if (historyIndex > 0) {
      const prevIndex = historyIndex - 1
      const snapshot = history[prevIndex]
      lastObservedWidgets.current = snapshot
      setHistoryIndex(prevIndex)
      onWidgetsChange(snapshot)
      toast.success('Undo perubahan layout')
    }
  }

  function handleRedo() {
    if (historyIndex < history.length - 1) {
      const nextIndex = historyIndex + 1
      const snapshot = history[nextIndex]
      lastObservedWidgets.current = snapshot
      setHistoryIndex(nextIndex)
      onWidgetsChange(snapshot)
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

  const gridBackground = showGrid && isEditing ? {
    backgroundImage: [
      'linear-gradient(to right, color-mix(in srgb, var(--border) 70%, transparent) 1px, transparent 1px)',
      'linear-gradient(to bottom, color-mix(in srgb, var(--border) 70%, transparent) 1px, transparent 1px)',
      'linear-gradient(to right, color-mix(in srgb, var(--border) 38%, transparent) 1px, transparent 1px)',
      'linear-gradient(to bottom, color-mix(in srgb, var(--border) 38%, transparent) 1px, transparent 1px)',
    ].join(', '),
    backgroundSize: [
      `${FREEFORM_GRID_SIZE * 5 * scaleX}px ${FREEFORM_GRID_SIZE * 5 * scaleY}px`,
      `${FREEFORM_GRID_SIZE * 5 * scaleX}px ${FREEFORM_GRID_SIZE * 5 * scaleY}px`,
      `${FREEFORM_GRID_SIZE * scaleX}px ${FREEFORM_GRID_SIZE * scaleY}px`,
      `${FREEFORM_GRID_SIZE * scaleX}px ${FREEFORM_GRID_SIZE * scaleY}px`,
    ].join(', '),
    backgroundPosition: '0 0',
  } : undefined

  function handleSaveAndViewDashboard() {
    void onSave().then((saved) => {
      if (saved) onEditingChange(false)
    })
  }

  return (
    <div className={`freeform-workspace relative flex flex-col gap-3 ${fit && isEditing ? 'freeform-workspace-editing' : ''}`}>
      {/* Canvas Area */}
      <div
        ref={containerRef}
        className={`relative w-full rounded-xl overflow-hidden ${isEditing ? 'border border-dashed border-border/80 bg-background/40' : 'border border-transparent bg-transparent'}`}
        style={{
          height: viewportFit ? '100%' : (fit || mobileView) ? `${scaledCanvasHeight}px` : undefined,
          minHeight: viewportFit ? 0 : `${scaledCanvasHeight}px`,
          ...gridBackground,
        }}
      >
        {activeWidgets.length === 0 ? (
          <div className="flex min-h-[320px] items-center justify-center p-6 text-center text-sm text-muted-foreground">
            Belum ada visual. Gunakan tombol KPI atau Grafik di sidebar untuk menambahkan widget ke kanvas Freeform.
          </div>
        ) : null}
        {activeWidgets.map((widget, index) => {
          const pos = widget.freeformPos ?? { x: 20, y: 20, w: 570, h: 380 }
          const pxX = pos.x * scaleX
          const pxY = pos.y * scaleY
          const pxW = pos.w * scaleX
          const pxH = pos.h * scaleY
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
              dragGrid={snapToGrid ? [FREEFORM_GRID_SIZE * interactionScale, FREEFORM_GRID_SIZE * interactionScale] : undefined}
              resizeGrid={snapToGrid ? [FREEFORM_GRID_SIZE * interactionScale, FREEFORM_GRID_SIZE * interactionScale] : undefined}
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
                const guides = getGuides(widget.id, { ...pos, x: data.x / scaleX, y: data.y / scaleY })
                const newV = showGrid ? guides.verticalGuide ?? null : null
                const newH = showGrid ? guides.horizontalGuide ?? null : null
                setAlignmentGuides((prev) => (prev.vertical === newV && prev.horizontal === newH ? prev : { vertical: newV, horizontal: newH }))
              }}
              onDragStop={(_e, data) => {
                const raw = { ...pos, x: data.x / scaleX, y: data.y / scaleY }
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
                  x: position.x / scaleX,
                  y: position.y / scaleY,
                  w: ref.offsetWidth / scaleX,
                  h: ref.offsetHeight / scaleY,
                }
                const guides = getGuides(widget.id, current)
                const newV = showGrid ? guides.verticalGuide ?? null : null
                const newH = showGrid ? guides.horizontalGuide ?? null : null
                setAlignmentGuides((prev) => (prev.vertical === newV && prev.horizontal === newH ? prev : { vertical: newV, horizontal: newH }))
              }}
              onResizeStop={(_e, _direction, ref, _delta, position) => {
                const logicalW = Math.max(200, Math.round(ref.offsetWidth / scaleX))
                const logicalH = Math.max(100, Math.round(ref.offsetHeight / scaleY))
                const raw = { x: position.x / scaleX, y: position.y / scaleY, w: logicalW, h: logicalH }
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
              className={isEditing ? 'group absolute hover:shadow-md' : 'absolute'}
            >
              <div
                data-freeform-widget-id={widget.id}
                className={`size-full overflow-hidden flex flex-col ${isEditing ? 'rounded-xl border bg-card shadow-sm' : 'rounded-xl'}`}
                onClick={() => {
                  if (!isEditing) return
                  bringToFront(widget.id)
                  onSelect(widget.id)
                }}
              >
                {/* Drag handles are only part of the explicit edit mode. */}
                {isEditing ? (
                  <div className="freeform-drag-handle flex items-center justify-between bg-muted/40 px-3 py-1.5 border-b border-border/40 select-none cursor-grab active:cursor-grabbing">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground truncate">
                      <Move className="size-3.5 text-muted-foreground/60 shrink-0" />
                      <span className="truncate">{widget.title}</span>
                    </div>
                    <span className="text-[10px] text-muted-foreground/50 uppercase tracking-wider">
                      {widget.kind}
                    </span>
                  </div>
                ) : null}

                <div className="flex-1 min-h-0 overflow-hidden">
                  {widget.kind === 'kpi' ? (
                    <KpiCard
                      widget={widget}
                      rows={rows}
                      totalRowCount={totalRowCount}
                      columns={columns}
                      selected={isSelected}
                      isEditing={isEditing}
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
                  ) : widget.kind === 'textbox' ? (
                    <TextboxCard
                      widget={widget}
                      selected={isSelected}
                      isEditing={isEditing}
                      onSelect={() => onSelect(widget.id)}
                      onUpdate={(updated) => updateWidgetContent(widget.id, updated)}
                      onDelete={() => onDelete(widget)}
                    />
                  ) : widget.kind === 'container' ? (
                    <ContainerCard
                      widget={widget}
                      selected={isSelected}
                      isEditing={isEditing}
                      onSelect={() => onSelect(widget.id)}
                      onUpdate={(updated) => updateWidgetContent(widget.id, updated)}
                      onDelete={() => onDelete(widget)}
                    />
                  ) : (
                    <ChartCard
                      widget={widget}
                      rows={rows}
                      columns={columns}
                      filterState={filterState}
                      onFilterSelect={onFilterSelect}
                      selected={isSelected}
                      isEditing={isEditing}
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
            style={{ left: alignmentGuides.vertical * scaleX }}
            aria-hidden="true"
          />
        ) : null}
        {alignmentGuides.horizontal !== null ? (
          <div
            className="pointer-events-none absolute inset-x-0 z-[1000] border-t-2 border-dashed border-brand/90"
            style={{ top: alignmentGuides.horizontal * scaleY }}
            aria-hidden="true"
          />
        ) : null}
      </div>
    </div>
  )
})
