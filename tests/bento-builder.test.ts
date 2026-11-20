import { describe, expect, it } from 'vitest'
import type { BuilderTile } from '@/domain/bento-builder.types'
import {
  BB_COLS,
  BB_MAX_ROWS,
  addTileAt,
  clampTile,
  findFreeSlot,
  gridRows,
  moveTile,
  recommendationTiles,
  resizeTile,
  sanitizeTiles,
  seedTiles,
  tilesOverlap,
} from '@/features/bento-builder/bento-builder.service'

function tile(partial: Partial<BuilderTile> & Pick<BuilderTile, 'col' | 'row'>): BuilderTile {
  return {
    id: partial.id ?? `t-${partial.col}-${partial.row}`,
    kind: partial.kind ?? 'saldo',
    title: partial.title ?? 'Tes',
    w: partial.w ?? 1,
    h: partial.h ?? 1,
    col: partial.col,
    row: partial.row,
  }
}

function expectNoOverlap(tiles: BuilderTile[]) {
  for (let i = 0; i < tiles.length; i += 1) {
    for (let j = i + 1; j < tiles.length; j += 1) {
      expect(tilesOverlap(tiles[i], tiles[j])).toBe(false)
    }
  }
}

function expectInsideGrid(tiles: BuilderTile[]) {
  for (const item of tiles) {
    expect(item.col).toBeGreaterThanOrEqual(1)
    expect(item.row).toBeGreaterThanOrEqual(1)
    expect(item.col + item.w - 1).toBeLessThanOrEqual(BB_COLS)
    expect(item.row + item.h - 1).toBeLessThanOrEqual(BB_MAX_ROWS)
  }
}

describe('bento-builder grid engine', () => {
  it('clamps tiles inside the 4-column grid', () => {
    const clamped = clampTile(tile({ col: 9, row: 99, w: 7, h: 9 }))
    expect(clamped.w).toBe(4)
    expect(clamped.h).toBe(6)
    expect(clamped.col).toBe(1)
    expect(clamped.row).toBe(BB_MAX_ROWS - 6 + 1)
    const tiny = clampTile(tile({ col: 0, row: -3, w: 0, h: -2 }))
    expect(tiny.w).toBe(1)
    expect(tiny.h).toBe(1)
    expect(tiny.col).toBe(1)
    expect(tiny.row).toBe(1)
  })

  it('detects overlap only for intersecting spans', () => {
    const a = tile({ col: 1, row: 1, w: 2, h: 2 })
    expect(tilesOverlap(a, tile({ col: 2, row: 2 }))).toBe(true)
    expect(tilesOverlap(a, tile({ col: 3, row: 1 }))).toBe(false)
    expect(tilesOverlap(a, tile({ col: 1, row: 3 }))).toBe(false)
  })

  it('keeps a minimum of 3 rows and grows with tiles', () => {
    expect(gridRows([])).toBe(3)
    expect(gridRows([tile({ col: 1, row: 1, h: 5 })])).toBe(5)
  })

  it('finds the first free slot row-major from the preferred origin', () => {
    const occupied = [tile({ col: 1, row: 1, w: 2, h: 1 })]
    expect(findFreeSlot(occupied, 2, 1, 1, 1)).toEqual({ col: 3, row: 1 })
    expect(findFreeSlot(occupied, 4, 1, 1, 1)).toEqual({ col: 1, row: 2 })
    expect(findFreeSlot(occupied, 2, 1, 3, 1)).toEqual({ col: 3, row: 1 })
  })

  it('adds a widget at the drop cell, sliding past occupied cells', () => {
    const tiles = [tile({ col: 1, row: 1, w: 2, h: 1 })]
    const next = addTileAt(tiles, 'masuk', 1, 1)
    expect(next).not.toBeNull()
    expect(next).toHaveLength(2)
    expect(next![1].col).toBe(3)
    expect(next![1].row).toBe(1)
    expectNoOverlap(next!)
  })

  it('moves a tile to the target and resolves collisions to a free slot', () => {
    const target = tile({ id: 'mover', col: 1, row: 3, w: 2, h: 1 })
    const blocker = tile({ id: 'blocker', col: 1, row: 1, w: 2, h: 1 })
    const next = moveTile([target, blocker], 'mover', 1, 1)
    const moved = next.find((item) => item.id === 'mover')!
    expect(moved.col).toBe(3)
    expect(moved.row).toBe(1)
    expectNoOverlap(next)
    expectInsideGrid(next)
  })

  it('resizes by shrinking back until collisions clear', () => {
    const growing = tile({ id: 'grow', col: 1, row: 1, w: 2, h: 1 })
    const blocker = tile({ id: 'block', col: 1, row: 2, w: 4, h: 1 })
    const next = resizeTile([growing, blocker], 'grow', 4, 4)
    const resized = next.find((item) => item.id === 'grow')!
    expect(resized.h).toBe(1)
    expect(resized.w).toBe(4)
    expectNoOverlap(next)
  })

  it('keeps seed and recommendation layouts inside the grid without overlap', () => {
    for (const tiles of [seedTiles(), recommendationTiles('metrics-row'), recommendationTiles('chart-kpi')]) {
      expectInsideGrid(tiles)
      expectNoOverlap(tiles)
      expect(tiles.length).toBeGreaterThan(0)
    }
  })

  it('sanitizes stored tiles, dropping invalid entries and clamping the rest', () => {
    const raw = [
      tile({ col: 9, row: 9, w: 9, h: 9 }),
      { kind: 'unknown', w: 1, h: 1, col: 1, row: 1 },
      { kind: 'grafik', w: '2', h: 2, col: 1, row: 1 },
      null,
      { kind: 'masuk', w: 2, h: 1, col: 3, row: 2, title: '  ' },
    ]
    const cleaned = sanitizeTiles(raw)
    expect(cleaned).toHaveLength(2)
    expect(cleaned[0].col + cleaned[0].w - 1).toBeLessThanOrEqual(BB_COLS)
    expect(cleaned[1].title).toBe('Pemasukan')
    expect(sanitizeTiles('bukan array')).toEqual([])
  })
})