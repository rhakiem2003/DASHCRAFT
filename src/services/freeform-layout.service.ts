import type { BentoPresetId, DashboardWidget, FreeformPos } from '@/domain/dashboard.types'
import { BENTO_COLUMNS, applyBentoPreset, composeBentoLayout } from './bento.service'

export const FREEFORM_CANVAS_WIDTH = 1200
export const FREEFORM_GRID_SIZE = 20
const CANVAS_GUTTER = 20

/**
 * Compare complete serializable widget configuration, not only IDs. Widgets
 * edited in the separate editor must become an undo checkpoint before the
 * next drag/resize/reset action is recorded.
 */
export function areWidgetSnapshotsEqual(left: DashboardWidget[], right: DashboardWidget[]): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

export function appendWidgetHistoryCheckpoint(
  history: DashboardWidget[][],
  historyIndex: number,
  snapshot: DashboardWidget[],
): { history: DashboardWidget[][]; index: number } {
  const current = history[historyIndex] ?? []
  if (areWidgetSnapshotsEqual(current, snapshot)) return { history, index: historyIndex }
  const nextHistory = [...history.slice(0, historyIndex + 1), snapshot]
  return { history: nextHistory, index: nextHistory.length - 1 }
}
const WIDGET_GAP = 20

/**
 * Convert Bento layout coordinates (12-column grid) to pixel-based Freeform coordinates.
 * This preserves the exact visual arrangement when switching layout modes.
 */
export function deriveFreeformFromBento(widgets: DashboardWidget[], preset: BentoPresetId = 'default'): DashboardWidget[] {
  const placements = composeBentoLayout(widgets, preset)

  // Canvas calculations: 1200px total width, 20px padding left/right -> 1160px grid area
  const marginX = 20
  const marginY = 20
  const gapX = 16
  const gapY = 16
  const availableWidth = FREEFORM_CANVAS_WIDTH - marginX * 2
  // 12 columns with 11 gaps
  const colWidth = (availableWidth - (BENTO_COLUMNS - 1) * gapX) / BENTO_COLUMNS // ~82px

  // Calculate cumulative row heights to position rows correctly
  const maxRow = Math.max(...Array.from(placements.values()).map(p => p.rowStart + p.h - 1), 1)
  const rowHeights: number[] = new Array(maxRow + 1).fill(120) // default 120px per row slot

  // Measure actual height needed per row slot
  for (const placement of placements.values()) {
    const rowIdx = placement.rowStart
    // KPI rows (h=1) take ~130px, Chart rows (h=3) take ~360px
    const targetHeight = placement.h === 1 ? 130 : placement.h * 110 + (placement.h - 1) * gapY
    // rowYPositions adds one gap after every Bento row slot. Remove the
    // internal gaps from each slot's share so a multi-slot chart row receives
    // exactly its requested height plus one inter-row gap.
    const heightPerUnit = (targetHeight + gapY) / placement.h - gapY
    for (let r = rowIdx; r < rowIdx + placement.h; r++) {
      rowHeights[r] = Math.max(rowHeights[r] ?? 0, heightPerUnit)
    }
  }

  // Index each Y position by its 1-based Bento row.
  const rowYPositions: number[] = []
  rowYPositions[1] = marginY
  for (let r = 1; r <= maxRow; r++) {
    const rowY = rowYPositions[r] ?? marginY
    rowYPositions[r + 1] = rowY + (rowHeights[r] ?? 120) + gapY
  }

  return widgets.map((widget) => {
    const placement = placements.get(widget.id)
    if (!placement) return widget

    const x = Math.round(marginX + (placement.colStart - 1) * (colWidth + gapX))
    const y = Math.round(rowYPositions[placement.rowStart] ?? marginY)
    const w = Math.round(placement.w * colWidth + (placement.w - 1) * gapX)
    const h = Math.round(placement.h === 1 ? 130 : placement.h * 110 + (placement.h - 1) * gapY)

    const freeformPos: FreeformPos = { x, y, w, h }
    return { ...widget, freeformPos }
  })
}

/**
 * Apply a built-in layout preset to the actual Freeform coordinates consumed by
 * the current Dashboard renderer. A preset is an explicit reset of positions;
 * retaining the previous freeformPos would make span changes invisible.
 */
export function applyFreeformPreset(widgets: DashboardWidget[], preset: BentoPresetId): DashboardWidget[] {
  const resetPositions = widgets.map((widget) => ({ ...widget, freeformPos: undefined }))
  const presetWidgets = applyBentoPreset(resetPositions, preset)
  return ensureFreeformPositions(deriveFreeformFromBento(presetWidgets, preset))
}

/**
 * Default dashboard mosaic inspired by the reference dashboard:
 * three unequal columns with independently stacked cards.
 * Existing saved positions always win; the mosaic is only used for new widgets.
 */
const DEFAULT_COLUMNS = [
  { x: 20, w: 360 },
  { x: 400, w: 460 },
  { x: 880, w: 300 },
] as const

function defaultSize(widget: DashboardWidget, column: typeof DEFAULT_COLUMNS[number]): Pick<FreeformPos, 'w' | 'h'> {
  if (widget.kind === 'kpi') return { w: column.w, h: 140 }
  if (widget.kind === 'textbox') return { w: column.w, h: 180 }
  if (widget.kind === 'container') return { w: column.w, h: 300 }

  const chartHeights = {
    small: 240,
    medium: 280,
    large: 340,
    wide: 320,
    tall: 400,
  } as const
  const requestedHeight = chartHeights[widget.layoutSize ?? 'medium']
  const isMatrix = widget.chartType === 'heatmap' || widget.chartType === 'table'

  return {
    w: column.w,
    h: isMatrix ? Math.max(requestedHeight, 360) : requestedHeight,
  }
}

function overlaps(a: FreeformPos, b: FreeformPos): boolean {
  return a.x < b.x + b.w + WIDGET_GAP && a.x + a.w + WIDGET_GAP > b.x
    && a.y < b.y + b.h + WIDGET_GAP && a.y + a.h + WIDGET_GAP > b.y
}

function columnBottom(column: typeof DEFAULT_COLUMNS[number], occupied: FreeformPos[]): number {
  return occupied.reduce((bottom, position) => {
    const overlapsColumn = position.x < column.x + column.w && position.x + position.w > column.x
    return overlapsColumn ? Math.max(bottom, position.y + position.h + WIDGET_GAP) : bottom
  }, CANVAS_GUTTER)
}

/**
 * Alternate chart and KPI cards when placing a new dashboard. This gives the
 * first row the mixed visual rhythm of the reference (chart / KPI / chart)
 * while keeping the original widget order intact for editing and persistence.
 */
function getPlacementOrder(widgets: DashboardWidget[]): DashboardWidget[] {
  const unplaced = widgets.filter((widget) => !widget.freeformPos)
  const matrixCharts = unplaced.filter((widget) =>
    widget.kind === 'chart' && (widget.chartType === 'heatmap' || widget.chartType === 'table'),
  )
  const charts = unplaced.filter((widget) =>
    widget.kind === 'chart' && widget.chartType !== 'heatmap' && widget.chartType !== 'table',
  )
  const kpis = unplaced.filter((widget) => widget.kind === 'kpi')
  const others = unplaced.filter((widget) => widget.kind !== 'chart' && widget.kind !== 'kpi')
  const order: DashboardWidget[] = []
  const length = Math.max(charts.length, kpis.length)

  for (let index = 0; index < length; index += 1) {
    if (charts[index]) order.push(charts[index]!)
    if (kpis[index]) order.push(kpis[index]!)
  }
  order.push(...others, ...matrixCharts)
  return order
}

/**
 * Place new widgets into the shortest of three independent columns. This
 * creates a staggered business dashboard while preserving saved positions.
 */
export function ensureFreeformPositions(widgets: DashboardWidget[]): DashboardWidget[] {
  const occupied = widgets
    .filter((widget): widget is DashboardWidget & { freeformPos: FreeformPos } => Boolean(widget.freeformPos))
    .map((widget) => widget.freeformPos)
  const assigned = new Map<string, FreeformPos>()

  for (const widget of getPlacementOrder(widgets)) {
    if (widget.kind === 'chart' && (widget.chartType === 'heatmap' || widget.chartType === 'table')) {
      // Matrix and table charts need more horizontal room than a standard chart.
      // Span the middle and right columns, then place below anything in that area.
      const anchor = DEFAULT_COLUMNS[1]
      const x = anchor.x
      const w = anchor.w + WIDGET_GAP + DEFAULT_COLUMNS[2].w
      const size = defaultSize(widget, anchor)
      const y = occupied.reduce((bottom, existing) => {
        const intersectsWidth = existing.x < x + w && existing.x + existing.w > x
        return intersectsWidth ? Math.max(bottom, existing.y + existing.h + WIDGET_GAP) : bottom
      }, CANVAS_GUTTER)
      let position: FreeformPos = { x, y, w, h: size.h }

      // Guard against unusual saved placements or widgets spanning columns.
      while (occupied.some((existing) => overlaps(position, existing))) {
        position = { ...position, y: position.y + FREEFORM_GRID_SIZE }
      }

      occupied.push(position)
      assigned.set(widget.id, position)
      continue
    }

    const column = DEFAULT_COLUMNS
      .map((candidate, index) => ({ candidate, index, bottom: columnBottom(candidate, occupied) }))
      .sort((a, b) => a.bottom - b.bottom || a.index - b.index)[0]!.candidate
    const size = defaultSize(widget, column)
    let position: FreeformPos = { x: column.x, y: columnBottom(column, occupied), ...size }

    // Guard against unusual saved placements that leave no room in the target column.
    while (occupied.some((existing) => overlaps(position, existing))) {
      position = { ...position, y: position.y + FREEFORM_GRID_SIZE }
    }

    occupied.push(position)
    assigned.set(widget.id, position)
  }

  return widgets.map((widget) => widget.freeformPos
    ? widget
    : { ...widget, freeformPos: assigned.get(widget.id) })
}

/**
 * Create a display-only single-column layout for narrow screens.
 * Saved Freeform coordinates remain untouched; this is used only in view mode
 * so charts keep a useful reading width instead of being squeezed into desktop
 * columns. The desktop/editor arrangement is still the persisted source layout.
 */
export function stackFreeformWidgetsForMobile(widgets: DashboardWidget[]): DashboardWidget[] {
  const canvasWidth = FREEFORM_CANVAS_WIDTH - CANVAS_GUTTER * 2
  const mobileHeights = {
    small: 240,
    medium: 280,
    large: 340,
    wide: 320,
    tall: 400,
  } as const
  let y = CANVAS_GUTTER

  return widgets.map((widget) => {
    const height = widget.kind === 'kpi'
      ? 112
      : widget.kind === 'textbox'
        ? 180
        : widget.kind === 'container'
          ? 300
          : mobileHeights[widget.layoutSize ?? 'medium']
    const next = {
      ...widget,
      freeformPos: { x: CANVAS_GUTTER, y, w: canvasWidth, h: height },
    } as DashboardWidget
    y += height + WIDGET_GAP
    return next
  })
}

export function getFreeformCanvasHeight(widgets: DashboardWidget[], minHeight = 800): number {
  const contentBottom = widgets.reduce((max, widget) => {
    const pos = widget.freeformPos
    return pos ? Math.max(max, pos.y + pos.h + 120) : max
  }, 0)
  return Math.max(minHeight, contentBottom)
}

/**
 * Use one-screen mode only while the smallest cards remain readable.
 * Dense dashboards keep their natural Freeform dimensions and scroll instead
 * of compressing table/chart content into unusably short cards.
 */
export function canFitFreeformDashboard(
  widgets: DashboardWidget[],
  availableHeight: number,
  minimumScale = 0.55,
): boolean {
  if (!Number.isFinite(availableHeight) || availableHeight <= 0) return false
  const visibleWidgets = widgets.filter((widget) => widget.visible !== false)
  const positioned = ensureFreeformPositions(visibleWidgets)
  const naturalHeight = getFreeformCanvasHeight(positioned)
  return availableHeight / naturalHeight >= minimumScale
}

export interface FreeformAlignment {
  x?: number
  y?: number
  verticalGuide?: number
  horizontalGuide?: number
}

/** Find nearby left/center/right and top/middle/bottom alignments with other widgets. */
export function findFreeformAlignment(
  widgets: DashboardWidget[],
  widgetId: string,
  position: FreeformPos,
  threshold = 8,
): FreeformAlignment {
  let bestX: { value: number; guide: number; distance: number } | undefined
  let bestY: { value: number; guide: number; distance: number } | undefined

  for (const other of widgets) {
    if (other.id === widgetId || other.visible === false || !other.freeformPos) continue
    const target = other.freeformPos
    const xCandidates = [
      { value: target.x, guide: target.x },
      { value: target.x + target.w / 2 - position.w / 2, guide: target.x + target.w / 2 },
      { value: target.x + target.w - position.w, guide: target.x + target.w },
    ]
    const yCandidates = [
      { value: target.y, guide: target.y },
      { value: target.y + target.h / 2 - position.h / 2, guide: target.y + target.h / 2 },
      { value: target.y + target.h - position.h, guide: target.y + target.h },
    ]

    for (const candidate of xCandidates) {
      const distance = Math.abs(candidate.value - position.x)
      if (distance <= threshold && (!bestX || distance < bestX.distance)) {
        bestX = { ...candidate, distance }
      }
    }
    for (const candidate of yCandidates) {
      const distance = Math.abs(candidate.value - position.y)
      if (distance <= threshold && (!bestY || distance < bestY.distance)) {
        bestY = { ...candidate, distance }
      }
    }
  }

  return {
    ...(bestX ? { x: bestX.value, verticalGuide: bestX.guide } : {}),
    ...(bestY ? { y: bestY.value, horizontalGuide: bestY.guide } : {}),
  }
}

export function snapFreeformToGrid(value: number, gridSize = FREEFORM_GRID_SIZE): number {
  return Math.max(0, Math.round(value / gridSize) * gridSize)
}
