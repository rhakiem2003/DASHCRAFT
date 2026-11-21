import type { DashboardWidget, FreeformPos } from '@/domain/dashboard.types'

export const FREEFORM_CANVAS_WIDTH = 1200
export const FREEFORM_GRID_SIZE = 20
const CANVAS_GUTTER = 20
const WIDGET_GAP = 20

function defaultSize(widget: DashboardWidget): Pick<FreeformPos, 'w' | 'h'> {
  return widget.kind === 'kpi'
    ? { w: 360, h: 140 }
    : { w: 570, h: 380 }
}

function overlaps(a: FreeformPos, b: FreeformPos): boolean {
  return a.x < b.x + b.w + WIDGET_GAP && a.x + a.w + WIDGET_GAP > b.x
    && a.y < b.y + b.h + WIDGET_GAP && a.y + a.h + WIDGET_GAP > b.y
}

/**
 * Place new widgets in the first available grid cell, preserving every existing
 * placement. New widgets therefore appear near the current canvas instead of
 * being appended far below the last widget where users may not notice them.
 */
export function ensureFreeformPositions(widgets: DashboardWidget[]): DashboardWidget[] {
  const occupied = widgets
    .filter((widget): widget is DashboardWidget & { freeformPos: FreeformPos } => Boolean(widget.freeformPos))
    .map((widget) => widget.freeformPos)

  return widgets.map((widget) => {
    if (widget.freeformPos) return widget

    const { w, h } = defaultSize(widget)
    const maxY = Math.max(CANVAS_GUTTER, ...occupied.map((pos) => pos.y + pos.h)) + h + FREEFORM_GRID_SIZE
    let freeformPos: FreeformPos | undefined

    for (let y = CANVAS_GUTTER; y <= maxY && !freeformPos; y += FREEFORM_GRID_SIZE) {
      for (
        let x = CANVAS_GUTTER;
        x + w <= FREEFORM_CANVAS_WIDTH - CANVAS_GUTTER;
        x += FREEFORM_GRID_SIZE
      ) {
        const candidate = { x, y, w, h }
        if (!occupied.some((position) => overlaps(candidate, position))) {
          freeformPos = candidate
          break
        }
      }
    }

    // A widget is always placeable below the existing content within maxY.
    const position = freeformPos ?? { x: CANVAS_GUTTER, y: maxY, w, h }
    occupied.push(position)
    return { ...widget, freeformPos: position }
  })
}

export function getFreeformCanvasHeight(widgets: DashboardWidget[], minHeight = 800): number {
  const contentBottom = widgets.reduce((max, widget) => {
    const pos = widget.freeformPos
    return pos ? Math.max(max, pos.y + pos.h + 120) : max
  }, 0)
  return Math.max(minHeight, contentBottom)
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
