import { describe, expect, it } from 'vitest'
import type { BuilderTile } from '@/domain/bento-builder.types'
import type { DashboardWidget } from '@/domain/dashboard.types'
import { swapTiles, tilesOverlap } from '@/features/bento-builder/bento-builder.service'
import { composeBentoLayout, swapWidgetSlots } from '@/services/bento.service'
import { buildTableDataset } from '@/services/file-import.service'
import { createDefaultChartWidget, createDefaultKpiWidget } from '@/state/dashboard-widgets'

function tile(partial: Partial<BuilderTile> & Pick<BuilderTile, 'id' | 'col' | 'row' | 'w' | 'h'>): BuilderTile {
  return {
    kind: partial.kind ?? 'saldo',
    title: partial.title ?? partial.id,
    ...partial,
  }
}

function expectNoOverlap(tiles: BuilderTile[]) {
  for (let i = 0; i < tiles.length; i += 1) {
    for (let j = i + 1; j < tiles.length; j += 1) {
      expect(tilesOverlap(tiles[i], tiles[j])).toBe(false)
    }
  }
}

describe('swapTiles (BentoBuilder)', () => {
  const a = tile({ id: 'a', col: 1, row: 1, w: 2, h: 3, kind: 'grafik', title: 'Grafik Utama' })
  const b = tile({ id: 'b', col: 3, row: 1, w: 2, h: 1, title: 'Saldo' })
  const c = tile({ id: 'c', col: 3, row: 2, w: 2, h: 1, title: 'Pemasukan' })

  it('menukar posisi dan ukuran sekaligus (rect penuh)', () => {
    const next = swapTiles([a, b, c], 'a', 'b')
    const na = next.find((item) => item.id === 'a')!
    const nb = next.find((item) => item.id === 'b')!
    expect(na).toMatchObject({ col: 3, row: 1, w: 2, h: 1 })
    expect(nb).toMatchObject({ col: 1, row: 1, w: 2, h: 3 })
    expect(next.find((item) => item.id === 'c')).toEqual(c)
    expectNoOverlap(next)
  })

  it('tidak mengubah array asal dan mengembalikan array yang sama untuk id tidak valid', () => {
    const original = [a, b, c]
    expect(swapTiles(original, 'a', 'a')).toBe(original)
    expect(swapTiles(original, 'a', 'tidak-ada')).toBe(original)
    swapTiles(original, 'a', 'b')
    expect(original[0]).toEqual(a)
    expect(original[1]).toEqual(b)
  })

  it('tukar berulang tetap bebas tumpang tindih', () => {
    let tiles = [a, b, c]
    tiles = swapTiles(tiles, 'a', 'b')
    tiles = swapTiles(tiles, 'b', 'c')
    tiles = swapTiles(tiles, 'a', 'c')
    expectNoOverlap(tiles)
    expect(tiles).toHaveLength(3)
  })
})

describe('swapWidgetSlots (dashboard bento)', () => {
  async function pinnedWidgets(): Promise<DashboardWidget[]> {
    const dataset = await buildTableDataset({
      fileName: 'produk.csv',
      fileType: 'csv',
      tableTitle: 'Sheet1',
      columns: ['Produk', 'Terjual'],
      rows: [
        ['Kopi', 120],
        ['Teh', 90],
      ],
    })
    const kpi = { ...createDefaultKpiWidget(dataset.columns, 0), id: 'w-k1', order: 0, span: { w: 6, h: 1, colStart: 7, rowStart: 1 } }
    const chart = { ...createDefaultChartWidget(dataset.columns, 1), id: 'w-c1', order: 1, span: { w: 6, h: 3, colStart: 1, rowStart: 1 } }
    return [kpi, chart]
  }

  it('mode grid: menukar urutan dan span (posisi pinned ikut bertukar)', async () => {
    const widgets = await pinnedWidgets()
    const next = swapWidgetSlots(widgets, 'w-k1', 'w-c1')
    expect(next.map((widget) => widget.id)).toEqual(['w-c1', 'w-k1'])
    const kpi = next.find((widget) => widget.id === 'w-k1')!
    const chart = next.find((widget) => widget.id === 'w-c1')!
    expect(kpi.order).toBe(1)
    expect(chart.order).toBe(0)
    expect(kpi.span).toEqual({ w: 6, h: 3, colStart: 1, rowStart: 1 })
    expect(chart.span).toEqual({ w: 6, h: 1, colStart: 7, rowStart: 1 })

    const placements = composeBentoLayout(next, 'default')
    expect(placements.get('w-k1')).toMatchObject({ colStart: 1, rowStart: 1, w: 6, h: 3 })
    expect(placements.get('w-c1')).toMatchObject({ colStart: 7, rowStart: 1, w: 6, h: 1 })
  })

  it('mode stacked: hanya menukar urutan, span tetap', async () => {
    const widgets = await pinnedWidgets()
    const next = swapWidgetSlots(widgets, 'w-k1', 'w-c1', true)
    const kpi = next.find((widget) => widget.id === 'w-k1')!
    const chart = next.find((widget) => widget.id === 'w-c1')!
    expect(kpi.order).toBe(1)
    expect(chart.order).toBe(0)
    expect(kpi.span).toEqual(widgets[0].span)
    expect(chart.span).toEqual(widgets[1].span)
  })

  it('id sama atau tidak ditemukan mengembalikan array yang sama', async () => {
    const widgets = await pinnedWidgets()
    expect(swapWidgetSlots(widgets, 'w-k1', 'w-k1')).toBe(widgets)
    expect(swapWidgetSlots(widgets, 'w-k1', 'hilang')).toBe(widgets)
  })
})