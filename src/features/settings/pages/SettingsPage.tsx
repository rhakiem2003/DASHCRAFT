import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Database, Info, KeyRound, Palette, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { PageContainer } from '@/components/layout/PageContainer'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { StorageUnavailableNotice } from '@/components/common/StorageUnavailableNotice'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  clearAllStoredData,
  getStorageCounts,
  getOrphanDatasetCount,
  pruneOrphanDatasets,
  isStoragePersisted,
  requestPersistentStorage,
} from '@/db/persistence.service'
import { storageErrorMessage, toStorageError } from '@/db/storage-errors'
import { useStorageStatus } from '@/db/useStorageStatus'
import { useDashboardStore } from '@/state/dashboard-store'
import { GEMINI_KEY_STORAGE } from '@/services/ai-advisor.service'
import { clearLocalPreferences } from '@/services/local-preferences.service'

export function SettingsPage() {
  const status = useStorageStatus()
  const { resetSession } = useDashboardStore()
  const counts = useLiveQuery(
    () =>
      status === 'available'
        ? getStorageCounts().catch(() => null)
        : undefined,
    [status],
  )
  const orphanCount = useLiveQuery(
    () =>
      status === 'available'
        ? getOrphanDatasetCount().catch(() => null)
        : undefined,
    [status],
  )
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [pruneOpen, setPruneOpen] = useState(false)
  const [persisted, setPersisted] = useState<boolean | null>(null)

  useEffect(() => {
    let active = true
    void isStoragePersisted().then((value) => {
      if (active) setPersisted(value)
    })
    return () => {
      active = false
    }
  }, [])

  async function handleRequestPersist() {
    const granted = await requestPersistentStorage()
    setPersisted(granted)
    if (granted) toast.success('Penyimpanan dilindungi')
    else toast.warning('Browser belum memberikan perlindungan penyimpanan')
  }
  const [apiKey, setApiKey] = useState(() => typeof window === 'undefined' ? '' : window.sessionStorage.getItem(GEMINI_KEY_STORAGE) ?? '')
  const [keySaved, setKeySaved] = useState(() => typeof window !== 'undefined' && Boolean(window.sessionStorage.getItem(GEMINI_KEY_STORAGE)))

  function saveApiKey() {
    const trimmed = apiKey.trim()
    if (!trimmed) {
      window.sessionStorage.removeItem(GEMINI_KEY_STORAGE)
      setKeySaved(false)
      toast.success('API key dihapus dari sesi ini')
      return
    }
    window.sessionStorage.setItem(GEMINI_KEY_STORAGE, trimmed)
    setApiKey(trimmed)
    setKeySaved(true)
    toast.success('API key aktif untuk sesi browser ini')
  }

  async function handleClearAll() {
    try {
      await clearAllStoredData()
      clearLocalPreferences()
      resetSession()
      toast.success('Seluruh data lokal dihapus')
    } catch (cause) {
      toast.error('Data gagal dihapus', {
        description: storageErrorMessage(toStorageError(cause)),
      })
    }
  }

  async function handlePruneOrphans() {
    try {
      const removed = await pruneOrphanDatasets()
      toast.success(removed > 0 ? `${removed} dataset tak terpakai dihapus` : 'Tidak ada dataset tak terpakai')
    } catch (cause) {
      toast.error('Dataset gagal dibersihkan', {
        description: storageErrorMessage(toStorageError(cause)),
      })
    }
  }

  const countLabel =
    status === 'unavailable'
      ? 'Penyimpanan browser tidak tersedia'
      : status === 'checking' || counts === undefined
        ? 'Menghitung data…'
        : counts === null
          ? 'Data lokal tidak dapat dibaca'
          : `${counts.dashboards} dashboard · ${counts.datasets} dataset`

  return (
    <PageContainer>
      <div>
        <p className="text-xs font-semibold tracking-wider text-brand uppercase">Pengaturan</p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight">Preferensi aplikasi</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Pengaturan dasar untuk tampilan dan penyimpanan data.
        </p>
      </div>

      <div className="mt-6 space-y-4">
        <section className="rounded-xl border bg-card p-5">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary">
              <KeyRound className="size-4 text-muted-foreground" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold">AI advisor (Gemini)</h2>
              <p className="mt-1 text-xs text-muted-foreground">Key hanya disimpan di session browser ini dan dihapus saat sesi berakhir. Dashcraft mengirim statistik agregat serta beberapa label kategori ke Gemini hanya saat Anda menekan “Buat insight AI”; baris mentah tidak dikirim.</p>
              <label htmlFor="gemini-api-key" className="mt-3 block text-xs font-medium">Gemini API key</label>
              <Input id="gemini-api-key" type="password" autoComplete="off" value={apiKey} onChange={(event) => { setApiKey(event.target.value); setKeySaved(false) }} placeholder="Tempel API key Anda" className="mt-1 max-w-xl" />
              <div className="mt-2 flex items-center gap-2">
                <Button size="sm" onClick={saveApiKey}>{apiKey ? 'Simpan untuk sesi ini' : 'Hapus API key'}</Button>
                <span className="text-xs text-muted-foreground">{keySaved ? 'Key tersedia pada tab ini.' : 'Auto mode tidak membutuhkan key.'}</span>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary">
              <Database className="size-4 text-muted-foreground" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-sm font-semibold">Penyimpanan data</h2>
              <p className="mt-1 text-sm leading-normal text-muted-foreground">
                Dataset dan dashboard disimpan di IndexedDB browser ini. Data tetap tersedia
                setelah halaman dimuat ulang dan tidak dikirim ke server.
              </p>
              <p className="mt-2 text-sm font-medium">{countLabel}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {persisted === null
                  ? 'Memeriksa perlindungan penyimpanan…'
                  : persisted
                    ? 'Penyimpanan dilindungi: browser tidak akan menghapus data ini secara otomatis.'
                    : 'Penyimpanan belum dilindungi: browser dapat menghapus data ini saat ruang penyimpanan menipis.'}
                {persisted === false ? (
                  <button type="button" className="ml-2 underline" onClick={() => void handleRequestPersist()}>
                    Lindungi sekarang
                  </button>
                ) : null}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-3"
                disabled={status !== 'available'}
                onClick={() => setConfirmOpen(true)}
              >
                Hapus seluruh data lokal
              </Button>
              {orphanCount ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3 ml-2"
                  disabled={status !== 'available'}
                  onClick={() => setPruneOpen(true)}
                >
                  Bersihkan {orphanCount} dataset tak terpakai
                </Button>
              ) : null}

            </div>
          </div>
          <StorageUnavailableNotice className="mt-4" />
        </section>

        <section className="rounded-xl border bg-card p-5">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary">
              <Palette className="size-4 text-muted-foreground" />
            </div>
            <div>
              <h2 className="text-sm font-semibold">Tampilan & format</h2>
              <dl className="mt-2 space-y-1.5 text-sm">
                <div className="flex gap-2">
                  <dt className="w-28 text-muted-foreground">Tema</dt>
                  <dd>Terang</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-28 text-muted-foreground">Format angka</dt>
                  <dd>Indonesia (1.234.567,89)</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="w-28 text-muted-foreground">Bahasa</dt>
                  <dd>Indonesia</dd>
                </div>
              </dl>
            </div>
          </div>
        </section>

        <section className="rounded-xl border bg-card p-5">
          <div className="flex items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary">
              <ShieldCheck className="size-4 text-brand" />
            </div>
            <div>
              <h2 className="text-sm font-semibold">Privasi</h2>
              <p className="mt-1 text-sm leading-normal text-muted-foreground">
                Dataset dan dashboard tetap disimpan serta diproses di browser Anda. Saat Anda
                meminta Insight AI, statistik agregat yang memenuhi ambang minimum 3 catatan dan
                label kategori yang muncul minimal 3 kali dikirim langsung ke Gemini. Baris transaksi
                mentah dan nilai kelompok kecil tidak dikirim.
              </p>
            </div>
          </div>
        </section>

        <div className="flex items-start gap-2 rounded-lg border bg-secondary/40 px-4 py-3 text-xs text-muted-foreground">
          <Info className="mt-0.5 size-3.5 shrink-0" />
          Batasan MVP: satu file dan satu worksheet per dashboard, maksimal 50 MB, preview 50
          baris per halaman, dan maksimal 10 kategori per grafik secara default.
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Hapus seluruh data lokal?"
        description="Seluruh dataset, dashboard, layout Bento, dan pengaturan tema di browser ini akan dihapus. Tindakan ini tidak dapat dibatalkan."
        confirmLabel="Hapus semua"
        onConfirm={() => void handleClearAll()}
      />
      <ConfirmDialog
        open={pruneOpen}
        onOpenChange={setPruneOpen}
        title="Bersihkan dataset tak terpakai?"
        description="Dataset yang belum dijadikan dashboard akan dihapus dari penyimpanan browser. Dashboard tersimpan tidak terpengaruh. Tindakan ini tidak dapat dibatalkan."
        confirmLabel="Bersihkan"
        onConfirm={() => void handlePruneOrphans()}
      />

    </PageContainer>
  )
}
