import type { BentoLayoutDoc, BuilderTile, BuilderTileKind } from '@/domain/bento-builder.types'
import type { BentoSpan, DashboardWidget } from '@/domain/dashboard.types'
import { clampSpan } from '@/services/bento.service'

export const BB_COLS = 4
export const BB_MIN_ROWS = 3
export const BB_MAX_ROWS = 12
export const BB_MAX_W = 4
export const BB_MAX_H = 6

export interface PaletteEntry {
  kind: BuilderTileKind
  label: string
  hint: string
  w: number
  h: number
}

export const BB_PALETTE: PaletteEntry[] = [
  { kind: 'saldo', label: 'SALDO', hint: 'KPI selisih masuk dan keluar', w: 2, h: 1 },
  { kind: 'masuk', label: 'MASUK', hint: 'KPI total pemasukan', w: 2, h: 1 },
  { kind: 'keluar', label: 'KELUAR', hint: 'KPI total pengeluaran', w: 2, h: 1 },
  { kind: 'grafik', label: 'GRAFIK', hint: 'Grafik tren bulanan', w: 2, h: 2 },
  { kind: 'transaksi', label: 'TRANSAKSI', hint: 'Tabel transaksi terbaru', w: 2, h: 1 },
]

export function paletteEntry(kind: BuilderTileKind): PaletteEntry {
  return BB_PALETTE.find((entry) => entry.kind === kind) ?? BB_PALETTE[0]
}

export function isKpiKind(kind: BuilderTileKind): boolean {
  return kind === 'saldo' || kind === 'masuk' || kind === 'keluar'
}

export function gridRows(tiles: BuilderTile[]): number {
  let rows = BB_MIN_ROWS
  for (const tile of tiles) rows = Math.max(rows, tile.row + tile.h - 1)
  return Math.min(BB_MAX_ROWS, rows)
}

export function tilesOverlap(a: BuilderTile, b: BuilderTile): boolean {
  return a.col < b.col + b.w && b.col < a.col + a.w && a.row < b.row + b.h && b.row < a.row + a.h
}

export function clampTile(tile: BuilderTile): BuilderTile {
  const w = Math.min(BB_MAX_W, Math.max(1, Math.round(tile.w)))
  const h = Math.min(BB_MAX_H, Math.max(1, Math.round(tile.h)))
  const col = Math.min(BB_COLS - w + 1, Math.max(1, Math.round(tile.col)))
  const row = Math.min(BB_MAX_ROWS - h + 1, Math.max(1, Math.round(tile.row)))
  return { ...tile, w, h, col, row }
}

/** First free slot scanning row-major from a preferred origin; grows rows if needed. */
export function findFreeSlot(tiles: BuilderTile[], w: number, h: number, fromCol = 1, fromRow = 1): { col: number; row: number } | null {
  const others = tiles
  for (let row = fromRow; row <= BB_MAX_ROWS - h + 1; row += 1) {
    const startCol = row === fromRow ? fromCol : 1
    for (let col = startCol; col <= BB_COLS - w + 1; col += 1) {
      const probe = clampTile({ id: 'probe', kind: 'saldo', title: '', w, h, col, row })
      if (!others.some((tile) => tilesOverlap(tile, probe))) return { col: probe.col, row: probe.row }
    }
  }
  return null
}

export function createTile(kind: BuilderTileKind, col: number, row: number, title?: string): BuilderTile {
  const entry = paletteEntry(kind)
  return clampTile({
    id: crypto.randomUUID(),
    kind,
    title: title ?? defaultTitle(kind),
    w: entry.w,
    h: entry.h,
    col,
    row,
  })
}

export function defaultTitle(kind: BuilderTileKind): string {
  switch (kind) {
    case 'saldo': return 'Saldo'
    case 'masuk': return 'Pemasukan'
    case 'keluar': return 'Pengeluaran'
    case 'grafik': return 'Grafik Tren'
    case 'transaksi': return 'Transaksi Terbaru'
  }
}

/** Move a tile to a target cell, resolving collisions by sliding to the nearest free slot. */
export function moveTile(tiles: BuilderTile[], id: string, col: number, row: number): BuilderTile[] {
  const tile = tiles.find((candidate) => candidate.id === id)
  if (!tile) return tiles
  const rest = tiles.filter((candidate) => candidate.id !== id)
  const target = clampTile({ ...tile, col, row })
  const slot = findFreeSlot(rest, target.w, target.h, target.col, target.row)
  if (!slot) return tiles
  return tiles.map((candidate) => (candidate.id === id ? { ...candidate, col: slot.col, row: slot.row } : candidate))
}

/** Menukar posisi & ukuran dua tile sekaligus sehingga grid tetap bebas tumpang tindih. */
export function swapTiles(tiles: BuilderTile[], aId: string, bId: string): BuilderTile[] {
  const a = tiles.find((tile) => tile.id === aId)
  const b = tiles.find((tile) => tile.id === bId)
  if (!a || !b || a.id === b.id) return tiles
  return tiles.map((tile) => {
    if (tile.id === a.id) return { ...tile, col: b.col, row: b.row, w: b.w, h: b.h }
    if (tile.id === b.id) return { ...tile, col: a.col, row: a.row, w: a.w, h: a.h }
    return tile
  })
}

/** Resize a tile, shrinking back until it no longer collides with neighbours. */
export function resizeTile(tiles: BuilderTile[], id: string, w: number, h: number): BuilderTile[] {
  const tile = tiles.find((candidate) => candidate.id === id)
  if (!tile) return tiles
  const rest = tiles.filter((candidate) => candidate.id !== id)
  let next = clampTile({ ...tile, w, h })
  while (rest.some((other) => tilesOverlap(other, next)) && (next.w > 1 || next.h > 1)) {
    next = next.h > 1 ? clampTile({ ...next, h: next.h - 1 }) : clampTile({ ...next, w: next.w - 1 })
  }
  if (rest.some((other) => tilesOverlap(other, next))) return tiles
  return tiles.map((candidate) => (candidate.id === id ? next : candidate))
}

export function addTileAt(tiles: BuilderTile[], kind: BuilderTileKind, col: number, row: number): BuilderTile[] | null {
  const entry = paletteEntry(kind)
  const slot = findFreeSlot(tiles, entry.w, entry.h, col, row)
  if (!slot) return null
  return [...tiles, createTile(kind, slot.col, slot.row)]
}

export function seedTiles(): BuilderTile[] {
  return [
    { id: crypto.randomUUID(), kind: 'grafik', title: 'Grafik Utama', w: 2, h: 3, col: 1, row: 1 },
    { id: crypto.randomUUID(), kind: 'saldo', title: 'Saldo', w: 2, h: 1, col: 3, row: 1 },
    { id: crypto.randomUUID(), kind: 'masuk', title: 'Pemasukan', w: 2, h: 1, col: 3, row: 2 },
  ]
}

export function recommendationTiles(id: 'metrics-row' | 'chart-kpi'): BuilderTile[] {
  if (id === 'metrics-row') {
    return [
      { id: crypto.randomUUID(), kind: 'saldo', title: 'Saldo', w: 1, h: 1, col: 1, row: 1 },
      { id: crypto.randomUUID(), kind: 'masuk', title: 'Pemasukan', w: 1, h: 1, col: 2, row: 1 },
      { id: crypto.randomUUID(), kind: 'keluar', title: 'Pengeluaran', w: 1, h: 1, col: 3, row: 1 },
      { id: crypto.randomUUID(), kind: 'transaksi', title: 'Transaksi', w: 1, h: 1, col: 4, row: 1 },
      { id: crypto.randomUUID(), kind: 'grafik', title: 'Grafik Tren', w: 4, h: 2, col: 1, row: 2 },
    ]
  }
  return [
    { id: crypto.randomUUID(), kind: 'grafik', title: 'Grafik Utama', w: 2, h: 3, col: 1, row: 1 },
    { id: crypto.randomUUID(), kind: 'saldo', title: 'Saldo', w: 2, h: 1, col: 3, row: 1 },
    { id: crypto.randomUUID(), kind: 'masuk', title: 'Pemasukan', w: 2, h: 1, col: 3, row: 2 },
    { id: crypto.randomUUID(), kind: 'keluar', title: 'Pengeluaran', w: 2, h: 1, col: 3, row: 3 },
  ]
}

export function sanitizeTiles(value: unknown): BuilderTile[] {
  if (!Array.isArray(value)) return []
  const tiles: BuilderTile[] = []
  for (const item of value) {
    if (typeof item !== 'object' || item === null) continue
    const record = item as Record<string, unknown>
    const kind = record.kind
    if (kind !== 'saldo' && kind !== 'masuk' && kind !== 'keluar' && kind !== 'grafik' && kind !== 'transaksi') continue
    if (typeof record.w !== 'number' || typeof record.h !== 'number') continue
    if (typeof record.col !== 'number' || typeof record.row !== 'number') continue
    tiles.push(clampTile({
      id: typeof record.id === 'string' ? record.id : crypto.randomUUID(),
      kind,
      title: typeof record.title === 'string' && record.title.trim() ? record.title : defaultTitle(kind),
      w: record.w,
      h: record.h,
      col: record.col,
      row: record.row,
    }))
  }
  return tiles
}

export function seedLayouts(): BentoLayoutDoc[] {
  const now = new Date().toISOString()
  // Fixed ids keep seeding idempotent if the init effect runs twice (StrictMode).
  return [
    { id: 'seed-layout-v1', name: 'Layout v1', tiles: recommendationTiles('metrics-row'), createdAt: now, updatedAt: now },
    { id: 'seed-ecommerce-dashboard', name: 'Ecommerce Dashboard', tiles: recommendationTiles('chart-kpi'), createdAt: now, updatedAt: now },
  ]
}

/**
 * Transfer the builder arrangement onto a dashboard's existing widgets without
 * dropping any: KPI tiles map to KPI widgets and chart/table tiles to chart
 * widgets, in reading order. The 4-column builder grid scales to the dashboard's
 * 12 columns and every widget receives a pinned placement so the dashboard
 * reproduces the designed arrangement instead of re-packing it.
 */
export function applyTilesToWidgets(tiles: BuilderTile[], widgets: DashboardWidget[]): DashboardWidget[] {
  const reading = [...tiles].sort((a, b) => a.row - b.row || a.col - b.col)
  const kpiTiles = reading.filter((tile) => isKpiKind(tile.kind))
  const chartTiles = reading.filter((tile) => !isKpiKind(tile.kind))
  const spanFor = (tile: BuilderTile): BentoSpan =>
    clampSpan({ w: tile.w * 3, h: tile.h, colStart: (tile.col - 1) * 3 + 1, rowStart: tile.row })
  const kpis = widgets.filter((widget) => widget.kind === 'kpi')
  const charts = widgets.filter((widget) => widget.kind === 'chart')
  const nextKpis = kpis.map((widget, index) => (kpiTiles[index] ? { ...widget, span: spanFor(kpiTiles[index]!) } : widget))
  const nextCharts = charts.map((widget, index) => (chartTiles[index] ? { ...widget, span: spanFor(chartTiles[index]!) } : widget))
  const ordered = [...nextKpis, ...nextCharts]
  // Widget ekstra (tanpa tile padanan) diparkir di baris baru agar semua widget
  // tetap punya posisi terpaku dan komposisi terpaku aktif.
  let cursor = reading.reduce((max, tile) => Math.max(max, tile.row + tile.h - 1), 0) + 1
  const withPins = ordered.map((widget) => {
    if (widget.span?.colStart !== undefined && widget.span?.rowStart !== undefined) return widget
    const h = widget.kind === 'kpi' ? 1 : 3
    const span = clampSpan({ w: 12, h, colStart: 1, rowStart: cursor })
    cursor += h
    return { ...widget, span }
  })
  return withPins.map((widget, index) => ({ ...widget, order: index }))
}