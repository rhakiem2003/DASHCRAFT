import type { ChartLayoutSize, ChartWidgetConfig } from '@/domain/dashboard.types'

export interface FlowPlacement {
  w: number
  h: number
  colStart: number
  rowStart: number
}

const FLOW_SPANS: Record<ChartLayoutSize, { w: number; h: number }> = {
  small: { w: 4, h: 1 },
  medium: { w: 6, h: 1 },
  large: { w: 8, h: 1 },
  wide: { w: 12, h: 1 },
  tall: { w: 4, h: 2 },
}

const FLOW_COLUMNS = 12

export function composeFlowLayout(
  widgets: ChartWidgetConfig[],
  stacked: boolean,
): { placements: Map<string, FlowPlacement>; rows: number } {
  const placements = new Map<string, FlowPlacement>()
  if (stacked) {
    widgets.forEach((widget, index) => {
      placements.set(widget.id, { w: FLOW_COLUMNS, h: 1, colStart: 1, rowStart: index + 1 })
    })
    return { placements, rows: widgets.length }
  }

  const occupied: boolean[][] = []
  function isFree(row: number, col: number, w: number, h: number): boolean {
    if (col + w > FLOW_COLUMNS) return false
    for (let r = row; r < row + h; r += 1) {
      for (let c = col; c < col + w; c += 1) {
        if (occupied[r]?.[c]) return false
      }
    }
    return true
  }
  function occupy(row: number, col: number, w: number, h: number) {
    for (let r = row; r < row + h; r += 1) {
      occupied[r] = occupied[r] ?? []
      for (let c = col; c < col + w; c += 1) occupied[r][c] = true
    }
  }

  let rows = 0
  for (const widget of widgets) {
    const { w, h } = FLOW_SPANS[widget.layoutSize ?? 'medium']
    let placed = false
    for (let row = 0; !placed; row += 1) {
      for (let col = 0; col <= FLOW_COLUMNS - w; col += 1) {
        if (isFree(row, col, w, h)) {
          occupy(row, col, w, h)
          placements.set(widget.id, { w, h, colStart: col + 1, rowStart: row + 1 })
          rows = Math.max(rows, row + h)
          placed = true
          break
        }
      }
    }
  }
  return { placements, rows }
}