import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ImagePlus, KeyRound, Loader2, Sparkles, X } from 'lucide-react'
import { toast } from 'sonner'
import type { Dataset } from '@/domain/dataset.types'
import type { Dashboard } from '@/domain/dashboard.types'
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
import { buildDashboardFromPlan, generateDashboardPlan, readStoredGeminiKey } from '@/services/ai-generate.service'
import type { AiGenerateProgress } from '@/services/ai-generate.service'
import { GEMINI_KEY_STORAGE } from '@/services/ai-advisor.service'

const EXAMPLE_CHIPS = [
  'Bento keuangan: satu kartu saldo besar di kiri, pemasukan & pengeluaran menumpuk di kanan.',
  'Ringkas penjualan: total terjual, tren per bulan, dan proporsi per produk.',
  'Gelap elegan: latar gelap, kartu gelap dengan aksen amber, satu grafik utama besar.',
]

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
  const imageInputRef = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!busy) return
    const timer = window.setInterval(() => setElapsed((value) => value + 1), 1000)
    return () => window.clearInterval(timer)
  }, [busy])

  function saveKey() {
    const trimmed = keyDraft.trim()
    if (!trimmed) return
    window.sessionStorage.setItem(GEMINI_KEY_STORAGE, trimmed)
    setApiKey(trimmed)
    setKeyDraft('')
    toast.success('API key disimpan', { description: 'Key hanya tersimpan di sesi browser ini.' })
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
      const { dashboard, skipped } = buildDashboardFromPlan(plan, dataset)
      onCreated(dashboard, skipped)
      onOpenChange(false)
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(cause instanceof Error ? cause.message : 'Generasi gagal. Coba lagi.')
      }
    } finally {
      abortRef.current = null
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!busy) onOpenChange(next) }}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="size-4 text-brand" />
            Buat dashboard dengan AI
          </DialogTitle>
          <DialogDescription>
            Jelaskan dashboard yang Anda inginkan atau unggah gambar contoh. AI menyusun seluruh
            layout bento, warna, dan widget dari data Anda dalam satu langkah — tanpa salin-tempel per widget.
          </DialogDescription>
        </DialogHeader>

        {!apiKey ? (
          <div className="rounded-lg border border-brand/30 bg-brand-soft/40 p-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
              <KeyRound className="size-3.5 text-brand" />
              API key Gemini diperlukan
            </p>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              Tempel key dari Google AI Studio. Key disimpan hanya di sesi browser ini, tidak dikirim ke mana pun selain Google.
            </p>
            <div className="mt-2 flex gap-2">
              <input
                type="password"
                value={keyDraft}
                onChange={(event) => setKeyDraft(event.target.value)}
                placeholder="AIza…"
                aria-label="API key Gemini"
                className="h-8 min-w-0 flex-1 rounded-md border bg-card px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              />
              <Button size="sm" onClick={saveKey} disabled={!keyDraft.trim()}>Simpan key</Button>
            </div>
            <Link to="/settings" className="mt-2 inline-block text-[11px] text-brand underline-offset-2 hover:underline">
              Kelola key di Pengaturan
            </Link>
          </div>
        ) : (
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <KeyRound className="size-3.5 text-brand" />
            API key aktif.
            <button
              type="button"
              className="text-brand underline-offset-2 hover:underline"
              onClick={() => {
                window.sessionStorage.removeItem(GEMINI_KEY_STORAGE)
                setApiKey('')
              }}
            >
              Ganti key
            </button>
          </p>
        )}

        <div>
          <label htmlFor="ai-desc" className="text-xs font-semibold">Contoh / keinginan dashboard</label>
          <textarea
            id="ai-desc"
            rows={4}
            value={description}
            onChange={(event) => { setDescription(event.target.value); setError(null) }}
            placeholder="Misal: dashboard keuangan bento dengan saldo besar di kiri, pemasukan dan pengeluaran di kanan, nuansa biru tenang."
            className="mt-1 w-full resize-y rounded-md border bg-secondary/30 p-3 text-xs leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {EXAMPLE_CHIPS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => { setDescription(chip); setError(null) }}
                className="rounded-full border bg-secondary/40 px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:border-brand/40 hover:text-foreground"
              >
                {chip.split(':')[0]}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="text-xs font-semibold">Gambar contoh (opsional)</span>
          <div className="mt-1 flex items-center gap-3">
            <Button variant="outline" size="sm" onClick={() => imageInputRef.current?.click()}>
              <ImagePlus className="size-3.5" />
              {imageDataUrl ? 'Ganti gambar' : 'Unggah contoh'}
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
              <span className="text-[11px] text-muted-foreground">AI meniru layout & nuansa gambar.</span>
            )}
          </div>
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

        {busy ? (
          <div role="status" aria-live="polite" className="rounded-lg border border-brand/25 bg-brand-soft/30 px-3 py-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-medium">
              <span className="flex items-center gap-1.5">
                <Loader2 className="size-3.5 animate-spin text-brand" />
                {progress && progress.receivedChars > 0 ? 'AI sedang menulis rancangan…' : 'Menghubungi AI…'}
              </span>
              <span className="tabular-nums text-muted-foreground">{elapsed}s</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
              {progress && progress.receivedChars > 0
                ? `${(progress.receivedChars / 1000).toFixed(1)} kB rancangan diterima · ${progress.detectedWidgets} widget terdeteksi`
                : 'Menunggu respons pertama. Rancangan mengalir langsung ke sini begitu AI mulai menulis.'}
            </p>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-secondary">
              <div className="ai-progress-slide h-full w-1/3 rounded-full bg-brand" />
            </div>
          </div>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs leading-relaxed text-destructive">
            {error}
          </p>
        ) : null}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            variant="ghost"
            onClick={() => {
              if (busy) abortRef.current?.abort()
              else onOpenChange(false)
            }}
          >
            {busy ? 'Batalkan generasi' : 'Batal'}
          </Button>
          <Button onClick={() => void generate()} disabled={busy || !apiKey}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
            {busy ? 'AI menyusun dashboard…' : 'Generate dashboard'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}