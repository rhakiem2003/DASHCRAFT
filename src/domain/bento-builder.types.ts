export type BuilderTileKind = 'saldo' | 'masuk' | 'keluar' | 'grafik' | 'transaksi'

export interface BuilderTile {
  id: string
  kind: BuilderTileKind
  title: string
  /** Span in grid cells (1-based position). */
  w: number
  h: number
  col: number
  row: number
}

export interface BentoLayoutDoc {
  id: string
  name: string
  tiles: BuilderTile[]
  createdAt: string
  updatedAt: string
}