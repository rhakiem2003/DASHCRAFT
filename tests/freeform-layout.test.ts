import { describe, expect, it } from 'vitest'
import type { DashboardWidget, FreeformPos } from '@/domain/dashboard.types'
import { ensureFreeformPositions, findFreeformAlignment, getFreeformCanvasHeight, snapFreeformToGrid, stackFreeformWidgetsForMobile } from '@/services/freeform-layout.service'

function kpi(id: string, freeformPos?: FreeformPos): DashboardWidget {
  return {
    id, title: id, kind: 'kpi', visible: true, order: 0, metric: 'count',
    numberFormat: 'integer', freeformPos,
  }
}

function chart(id: string, freeformPos?: FreeformPos): DashboardWidget {
  return {
    id, title: id, kind: 'chart', visible: true, order: 0, chartType: 'bar',
    aggregation: 'sum', dateGroup: 'day', sort: 'none', limit: 10, freeformPos,
  }
}

describe('freeform-layout.service', () => {
  it('uses the three-column dashboard default with independently stacked cards', () => {
    const positioned = ensureFreeformPositions([kpi('kpi-1'), chart('chart-1'), chart('chart-2')])
    expect(positioned.map((widget) => widget.freeformPos)).toEqual([
      { x: 400, y: 20, w: 460, h: 140 },
      { x: 20, y: 20, w: 360, h: 280 },
      { x: 880, y: 20, w: 300, h: 280 },
    ])
  })

  it('places newly added widgets in the first available space near existing widgets', () => {
    const existing = kpi('existing', { x: 80, y: 120, w: 500, h: 300 })
    const [kept, added] = ensureFreeformPositions([existing, chart('new-chart')])
    expect(kept.freeformPos).toEqual({ x: 80, y: 120, w: 500, h: 300 })
    expect(added.freeformPos).toEqual({ x: 880, y: 20, w: 300, h: 280 })
  })

  it('adds successive KPI and chart widgets without overlapping or moving saved widgets', () => {
    const existing = chart('existing', { x: 20, y: 20, w: 570, h: 380 })
    const [kept, addedKpi, addedChart] = ensureFreeformPositions([
      existing,
      kpi('new-kpi'),
      chart('new-chart'),
    ])

    expect(kept.freeformPos).toEqual(existing.freeformPos)
    expect(addedKpi.freeformPos).toEqual({ x: 880, y: 320, w: 300, h: 140 })
    expect(addedChart.freeformPos).toEqual({ x: 880, y: 20, w: 300, h: 280 })
  })

  it('preserves every existing user placement', () => {
    const first = kpi('first', { x: 10, y: 30, w: 300, h: 120 })
    const second = chart('second', { x: 500, y: 40, w: 600, h: 420 })
    const result = ensureFreeformPositions([first, second])
    expect(result[0].freeformPos).toEqual(first.freeformPos)
    expect(result[1].freeformPos).toEqual(second.freeformPos)
  })

  it('stacks mobile view cards at readable widths without changing saved Freeform positions', () => {
    const saved = [
      kpi('kpi-1', { x: 400, y: 20, w: 460, h: 140 }),
      chart('chart-1', { x: 20, y: 20, w: 360, h: 280 }),
      chart('chart-2', { x: 880, y: 20, w: 300, h: 340 }),
    ]
    const mobile = stackFreeformWidgetsForMobile(saved)

    expect(mobile.map((widget) => widget.id)).toEqual(saved.map((widget) => widget.id))
    expect(mobile.map((widget) => widget.freeformPos)).toEqual([
      { x: 20, y: 20, w: 1160, h: 112 },
      { x: 20, y: 152, w: 1160, h: 280 },
      { x: 20, y: 452, w: 1160, h: 280 },
    ])
    expect(saved.map((widget) => widget.freeformPos)).toEqual([
      { x: 400, y: 20, w: 460, h: 140 },
      { x: 20, y: 20, w: 360, h: 280 },
      { x: 880, y: 20, w: 300, h: 340 },
    ])
  })

  it('finds nearby vertical and horizontal alignment guides', () => {
    const first = chart('first', { x: 100, y: 100, w: 400, h: 300 })
    const second = chart('second', { x: 104, y: 105, w: 400, h: 300 })
    expect(findFreeformAlignment([first, second], 'second', second.freeformPos!)).toEqual({
      x: 100,
      y: 100,
      verticalGuide: 100,
      horizontalGuide: 100,
    })
  })

  it('snaps coordinates to the nearest grid interval', () => {
    expect(snapFreeformToGrid(48)).toBe(40)
    expect(snapFreeformToGrid(51)).toBe(60)
    expect(snapFreeformToGrid(-5)).toBe(0)
  })

  it('keeps enough canvas height for the lowest widget', () => {
    expect(getFreeformCanvasHeight([chart('chart', { x: 0, y: 1800, w: 500, h: 500 })])).toBe(2420)
    expect(getFreeformCanvasHeight([])).toBe(800)
  })
})
