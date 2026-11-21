import type { DashboardWidget, FreeformPos } from '@/domain/dashboard.types'

export const FREEFORM_CANVAS_WIDTH = 1200
const CANVAS_GUTTER = 20
const WIDGET_GAP = 20

function defaultSize(widget: DashboardWidget): Pick<FreeformPos, 'w' | 'h'> {
  return widget.kind === 'kpi'
    ? { w: 360, h: 140 }
    : { w: 570, h: 380 }
}

/** Assign positions only to new widgets, preserving every saved user placement. */
export function ensureFreeformPositions(widgets: DashboardWidget[]): DashboardWidget[] {
  const positioned = widgets.filter((widget) => widget.freeformPos)
  let cursorY = positioned.length > 0
    ? Math.max(...positioned.map((widget) => {
        const pos = widget.freeformPos!
        return pos.y + pos.h
      })) + WIDGET_GAP
    : CANVAS_GUTTER
  let cursorX = CANVAS_GUTTER
  let rowHeight = 0

  return widgets.map((widget) => {
    if (widget.freeformPos) return widget

    const { w, h } = defaultSize(widget)
    if (cursorX + w > FREEFORM_CANVAS_WIDTH - CANVAS_GUTTER) {
      cursorX = CANVAS_GUTTER
      cursorY += rowHeight + WIDGET_GAP
      rowHeight = 0
    }

    const freeformPos: FreeformPos = { x: cursorX, y: cursorY, w, h }
    cursorX += w + WIDGET_GAP
    rowHeight = Math.max(rowHeight, h)
    return { ...widget, freeformPos }
  })
}

export function getFreeformCanvasHeight(widgets: DashboardWidget[], minHeight = 800): number {
  const contentBottom = widgets.reduce((max, widget) => {
    const pos = widget.freeformPos
    return pos ? Math.max(max, pos.y + pos.h + 120) : max
  }, 0)
  return Math.max(minHeight, contentBottom)
}
