import { useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowLeftRight, LayoutGrid, MoveDiagonal } from 'lucide-react'
import type { BuilderTile } from '@/domain/bento-builder.types'
import { cn } from '@/lib/utils'
import { BB_COLS, gridRows } from '../bento-builder.service'
import { TileContent, type PreviewDataState } from './TileContent'

const BB_ROW_PX = 104

interface BuilderCanvasProps {
  tiles: BuilderTile[]
  selectedId: string | null
  preview: boolean
  swapMode: boolean
  swapSourceId: string | null
  data: PreviewDataState
  onRetry: () => void
  onSelect: (id: string | null) => void
  onSwapPick: (id: string) => void
  onResizeStart: (id: string) => void
  onResize: (id: string, w: number, h: number) => void
  onResizeEnd: () => void
  onApplyRecommendation: (id: 'metrics-row' | 'chart-kpi') => void
}

interface ResizeSession {
  id: string
  x: number
  y: number
  w: number
  h: number
  cellW: number
}

export function BuilderCanvas({
  tiles,
  selectedId,
  preview,
  swapMode,
  swapSourceId,
  data,
  onRetry,
  onSelect,
  onSwapPick,
  onResizeStart,
  onResize,
  onResizeEnd,
  onApplyRecommendation,
}: BuilderCanvasProps) {
  const gridRef = useRef<HTMLDivElement>(null)
  const resizeRef = useRef<ResizeSession | null>(null)
  const rows = gridRows(tiles)
  const swapSource = swapSourceId ? tiles.find((tile) => tile.id === swapSourceId) : undefined

  function pickTile(id: string) {
    if (swapMode && !preview) onSwapPick(id)
    else onSelect(id)
  }

  function startResize(event: ReactPointerEvent<HTMLButtonElement>, tile: BuilderTile) {
    event.preventDefault()
    event.stopPropagation()
    const grid = gridRef.current
    if (!grid) return
    onResizeStart(tile.id)
    resizeRef.current = {
      id: tile.id,
      x: event.clientX,
      y: event.clientY,
      w: tile.w,
      h: tile.h,
      cellW: Math.max(24, grid.getBoundingClientRect().width / BB_COLS),
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveResize(event: ReactPointerEvent<HTMLButtonElement>) {
    const session = resizeRef.current
    if (!session) return
    const dw = Math.round((event.clientX - session.x) / session.cellW)
    const dh = Math.round((event.clientY - session.y) / BB_ROW_PX)
    onResize(session.id, session.w + dw, session.h + dh)
  }

  function endResize(event: ReactPointerEvent<HTMLButtonElement>) {
    resizeRef.current = null
    onResizeEnd()
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col" aria-label="Kanvas layout">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-1 pb-3">
        <h2 className="text-xl font-semibold tracking-tight">Kanvas</h2>
        <p className="text-xs text-muted-foreground tabular-nums">
          Grid: {BB_COLS} × {rows} • Snap ke grid: {preview ? 'Nonaktif' : 'Aktif'}
        </p>
      </div>
      {swapMode && !preview ? (
        <div
          role="status"
          className="mb-3 flex items-center gap-2.5 rounded-xl border border-brand/40 bg-brand-soft/60 px-3.5 py-2.5 text-xs text-foreground"
        >
          <ArrowLeftRight className="size-4 shrink-0 text-brand" aria-hidden="true" />
          {swapSource ? (
            <span>
              <strong className="font-semibold">{swapSource.title}</strong> dipilih sebagai tile pertama. Klik tile kedua untuk menukar posisi &amp; ukurannya.
            </span>
          ) : (
            <span>Mode tukar aktif. Klik tile pertama, lalu tile kedua untuk menukar posisi &amp; ukurannya. Esc untuk keluar.</span>
          )}
        </div>
      ) : null}
      <div className="bb-scroll min-h-0 flex-1 overflow-auto rounded-2xl border border-border bg-card/40 p-3">
        <div
          ref={gridRef}
          className="bb-canvas-grid relative"
          style={{
            gridTemplateColumns: `repeat(${BB_COLS}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${rows}, ${BB_ROW_PX}px)`,
            backgroundSize: `calc(100% / ${BB_COLS}) ${BB_ROW_PX}px`,
            display: 'grid',
          }}
          onClick={() => onSelect(null)}
        >
          {tiles.map((tile) => (
            <div
              key={tile.id}
              className="relative min-w-0"
              style={{ gridColumn: `${tile.col} / span ${tile.w}`, gridRow: `${tile.row} / span ${tile.h}` }}
            >
              {swapSourceId === tile.id && !preview ? (
                <span className="absolute -top-2 left-3 z-10 rounded-full bg-brand px-2 py-0.5 text-[10px] font-semibold text-white">
                  Tile 1
                </span>
              ) : null}
              <div
                role="button"
                tabIndex={0}
                aria-label={`Tile ${tile.title}, ukuran ${tile.w} kali ${tile.h}`}
                aria-pressed={selectedId === tile.id}
                onClick={(event) => {
                  event.stopPropagation()
                  pickTile(tile.id)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    pickTile(tile.id)
                  }
                }}
                className={cn(
                  'bb-tile absolute inset-1.5 flex flex-col overflow-hidden rounded-xl border border-border bg-card text-left shadow-sm outline-none',
                  !preview && 'cursor-pointer',
                  selectedId === tile.id && !preview && 'bb-tile-selected',
                  swapMode && !preview && 'hover:border-brand/60',
                  swapSourceId === tile.id && !preview && 'bb-tile-swap-source',
                  'focus-visible:ring-2 focus-visible:ring-brand/50',
                )}
              >
                {preview ? (
                  <TileContent tile={tile} data={data} onRetry={onRetry} />
                ) : (
                  <>
                    <span className="pointer-events-none flex shrink-0 items-center justify-between gap-2 px-2.5 pt-1.5 pb-0.5">
                      <ArrowLeftRight
                        className={cn('size-3.5', swapMode ? 'text-brand' : 'text-transparent')}
                        aria-hidden="true"
                      />
                      <span className="rounded-md border border-border bg-background px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-foreground">
                        {tile.w}×{tile.h}
                      </span>
                    </span>
                    <span className="flex min-h-0 flex-1 flex-col">
                      <TileContent tile={tile} data={data} onRetry={onRetry} />
                    </span>
                  </>
                )}
              </div>
              {!preview ? (
                <button
                  type="button"
                  aria-label={`Ubah ukuran ${tile.title}`}
                  className="bb-resize-handle absolute -bottom-1.5 -right-1.5 z-10 rounded-md border border-border bg-card p-1 text-muted-foreground/70 shadow-sm hover:bg-secondary hover:text-foreground"
                  onPointerDown={(event) => startResize(event, tile)}
                  onPointerMove={moveResize}
                  onPointerUp={endResize}
                  onPointerCancel={endResize}
                  onClick={(event) => event.stopPropagation()}
                >
                  <MoveDiagonal className="size-3.5" />
                </button>
              ) : null}
            </div>
          ))}

          {tiles.length === 0 && !preview ? (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center">
              <LayoutGrid className="size-8 text-muted-foreground/40" />
              <p className="text-sm font-medium">Kanvas kosong</p>
              <p className="max-w-xs text-xs text-muted-foreground">
                Klik widget di palet untuk menambahkannya ke kanvas, atau mulai dari rekomendasi susunan.
              </p>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  onApplyRecommendation('chart-kpi')
                }}
                className="rounded-lg border border-brand/40 bg-brand-soft px-3 py-1.5 text-xs font-medium text-brand hover:bg-brand/15"
              >
                Mulai dari rekomendasi
              </button>
            </div>
          ) : null}
        </div>
      </div>
      {preview ? (
        <p className="px-1 pt-2 text-[11px] text-muted-foreground">
          Pratinjau memakai data contoh sales_sample.csv. Layout yang Anda simpan dapat dipakai ulang kapan saja.
        </p>
      ) : null}
    </section>
  )
}