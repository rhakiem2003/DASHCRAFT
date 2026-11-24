import { describe, expect, it } from 'vitest'
import type { DashboardWidget, FreeformPos } from '@/domain/dashboard.types'
import { ensureFreeformPositions, findFreeformAlignment, getFreeformCanvasHeight, snapFreeformToGrid, stackFreeformWidgetsForMobile, canFitFreeformDashboard } from '@/services/freeform-layout.service'

function kpi(id: string, freeformPos?: FreeformPos): DashboardWidget {
  return {
    id, title: id, kind: 'kpi', visible: true, order: 0, metric: 'count',
    numberFormat: 'integer', freeformPos,
  }
}

function chart(id: string, freeformPos?: FreeformPos, chartType: 'bar' | 'heatmap' | 'table' = 'bar'): DashboardWidget {
  return {
    id, title: id, kind: 'chart', visible: true, order: 0, chartType,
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

  it('gives new heatmap and table charts a wide shared row without moving saved widgets', () => {
    const saved = [
      kpi('kpi', { x: 400, y: 20, w: 460, h: 140 }),
      chart('line', { x: 20, y: 20, w: 360, h: 280 }),
      chart('bar', { x: 880, y: 20, w: 300, h: 280 }),
    ]
    const result = ensureFreeformPositions([
      ...saved,
      chart('heatmap', undefined, 'heatmap'),
      chart('table', undefined, 'table'),
    ])

    expect(result.slice(0, 3).map((widget) => widget.freeformPos)).toEqual(saved.map((widget) => widget.freeformPos))
    expect(result[3].freeformPos).toEqual({ x: 400, y: 320, w: 780, h: 360 })
    expect(result[4].freeformPos).toEqual({ x: 400, y: 700, w: 780, h: 360 })
    expect(result[3].freeformPos!.y).toBeGreaterThanOrEqual(300)
    expect(result[4].freeformPos!.y).toBeGreaterThan(result[3].freeformPos!.y + result[3].freeformPos!.h)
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

  it('uses one-screen mode only when cards can retain a readable minimum scale', () => {
    const standardDashboard = [
      kpi('kpi-1'),
      kpi('kpi-2'),
      kpi('kpi-3'),
      chart('chart-1'),
      chart('chart-2'),
      chart('chart-3'),
      chart('chart-4'),
    ]
    expect(canFitFreeformDashboard(standardDashboard, 500, 0.55)).toBe(true)
    expect(canFitFreeformDashboard(standardDashboard, 400, 0.55)).toBe(false)

    const denseDashboard = [
      ...standardDashboard,
      chart('heatmap', undefined, 'heatmap'),
      chart('table', undefined, 'table'),
    ]
    expect(canFitFreeformDashboard(denseDashboard, 500, 0.55)).toBe(false)
  })
})
