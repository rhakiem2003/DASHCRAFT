import { useRef, useState } from 'react'
import { Link2, Link2Off, Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import type { Dataset, LinkedFileHandle, SourceFileType } from '@/domain/dataset.types'
import { ImportError, validateFile } from '@/services/file-import.service'
import { extractTableCandidates } from '@/services/table-extraction.service'
import {
  LinkedFileError,
  isFileLinkSupported,
  mergeRefreshedDataset,
  pickLinkedFile,
  readLinkedFile,
  selectRefreshCandidate,
} from '@/services/linked-data.service'
import { PasswordDialog } from '@/features/home/components/PasswordDialog'

interface PasswordPending {
  file: File
  fileType: SourceFileType
  handle?: LinkedFileHandle
  error: string | null
}

export function SourceLinkPanel({
  dataset,
  onRefreshed,
  compact = false,
}: {
  dataset: Dataset
  onRefreshed: (dataset: Dataset) => void
  compact?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [passwordPending, setPasswordPending] = useState<PasswordPending | null>(null)
  const linked = Boolean(dataset.sourceHandle)
  const linkSupported = isFileLinkSupported()

  async function refreshFromFile(file: File, handle?: LinkedFileHandle, password?: string) {
    const fileType = validateFile(file)
    let candidates
    try {
      candidates = await extractTableCandidates(file, fileType, password)
    } catch (caught) {
      if (caught instanceof ImportError && caught.code === 'password-required') {
        setPasswordPending({ file, fileType, handle, error: null })
        return
      }
      if (caught instanceof ImportError && (caught.code === 'wrong-password' || caught.code === 'unsupported-encryption')) {
        setPasswordPending((current) => current
          ? { ...current, error: caught.message }
          : { file, fileType, handle, error: caught.message })
        return
      }
      throw caught
    }
    setPasswordPending(null)
    const candidate = selectRefreshCandidate(candidates, dataset)
    if (!candidate) {
      throw new LinkedFileError('Tidak ada tabel yang terbaca dari file terbaru. Data lama tetap dipertahankan.')
    }
    const merged = mergeRefreshedDataset(dataset, candidate.columns, candidate.rows, {
      fileName: file.name,
      fileType,
      sheetName: candidate.title,
    })
    if (handle) merged.sourceHandle = handle
    onRefreshed(merged)
    const delta = merged.rowCount - dataset.rowCount
    const deltaLabel = delta === 0 ? 'jumlah baris tetap' : delta > 0 ? `+${delta} baris` : `${delta} baris`
    toast.success('Data diperbarui dari file sumber', {
      description: `${merged.rowCount} baris (${deltaLabel}) · nama & tipe kolom dipertahankan, dashboard tetap terhubung.`,
    })
  }

  async function runRefresh(action: () => Promise<void>) {
    setRefreshing(true)
    setError(null)
    try {
      await action()
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'File sumber tidak dapat dibaca.'
      setError(message)
      toast.error('Perbarui data gagal', { description: message })
    } finally {
      setRefreshing(false)
    }
  }

  function handleRefreshLinked() {
    const handle = dataset.sourceHandle
    if (!handle) return
    void runRefresh(async () => {
      const file = await readLinkedFile(handle)
      await refreshFromFile(file, handle)
    })
  }

  function handleLinkNew() {
    void runRefresh(async () => {
      const handle = await pickLinkedFile()
      if (!handle) return
      const file = await readLinkedFile(handle)
      await refreshFromFile(file, handle)
    })
  }

  function handleUnlink() {
    const next = { ...dataset }
    delete next.sourceHandle
    onRefreshed(next)
    toast.success('Tautan file dilepas', { description: 'Dataset tetap tersimpan; perbarui manual dengan memilih file.' })
  }

  async function submitPassword(password: string) {
    if (!passwordPending || !password) return
    const { file, handle } = passwordPending
    setRefreshing(true)
    try {
      await refreshFromFile(file, handle, password)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'File tidak dapat dibuka dengan password ini.'
      setPasswordPending((current) => current ? { ...current, error: message } : current)
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <div className={compact ? 'h-full rounded-xl border bg-card p-3' : 'rounded-xl border bg-card p-4'}>
      <div className={compact ? 'flex h-full min-w-0 flex-col justify-between gap-2' : 'flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'}>
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand">
            {linked ? <Link2 className="size-4" /> : <RefreshCw className="size-4" />}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold">
              {linked ? 'Data tertaut ke file sumber' : 'Perbarui data tanpa impor ulang'}
            </p>
            <p className={compact ? 'mt-0.5 line-clamp-3 text-[11px] leading-relaxed text-muted-foreground' : 'mt-0.5 text-xs leading-relaxed text-muted-foreground'}>
              {linked
                ? `Tertaut · ${dataset.sourceHandle?.name ?? dataset.sourceFileName}. Klik perbarui untuk membaca isi file terbaru — kolom, nama, dan dashboard Anda tetap sama.`
                : linkSupported
                  ? 'Tautkan file sumber sekali, lalu cukup klik "Perbarui data" setiap file berubah.'
                  : 'Browser ini belum mendukung tautan file otomatis. Pilih file terbaru untuk memperbarui data di tempat.'}
            </p>
          </div>
        </div>
        <div className={compact ? 'flex shrink-0 flex-wrap items-center gap-1.5' : 'flex shrink-0 flex-wrap items-center gap-2'}>
          {linked ? (
            <>
              <Button size="sm" onClick={handleRefreshLinked} disabled={refreshing}>
                {refreshing ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
                {refreshing ? 'Memperbarui…' : 'Perbarui data'}
              </Button>
              <Button size="sm" variant="ghost" onClick={handleUnlink} disabled={refreshing}>
                <Link2Off className="size-4" />
                Lepas tautan
              </Button>
            </>
          ) : linkSupported ? (
            <Button size="sm" onClick={handleLinkNew} disabled={refreshing}>
              {refreshing ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />}
              {refreshing ? 'Membaca file…' : 'Tautkan file sumber'}
            </Button>
          ) : (
            <Button size="sm" onClick={() => inputRef.current?.click()} disabled={refreshing}>
              {refreshing ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
              {refreshing ? 'Memperbarui…' : 'Perbarui dari file…'}
            </Button>
          )}
          {linked && linkSupported ? (
            <Button size="sm" variant="outline" onClick={handleLinkNew} disabled={refreshing}>
              Tautkan ulang
            </Button>
          ) : null}
        </div>
      </div>

      {error ? (
        <p role="alert" className="mt-3 rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.csv,.json,.pdf,.jpg,.jpeg,.png"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          void runRefresh(() => refreshFromFile(file))
        }}
      />

      {passwordPending ? (
        <PasswordDialog
          open
          fileName={passwordPending.file.name}
          error={passwordPending.error}
          processing={refreshing}
          onOpenChange={(open) => {
            if (!open) setPasswordPending(null)
          }}
          onSubmit={(password) => void submitPassword(password)}
        />
      ) : null}
    </div>
  )
}