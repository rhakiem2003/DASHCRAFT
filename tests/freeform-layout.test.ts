import { describe, expect, it } from 'vitest'
import type { DashboardWidget, FreeformPos } from '@/domain/dashboard.types'
import { appendWidgetHistoryCheckpoint, areWidgetSnapshotsEqual, ensureFreeformPositions, findFreeformAlignment, getFreeformCanvasHeight, snapFreeformToGrid, stackFreeformWidgetsForMobile, canFitFreeformDashboard, applyFreeformPreset } from '@/services/freeform-layout.service'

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
  it('compares the entire widget snapshot so same-ID content and position edits are preserved by undo', () => {
    const initial = [chart('chart-1', { x: 20, y: 20, w: 360, h: 280 })]
    const titleEdited = [{ ...initial[0]!, title: 'Penjualan per Bulan' }]
    const moved = [{ ...initial[0]!, freeformPos: { x: 100, y: 40, w: 360, h: 280 } }]

    expect(areWidgetSnapshotsEqual(initial, structuredClone(initial))).toBe(true)
    expect(areWidgetSnapshotsEqual(initial, titleEdited)).toBe(false)
    expect(areWidgetSnapshotsEqual(initial, moved)).toBe(false)
  })

  it('makes an external widget edit immediately undoable', () => {
    const original = [chart('chart-1', { x: 20, y: 20, w: 360, h: 280 })]
    const externallyEdited = [{ ...original[0]!, title: 'Penjualan per Bulan' }]
    const checkpoint = appendWidgetHistoryCheckpoint([original], 0, externallyEdited)

    expect(checkpoint.index).toBe(1)
    expect(checkpoint.history).toHaveLength(2)
    // The very next Undo resolves to the state before the external editor update.
    expect(checkpoint.history[checkpoint.index - 1]).toEqual(original)
  })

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

  it('recalculates Freeform coordinates when each built-in preset is applied', () => {
    const original = [
      kpi('kpi-1', { x: 20, y: 800, w: 360, h: 140 }),
      kpi('kpi-2', { x: 400, y: 800, w: 460, h: 140 }),
      kpi('kpi-3', { x: 880, y: 800, w: 300, h: 140 }),
      chart('chart-1', { x: 20, y: 1100, w: 360, h: 280 }),
      chart('chart-2', { x: 400, y: 1100, w: 460, h: 280 }),
      chart('chart-3', { x: 880, y: 1100, w: 300, h: 280 }),
      { id: 'note', title: 'Catatan', kind: 'textbox' as const, content: 'Catatan uji', visible: true, order: 6, freeformPos: { x: 880, y: 1500, w: 300, h: 180 } },
    ]
    const presets = ['default', 'besar-kiri', 'besar-kanan', 'besar-atas', 'kpi-fokus'] as const
    const layouts = presets.map((preset) => applyFreeformPreset(original, preset))
    const signatures = layouts.map((layout) =>
      layout.map((widget) => {
        const pos = widget.freeformPos!
        return [pos.x, pos.y, pos.w, pos.h].join(',')
      }).join('|'),
    )

    expect(new Set(signatures).size).toBe(presets.length)
    for (const layout of layouts) {
      expect(layout.every((widget) => widget.freeformPos?.w && widget.freeformPos?.h)).toBe(true)
      expect(layout.find((widget) => widget.id === 'note')?.freeformPos).not.toEqual(original[6].freeformPos)

      const positions = layout.map((widget) => widget.freeformPos!)
      for (let left = 0; left < positions.length; left += 1) {
        for (let right = left + 1; right < positions.length; right += 1) {
          const a = positions[left]!
          const b = positions[right]!
          const overlaps = a.x < b.x + b.w && a.x + a.w > b.x
            && a.y < b.y + b.h && a.y + a.h > b.y
          expect(overlaps, `${layout[left]!.id} overlaps ${layout[right]!.id}`).toBe(false)
        }
      }
    }

    const largeLeft = applyFreeformPreset(original, 'besar-kiri')
    const leftHero = largeLeft.find((widget) => widget.id === 'chart-1')!.freeformPos!
    const leftCompanion = largeLeft.find((widget) => widget.id === 'chart-2')!.freeformPos!
    expect(leftHero.x).toBeLessThan(leftCompanion.x)
    expect(leftHero.w).toBeGreaterThan(leftCompanion.w)

    const largeRight = applyFreeformPreset(original, 'besar-kanan')
    const rightHero = largeRight.find((widget) => widget.id === 'chart-1')!.freeformPos!
    const rightCompanion = largeRight.find((widget) => widget.id === 'chart-2')!.freeformPos!
    expect(rightHero.x).toBeGreaterThan(rightCompanion.x)
    expect(rightHero.w).toBeGreaterThan(rightCompanion.w)

    const largeTop = applyFreeformPreset(original, 'besar-atas')
    expect(largeTop.find((widget) => widget.id === 'chart-1')!.freeformPos!.y).toBe(20)
    expect(largeTop.find((widget) => widget.id === 'kpi-1')!.freeformPos!.y).toBeGreaterThan(20)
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
