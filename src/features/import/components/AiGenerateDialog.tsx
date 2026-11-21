import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  BarChart3,
  Check,
  ImagePlus,
  KeyRound,
  Loader2,
  Sparkles,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import type { Dataset } from '@/domain/dataset.types'
import type { ChartWidgetConfig, Dashboard } from '@/domain/dashboard.types'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { fileToBackgroundDataUrl } from '@/services/dashboard-theme.service'
import {
  buildDashboardFromPlan,
  generateDashboardPlan,
  readStoredGeminiKey,
} from '@/services/ai-generate.service'
import type { AiGenerateProgress } from '@/services/ai-generate.service'
import { GEMINI_KEY_STORAGE } from '@/services/ai-advisor.service'
import { createDashboardFromDataset, reindexWidgets } from '@/state/dashboard-widgets'

const EXAMPLE_CHIPS = [
  'Analisis penjualan: tren, cabang, produk, dan kontribusi kategori.',
  'Keuangan: total pendapatan, biaya, margin, serta perbandingan bulanan.',
  'Operasional: volume, tren waktu, kinerja area, dan anomali data.',
]

const CHART_LABELS: Record<string, string> = {
  area: 'Area',
  bar: 'Batang horizontal',
  column: 'Kolom',
  combo: 'Kombinasi',
  heatmap: 'Heatmap',
  histogram: 'Histogram',
  line: 'Tren garis',
  pie: 'Proporsi',
  scatter: 'Sebaran',
  table: 'Tabel data',
}

const AGGREGATION_LABELS: Record<string, string> = {
  average: 'Rata-rata',
  count: 'Jumlah data',
  distinctCount: 'Nilai unik',
  max: 'Nilai tertinggi',
  min: 'Nilai terendah',
  sum: 'Total',
}

function fieldName(id: string | undefined, dataset: Dataset): string {
  if (!id) return 'Jumlah data'
  return dataset.columns.find((column) => column.id === id)?.displayName ?? 'Kolom'
}

export function AiGenerateDialog({
  open,
  onOpenChange,
  dataset,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  dataset: Dataset
  onCreated: (dashboard: Dashboard, skipped: number) => void
}) {
  const [apiKey, setApiKey] = useState(() => readStoredGeminiKey())
  const [keyDraft, setKeyDraft] = useState('')
  const [description, setDescription] = useState('')
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<AiGenerateProgress | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [preparedDashboard, setPreparedDashboard] = useState<Dashboard | null>(null)
  const [preparedSkipped, setPreparedSkipped] = useState(0)
  const [selectedChartIds, setSelectedChartIds] = useState<string[]>([])
  const [stage, setStage] = useState<'brief' | 'review'>('brief')
  const imageInputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  const chartRecommendations = useMemo(
    () => preparedDashboard?.widgets.filter((widget): widget is ChartWidgetConfig => widget.kind === 'chart') ?? [],
    [preparedDashboard],
  )
  const selectedSet = useMemo(() => new Set(selectedChartIds), [selectedChartIds])
  const kpiRecommendations = preparedDashboard?.widgets.filter((widget) => widget.kind === 'kpi') ?? []

  useEffect(() => {
    if (!busy) return
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [busy])

  function changeOpen(next: boolean) {
    if (!next && busy) return
    if (!next) {
      setStage('brief')
      setPreparedDashboard(null)
      setSelectedChartIds([])
      setPreparedSkipped(0)
      setError(null)
      setProgress(null)
    }
    onOpenChange(next)
  }

  function saveKey() {
    const trimmed = keyDraft.trim()
    if (!trimmed) return
    window.sessionStorage.setItem(GEMINI_KEY_STORAGE, trimmed)
    setApiKey(trimmed)
    setKeyDraft('')
    toast.success('API key disimpan', {
      description: 'Key hanya tersimpan di sesi browser ini.',
    })
  }

  async function handleImage(file: File) {
    try {
      const dataUrl = await fileToBackgroundDataUrl(file)
      setImageDataUrl(dataUrl)
      setError(null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Gagal memuat gambar contoh.')
    }
  }

  async function generate() {
    if (!apiKey) {
      setError('Masukkan API key Gemini terlebih dahulu.')
      return
    }
    const controller = new AbortController()
    abortRef.current = controller
    setBusy(true)
    setError(null)
    setProgress(null)
    setElapsed(0)
    try {
      const plan = await generateDashboardPlan({
        dataset,
        apiKey,
        description,
        imageDataUrl,
        signal: controller.signal,
        onProgress: setProgress,
      })
      const built = buildDashboardFromPlan(plan, dataset)
      const generatedCharts = built.dashboard.widgets.filter(
        (widget): widget is ChartWidgetConfig => widget.kind === 'chart',
      )
      if (generatedCharts.length < 5) {
        throw new Error(
          `AI baru menghasilkan ${generatedCharts.length} dari 5 rekomendasi visual. Coba fokuskan tujuan dashboard atau generate ulang.`,
        )
      }

      const aiKpis = built.dashboard.widgets.filter((widget) => widget.kind === 'kpi')
      const fallbackKpis = aiKpis.length > 0
        ? aiKpis
        : createDashboardFromDataset(dataset).widgets.filter((widget) => widget.kind === 'kpi')
      const charts = generatedCharts.slice(0, 5)
      const dashboard: Dashboard = {
        ...built.dashboard,
        widgets: reindexWidgets([...fallbackKpis, ...charts]),
      }
      setPreparedDashboard(dashboard)
      setPreparedSkipped(built.skipped + Math.max(0, generatedCharts.length - 5))
      setSelectedChartIds(charts.map((chart) => chart.id))
      setStage('review')
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'Generasi rekomendasi gagal. Coba lagi.')
      }
    } finally {
      abortRef.current = null
      setBusy(false)
    }
  }

  function toggleRecommendation(id: string) {
    setSelectedChartIds((current) => current.includes(id)
      ? current.filter((item) => item !== id)
      : [...current, id])
  }

  function createSelectedDashboard() {
    if (!preparedDashboard || selectedChartIds.length === 0) return
    const kpis = preparedDashboard.widgets.filter((widget) => widget.kind === 'kpi')
    const charts = chartRecommendations.filter((chart) => selectedSet.has(chart.id))
    const dashboard: Dashboard = {
      ...preparedDashboard,
      widgets: reindexWidgets([...kpis, ...charts]),
    }
    onCreated(dashboard, preparedSkipped)
    changeOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-h-[min(88vh,900px)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader className="pr-8">
          <div className="mb-1 flex items-center gap-2 text-brand">
            <Sparkles className="size-4" aria-hidden="true" />
            <span className="text-xs font-semibold">Analisis dengan Gemini</span>
          </div>
          <DialogTitle className="text-xl tracking-tight">
            {stage === 'brief' ? 'Rancang dashboard dengan AI' : 'Tinjau lima rekomendasi AI'}
          </DialogTitle>
          <DialogDescription>
            {stage === 'brief'
              ? 'AI membaca struktur dataset dan tujuan Anda, lalu menyiapkan lima pilihan visual yang bisa ditinjau sebelum dashboard dibuat.'
              : 'Pilih visual yang paling berguna. KPI ringkasan akan ikut disertakan dan pilihan Anda disusun dalam layout Bento.'}
          </DialogDescription>
        </DialogHeader>

        {stage === 'brief' ? (
          <>
            {!apiKey ? (
              <div className="rounded-xl border border-brand/30 bg-brand-soft/40 p-4">
                <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <KeyRound className="size-4 text-brand" />
                  API key Gemini diperlukan
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Tempel key dari Google AI Studio. Key disimpan hanya di sesi browser ini dan
                  dikirim langsung ke Google untuk membuat rekomendasi.
                </p>
                <div className="mt-3 flex gap-2">
                  <input
                    type="password"
                    value={keyDraft}
                    onChange={(event) => setKeyDraft(event.target.value)}
                    placeholder="AIza…"
                    aria-label="API key Gemini"
                    className="h-9 min-w-0 flex-1 rounded-lg border bg-card px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  />
                  <Button onClick={saveKey} disabled={!keyDraft.trim()}>Simpan key</Button>
                </div>
                <Link to="/settings" className="mt-2 inline-block text-xs text-brand underline-offset-2 hover:underline">
                  Kelola key di Pengaturan
                </Link>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-lg bg-secondary/60 px-3 py-2.5">
                <p className="flex items-center gap-2 text-xs text-muted-foreground">
                  <KeyRound className="size-3.5 text-brand" />
                  API key Gemini aktif untuk sesi ini.
                </p>
                <button
                  type="button"
                  className="text-xs font-medium text-brand underline-offset-2 hover:underline"
                  onClick={() => {
                    window.sessionStorage.removeItem(GEMINI_KEY_STORAGE)
                    setApiKey('')
                  }}
                >
                  Ganti key
                </button>
              </div>
            )}

            <div>
              <label htmlFor="ai-desc" className="text-sm font-semibold">Apa yang ingin Anda pahami dari data ini?</label>
              <textarea
                id="ai-desc"
                rows={3}
                value={description}
                onChange={(event) => { setDescription(event.target.value); setError(null) }}
                placeholder="Contoh: temukan cabang dengan kinerja terbaik, tren penjualan, dan produk yang paling berkontribusi."
                className="mt-2 w-full resize-y rounded-lg border bg-secondary/30 p-3 text-sm leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                {EXAMPLE_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => { setDescription(chip); setError(null) }}
                    className="rounded-md border bg-card px-2.5 py-1.5 text-left text-[11px] text-muted-foreground transition-colors hover:border-brand/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
                  >
                    {chip.split(':')[0]}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t pt-3">
              <Button variant="outline" size="sm" onClick={() => imageInputRef.current?.click()}>
                <ImagePlus className="size-3.5" />
                {imageDataUrl ? 'Ganti gambar contoh' : 'Tambahkan gambar contoh'}
              </Button>
              {imageDataUrl ? (
                <span className="relative inline-flex">
                  <img src={imageDataUrl} alt="Contoh dashboard" className="h-14 w-24 rounded-md border object-cover" />
                  <button
                    type="button"
                    aria-label="Hapus gambar contoh"
                    onClick={() => setImageDataUrl(undefined)}
                    className="absolute -right-2 -top-2 flex size-5 items-center justify-center rounded-full border bg-card text-muted-foreground hover:text-destructive"
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ) : (
                <span className="text-xs text-muted-foreground">Gambar contoh bersifat opsional.</span>
              )}
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) void handleImage(file)
                  event.target.value = ''
                }}
              />
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-secondary/60 px-3 py-2.5 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{dataset.name}</span>
              <span>{dataset.rowCount.toLocaleString('id-ID')} baris</span>
              <span>{dataset.columns.length} kolom</span>
              <span>5 rekomendasi visual + KPI ringkasan</span>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Privasi: Gemini menerima nama dataset dan metadata kolom (nama, tipe, jumlah nilai unik, nilai kosong, dan kelengkapan), bukan isi baris dataset. Instruksi serta gambar contoh dikirim ke Google bila disertakan.
            </p>
          </>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-y py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{preparedDashboard?.name}</p>
                <p className="text-xs text-muted-foreground">Pilih ide analisis yang ingin masuk ke dashboard.</p>
              </div>
              <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                {selectedChartIds.length} / 5 dipilih
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              {chartRecommendations.map((chart, index) => {
                const isSelected = selectedSet.has(chart.id)
                const category = fieldName(chart.categoryFieldId, dataset)
                const value = fieldName(chart.valueFieldId, dataset)
                const series = fieldName(chart.seriesFieldId, dataset)
                return (
                  <button
                    key={chart.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggleRecommendation(chart.id)}
                    className={[
                      'group flex min-h-36 flex-col rounded-xl border p-4 text-left outline-none transition-colors',
                      'focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2',
                      isSelected
                        ? 'border-brand bg-brand-soft/60'
                        : 'border-border bg-card hover:border-foreground/25 hover:bg-secondary/40',
                    ].join(' ')}
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="flex size-9 items-center justify-center rounded-lg bg-secondary text-foreground">
                        <BarChart3 className="size-4" aria-hidden="true" />
                      </span>
                      {index === 0 ? (
                        <span className="mr-auto rounded-md bg-brand-soft px-2 py-1 text-[10px] font-semibold text-brand">Rekomendasi terkuat</span>
                      ) : null}
                      <span className={[
                        'flex size-5 items-center justify-center rounded-full border',
                        isSelected ? 'border-brand bg-brand text-white' : 'border-border text-transparent',
                      ].join(' ')}>
                        <Check className="size-3" aria-hidden="true" />
                      </span>
                    </span>
                    <span className="mt-3 block text-sm font-semibold leading-snug">{chart.title}</span>
                    <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                      {chart.description || 'Analisis yang disusun dari pola pada dataset.'}
                    </span>
                    <span className="mt-auto flex flex-wrap items-center gap-1.5 pt-3 text-[11px]">
                      <span className="rounded-md bg-secondary px-2 py-1 font-medium">
                        {CHART_LABELS[chart.chartType] ?? 'Grafik'}
                      </span>
                      <span className="text-muted-foreground">
                        {category}{chart.seriesFieldId ? ` × ${series}` : ''}
                      </span>
                      <span className="w-full truncate text-muted-foreground">
                        {AGGREGATION_LABELS[chart.aggregation] ?? chart.aggregation} {value === 'Jumlah data' ? '' : value}
                        {chart.limit ? ` · hingga ${chart.limit} kategori` : ''}
                      </span>
                    </span>
                    <span className="sr-only">Rekomendasi {index + 1}</span>
                  </button>
                )
              })}
            </div>

            <div className="rounded-lg bg-secondary/60 px-3 py-3">
              <p className="text-xs font-semibold">KPI ringkasan yang ikut dibuat</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {kpiRecommendations.map((kpi) => (
                  <span key={kpi.id} className="rounded-md border bg-card px-2.5 py-1.5 text-xs">
                    {kpi.title}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {busy ? (
          <div role="status" aria-live="polite" className="rounded-lg border border-brand/25 bg-brand-soft/30 px-3 py-3">
            <div className="flex items-center justify-between gap-2 text-xs font-medium">
              <span className="flex items-center gap-1.5">
                <Loader2 className="size-3.5 animate-spin text-brand" />
                {progress && progress.receivedChars > 0
                  ? 'AI sedang menyusun lima ide analisis…'
                  : 'Menghubungi Gemini…'}
              </span>
              <span className="tabular-nums text-muted-foreground">{elapsed}s</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              {progress && progress.receivedChars > 0
                ? `${(progress.receivedChars / 1000).toFixed(1)} kB rancangan diterima · ${progress.detectedWidgets} widget terdeteksi`
                : 'Menyiapkan rekomendasi dari kolom, tipe data, dan tujuan Anda.'}
            </p>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-secondary">
              <div className="ai-progress-slide h-full w-1/3 rounded-full bg-brand" />
            </div>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2.5 text-xs leading-relaxed text-destructive">
            {error}
          </p>
        ) : null}

        <DialogFooter className="gap-2 sm:justify-between">
          {stage === 'review' ? (
            <>
              <Button
                variant="ghost"
                onClick={() => { setStage('brief'); setError(null) }}
              >
                Kembali ke instruksi
              </Button>
              <Button onClick={createSelectedDashboard} disabled={selectedChartIds.length === 0}>
                Buat dashboard
                <span className="rounded bg-primary-foreground/15 px-1.5 py-0.5 text-[11px] tabular-nums">
                  {selectedChartIds.length}
                </span>
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="ghost"
                onClick={() => {
                  if (busy) abortRef.current?.abort()
                  else changeOpen(false)
                }}
              >
                {busy ? 'Batalkan' : 'Batal'}
              </Button>
              <Button onClick={() => void generate()} disabled={busy || !apiKey}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
                {busy ? 'Menyiapkan rekomendasi…' : 'Buat 5 rekomendasi'}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
