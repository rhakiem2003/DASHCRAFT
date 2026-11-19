import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ArrowLeftRight, Check, Eye, EyeOff, LineChart, Loader2, Pencil, Plus, Redo2, SquarePen, Undo2 } from 'lucide-react'
import { toast } from 'sonner'
import type { BentoLayoutDoc, BuilderTile, BuilderTileKind } from '@/domain/bento-builder.types'
import type { Dashboard } from '@/domain/dashboard.types'
import { EMPTY_FILTER_STATE } from '@/domain/filter.types'
import { db } from '@/db/database'
import { loadDashboardWorkspace, saveWorkspace } from '@/db/persistence.service'
import { useDashboardStore } from '@/state/dashboard-store'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { buildTableDataset } from '@/services/file-import.service'
import {
  addTileAt,
  applyTilesToWidgets,
  findFreeSlot,
  moveTile,
  recommendationTiles,
  resizeTile,
  sanitizeTiles,
  seedLayouts,
  seedTiles,
  swapTiles,
} from '../bento-builder.service'
import { BuilderCanvas } from '../components/BuilderCanvas'
import { InspectorPanel, LayoutsPanel, RecommendationsPanel, WidgetPalette } from '../components/BuilderPanels'
import type { PreviewDataState } from '../components/TileContent'

const HISTORY_LIMIT = 50

export function BentoBuilderPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const sourceDashboardId = searchParams.get('dashboard')
  const store = useDashboardStore()
  const [tiles, setTiles] = useState<BuilderTile[]>(() => seedTiles())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [preview, setPreview] = useState(false)
  const [swapMode, setSwapMode] = useState(false)
  const [swapSourceId, setSwapSourceId] = useState<string | null>(null)
  const [name, setName] = useState('Layout Saya')
  const [loadedLayoutId, setLoadedLayoutId] = useState<string | null>(null)
  const [layouts, setLayouts] = useState<BentoLayoutDoc[]>([])
  const [selectedLayoutId, setSelectedLayoutId] = useState<string | null>(null)
  const [data, setData] = useState<PreviewDataState>({ status: 'idle' })
  const dataRequestedRef = useRef(false)
  const [, setHistoryTick] = useState(0)
  const [applying, setApplying] = useState(false)

  const tilesRef = useRef(tiles)
  tilesRef.current = tiles
  const pastRef = useRef<BuilderTile[][]>([])
  const futureRef = useRef<BuilderTile[][]>([])
  const resizeSnapshotRef = useRef<BuilderTile[] | null>(null)
  const titleSnapshotRef = useRef<BuilderTile[] | null>(null)
  const nameInputRef = useRef<HTMLInputElement>(null)

  const selectedTile = tiles.find((tile) => tile.id === selectedId) ?? null
  const canUndo = pastRef.current.length > 0
  const canRedo = futureRef.current.length > 0

  function commit(next: BuilderTile[]) {
    pushHistory(tilesRef.current)
    setTiles(next)
  }

  function pushHistory(snapshot: BuilderTile[]) {
    pastRef.current = [...pastRef.current.slice(-(HISTORY_LIMIT - 1)), snapshot]
    futureRef.current = []
    setHistoryTick((tick) => tick + 1)
  }

  function undo() {
    const previous = pastRef.current[pastRef.current.length - 1]
    if (!previous) return
    pastRef.current = pastRef.current.slice(0, -1)
    futureRef.current = [...futureRef.current, tilesRef.current]
    titleSnapshotRef.current = null
    setTiles(previous)
    setHistoryTick((tick) => tick + 1)
  }

  function redo() {
    const next = futureRef.current[futureRef.current.length - 1]
    if (!next) return
    futureRef.current = futureRef.current.slice(0, -1)
    pastRef.current = [...pastRef.current, tilesRef.current]
    titleSnapshotRef.current = null
    setTiles(next)
    setHistoryTick((tick) => tick + 1)
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
      if (!event.ctrlKey && !event.metaKey) return
      const key = event.key.toLowerCase()
      if (key === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
      } else if (key === 'y') {
        event.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // undo/redo only read refs and call setTiles, so the closure stays valid.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape') return
      setSwapSourceId(null)
      setSwapMode(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    let cancelled = false
    async function init() {
      let list = await db.bentoLayouts.toArray()
      if (list.length === 0) {
        const seeds = seedLayouts()
        await db.bentoLayouts.bulkPut(seeds)
        list = seeds
      }
      if (!cancelled) setLayouts([...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
    }
    init().catch(() => toast.error('Gagal memuat daftar layout.'))
    return () => {
      cancelled = true
    }
  }, [])

  async function refreshLayouts() {
    const list = await db.bentoLayouts.toArray()
    setLayouts([...list].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)))
  }

  const loadPreviewData = useCallback(async () => {
    setData({ status: 'loading' })
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}sample-data/sales_sample.csv`)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const text = await response.text()
      const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '')
      if (lines.length < 2) throw new Error('Data contoh kosong.')
      const columns = lines[0].split(',')
      const rows = lines.slice(1).map((line) => line.split(','))
      const dataset = await buildTableDataset({
        fileName: 'sales_sample.csv',
        fileType: 'csv',
        tableTitle: '',
        columns,
        rows,
      })
      setData({ status: 'ready', dataset })
    } catch {
      setData({ status: 'error', message: 'Gagal memuat data contoh.' })
    }
  }, [])

  // Kanvas mode edit kini ikut menampilkan data hidup, jadi data contoh dimuat
  // sekali saat halaman dibuka (bukan hanya saat masuk Pratinjau).
  useEffect(() => {
    if (dataRequestedRef.current) return
    dataRequestedRef.current = true
    void loadPreviewData()
  }, [loadPreviewData])

  function togglePreview() {
    const next = !preview
    setPreview(next)
    setSelectedId(null)
    setSwapSourceId(null)
    if (next) setSwapMode(false)
    if (next && data.status === 'idle') void loadPreviewData()
  }

  function toggleSwapMode() {
    setSwapMode((current) => !current)
    setSwapSourceId(null)
  }

  function handleSwapPick(id: string) {
    if (!swapSourceId) {
      setSwapSourceId(id)
      return
    }
    if (swapSourceId === id) {
      setSwapSourceId(null)
      return
    }
    const source = tilesRef.current.find((tile) => tile.id === swapSourceId)
    const target = tilesRef.current.find((tile) => tile.id === id)
    commit(swapTiles(tilesRef.current, swapSourceId, id))
    setSwapSourceId(null)
    toast('Posisi tile ditukar', {
      description: source && target ? `${source.title} ↔ ${target.title}` : undefined,
      action: { label: 'Urungkan', onClick: () => undo() },
    })
  }

  function addWidget(kind: BuilderTileKind, col: number, row: number) {
    const next = addTileAt(tilesRef.current, kind, col, row)
    if (!next) {
      toast.error('Kanvas penuh. Hapus atau kecilkan tile dulu.')
      return
    }
    commit(next)
    setSelectedId(next[next.length - 1].id)
  }

  function applyRecommendation(id: 'metrics-row' | 'chart-kpi') {
    commit(recommendationTiles(id))
    setSelectedId(null)
  }

  function duplicateSelected() {
    if (!selectedTile) return
    const slot = findFreeSlot(tilesRef.current, selectedTile.w, selectedTile.h, selectedTile.col, selectedTile.row)
    if (!slot) {
      toast.error('Tidak ada ruang kosong untuk duplikat.')
      return
    }
    const copy: BuilderTile = { ...selectedTile, id: crypto.randomUUID(), col: slot.col, row: slot.row }
    commit([...tilesRef.current, copy])
    setSelectedId(copy.id)
  }

  function deleteSelected() {
    if (!selectedTile) return
    titleSnapshotRef.current = null
    commit(tilesRef.current.filter((tile) => tile.id !== selectedTile.id))
    setSelectedId(null)
    toast('Tile dihapus', {
      action: { label: 'Urungkan', onClick: () => undo() },
    })
  }

  async function saveLayout() {
    const trimmed = name.trim()
    if (!trimmed) {
      toast.error('Beri nama layout dulu sebelum menyimpan.')
      nameInputRef.current?.focus()
      return
    }
    const targetId = loadedLayoutId ?? crypto.randomUUID()
    const clash = layouts.some(
      (layout) => layout.id !== targetId && layout.name.trim().toLowerCase() === trimmed.toLowerCase(),
    )
    if (clash) {
      toast.error(`Nama "${trimmed}" sudah dipakai layout lain. Pilih nama berbeda agar tidak bingung.`)
      nameInputRef.current?.focus()
      return
    }
    const now = new Date().toISOString()
    const existing = loadedLayoutId ? layouts.find((layout) => layout.id === loadedLayoutId) : undefined
    const doc: BentoLayoutDoc = {
      id: targetId,
      name: trimmed,
      tiles: tilesRef.current,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    try {
      await db.bentoLayouts.put(doc)
      setLoadedLayoutId(doc.id)
      setSelectedLayoutId(doc.id)
      await refreshLayouts()
      toast.success('Layout tersimpan')
    } catch {
      toast.error('Gagal menyimpan layout.')
    }
  }

  function loadLayout() {
    const layout = layouts.find((candidate) => candidate.id === selectedLayoutId)
    if (!layout) return
    commit(sanitizeTiles(layout.tiles))
    setName(layout.name)
    setLoadedLayoutId(layout.id)
    setSelectedId(null)
    toast.success(`Layout "${layout.name}" dimuat`)
  }

  async function deleteLayout(id: string) {
    const doc = layouts.find((layout) => layout.id === id)
    if (!doc) return
    try {
      await db.bentoLayouts.delete(id)
      if (selectedLayoutId === id) setSelectedLayoutId(null)
      if (loadedLayoutId === id) setLoadedLayoutId(null)
      await refreshLayouts()
      toast('Layout dihapus', {
        action: {
          label: 'Urungkan',
          onClick: () => {
            db.bentoLayouts.put(doc).then(refreshLayouts).catch(() => toast.error('Gagal mengembalikan layout.'))
          },
        },
      })
    } catch {
      toast.error('Gagal menghapus layout.')
    }
  }

  async function applyAndReturn() {
    if (!sourceDashboardId) {
      navigate('/dashboards')
      return
    }
    if (tilesRef.current.length === 0) {
      toast.error('Kanvas kosong. Susun dulu tile sebelum menerapkan layout.')
      return
    }
    setApplying(true)
    try {
      let dashboard = store.getDashboard(sourceDashboardId)
      let dataset = dashboard ? store.getDataset(dashboard.datasetId) : undefined
      let filterState = dashboard ? store.getFilterState(dashboard.id) : EMPTY_FILTER_STATE
      if (!dashboard || !dataset) {
        const result = await loadDashboardWorkspace(sourceDashboardId)
        if (result.status !== 'ready') {
          toast.error('Dashboard sumber tidak ditemukan atau datanya hilang.')
          return
        }
        dashboard = result.dashboard
        dataset = result.dataset
        filterState = result.filterState
      }
      const widgets = applyTilesToWidgets(tilesRef.current, dashboard.widgets)
      const sourceLayout = loadedLayoutId ? layouts.find((layout) => layout.id === loadedLayoutId) : undefined
      const unchanged = Boolean(sourceLayout && JSON.stringify(sourceLayout.tiles) === JSON.stringify(tilesRef.current))
      const next: Dashboard = {
        ...dashboard,
        widgets,
        layout: {
          mode: 'bento',
          preset: dashboard.layout?.preset ?? 'default',
          pinned: true,
          savedLayoutId: unchanged ? loadedLayoutId! : undefined,
        },
      }
      const saved = await saveWorkspace({ dataset, dashboard: next, filterState })
      store.loadWorkspace(dataset, saved, filterState)
      toast.success('Layout diterapkan ke dashboard.')
      navigate(`/builder/${sourceDashboardId}`)
    } catch {
      toast.error('Gagal menerapkan layout ke dashboard.')
    } finally {
      setApplying(false)
    }
  }

  return (
    <div className="flex h-dvh flex-col bg-background text-foreground">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border bg-card/60 px-4 py-3">
        <Link to="/" className="flex shrink-0 items-center gap-2.5" aria-label="Kembali ke beranda Dashcraft">
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand text-white">
            <LineChart className="size-4.5" strokeWidth={2.2} />
          </span>
          <span className="text-[15px] font-semibold tracking-tight">BentoBuilder</span>
        </Link>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="sm" onClick={() => { commit([]); setSelectedId(null) }} disabled={preview}>
            <Plus className="size-4" />
            Kanvas Kosong
          </Button>
          <Button variant="outline" size="sm" onClick={undo} disabled={!canUndo} aria-label="Urungkan (Ctrl+Z)" title="Urungkan (Ctrl+Z)">
            <Undo2 className="size-4" />
            <span className="hidden sm:inline">Undo</span>
          </Button>
          <Button variant="outline" size="sm" onClick={redo} disabled={!canRedo} aria-label="Ulangi (Ctrl+Shift+Z)" title="Ulangi (Ctrl+Shift+Z)">
            <Redo2 className="size-4" />
            <span className="hidden sm:inline">Redo</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={toggleSwapMode}
            disabled={preview}
            aria-pressed={swapMode}
            title="Klik dua tile untuk menukar posisi dan ukurannya"
            className={swapMode ? 'border-brand bg-brand-soft text-brand hover:bg-brand-soft' : undefined}
          >
            <ArrowLeftRight className="size-4" />
            Tukar Posisi
          </Button>
          <Button variant="outline" size="sm" onClick={togglePreview} aria-pressed={preview}>
            {preview ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            {preview ? 'Keluar Pratinjau' : 'Pratinjau'}
          </Button>
          <Button size="sm" className="bg-brand text-white hover:bg-brand/90" onClick={() => void saveLayout()}>
            <SquarePen className="size-4" />
            Simpan Layout Saya
          </Button>
          {sourceDashboardId ? (
            <Button
              size="sm"
              className="bg-foreground text-background hover:bg-foreground/90"
              disabled={applying}
              onClick={() => void applyAndReturn()}
              title="Terapkan layout ini ke dashboard lalu kembali ke dashboard"
            >
              {applying ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
              <span className="max-sm:hidden">Terapkan & Kembali ke Dashboard</span>
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              onClick={() => navigate('/dashboards')}
              title="Kembali ke daftar dashboard"
            >
              <ArrowLeft className="size-4" />
              <span className="max-sm:hidden">Kembali ke Dashboard</span>
            </Button>
          )}
        </div>

        <div className="ml-auto flex items-center gap-1.5">
          <Input
            ref={nameInputRef}
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-label="Nama layout"
            placeholder="Nama layout"
            className="h-8 w-40 text-sm sm:w-52"
          />
          <Button
            variant="ghost"
            size="icon"
            className="size-8 text-muted-foreground"
            aria-label="Edit nama layout"
            onClick={() => nameInputRef.current?.focus()}
          >
            <Pencil className="size-4" />
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
        {!preview ? (
          <WidgetPalette
            disabled={preview}
            onAddClick={(kind) => addWidget(kind, 1, 1)}
          />
        ) : null}

        <main className="flex min-h-[440px] flex-1 flex-col p-4 lg:min-h-0">
          <BuilderCanvas
            tiles={tiles}
            selectedId={selectedId}
            preview={preview}
            swapMode={swapMode}
            swapSourceId={swapSourceId}
            data={data}
            onRetry={() => void loadPreviewData()}
            onSelect={(id) => {
              titleSnapshotRef.current = null
              setSelectedId(id)
            }}
            onSwapPick={handleSwapPick}
            onResizeStart={() => {
              resizeSnapshotRef.current = tilesRef.current
            }}
            onResize={(id, w, h) => setTiles(resizeTile(tilesRef.current, id, w, h))}
            onResizeEnd={() => {
              const snapshot = resizeSnapshotRef.current
              resizeSnapshotRef.current = null
              if (snapshot && JSON.stringify(snapshot) !== JSON.stringify(tilesRef.current)) {
                pushHistory(snapshot)
              }
            }}
            onApplyRecommendation={applyRecommendation}
          />
        </main>

        {!preview ? (
          <aside className="bb-scroll w-full shrink-0 border-t border-border lg:w-72 lg:overflow-y-auto lg:border-l lg:border-t-0" aria-label="Panel properti">
            <InspectorPanel
              tile={selectedTile}
              onTitle={(title) => {
                if (!selectedTile) return
                if (!titleSnapshotRef.current) titleSnapshotRef.current = tilesRef.current
                setTiles(tilesRef.current.map((tile) => (tile.id === selectedTile.id ? { ...tile, title } : tile)))
              }}
              onTitleEnd={() => {
                const snapshot = titleSnapshotRef.current
                titleSnapshotRef.current = null
                if (snapshot && JSON.stringify(snapshot) !== JSON.stringify(tilesRef.current)) {
                  pushHistory(snapshot)
                }
              }}
              onSpan={(w, h) => {
                if (!selectedTile) return
                commit(resizeTile(tilesRef.current, selectedTile.id, w, h))
              }}
              onPos={(col, row) => {
                if (!selectedTile) return
                commit(moveTile(tilesRef.current, selectedTile.id, col, row))
              }}
              onDuplicate={duplicateSelected}
              onDelete={deleteSelected}
            />
            <RecommendationsPanel onApply={applyRecommendation} />
            <LayoutsPanel
              layouts={layouts}
              selectedLayoutId={selectedLayoutId}
              onSelect={setSelectedLayoutId}
              onLoad={loadLayout}
              onDelete={(id) => void deleteLayout(id)}
            />
          </aside>
        ) : null}
      </div>
    </div>
  )
}