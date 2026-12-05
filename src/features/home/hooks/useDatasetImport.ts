import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useDashboardStore } from '@/state/dashboard-store'
import { datasetRepository } from '@/db/repositories/dataset.repository'
import { storageErrorMessage, toStorageError } from '@/db/storage-errors'
import type { LinkedFileHandle, SourceFileType } from '@/domain/dataset.types'
import { ImportError, MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_LABEL, buildTableDataset, validateFile } from '@/services/file-import.service'
import { extractTableCandidates, type TableCandidate } from '@/services/table-extraction.service'
import { parseCroissantMetadata, selectBestDistribution } from '@/services/croissant.service'

export interface PendingImport {
  file: File
  fileType: SourceFileType
  candidates: TableCandidate[]
  handle?: LinkedFileHandle
}

export interface PasswordPending {
  file: File
  fileType: SourceFileType
  error: string | null
  handle?: LinkedFileHandle
}

export function checkLargeFile(file: File) {
  const sizeMB = file.size / (1024 * 1024)
  const isMobile = typeof navigator !== 'undefined' && /Mobi|Android/i.test(navigator.userAgent)
  const deviceMemory = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory : undefined
  const isLowMemory = deviceMemory !== undefined && deviceMemory <= 4

  if (sizeMB > 30 && (isMobile || isLowMemory)) {
    toast.warning('File besar terdeteksi', {
      description: `Perangkat Anda mungkin melambat saat memproses ${sizeMB.toFixed(1)} MB. Mohon tunggu hingga selesai.`,
    })
  }
}

export function useDatasetImport() {
  const navigate = useNavigate()
  const { addDataset } = useDashboardStore()
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<PendingImport | null>(null)
  const [passwordPending, setPasswordPending] = useState<PasswordPending | null>(null)

  async function finalizeImport(
    file: File,
    fileType: SourceFileType,
    candidate: TableCandidate,
    columns: string[],
    handle?: LinkedFileHandle,
  ) {
    const dataset = await buildTableDataset({
      fileName: file.name,
      fileType,
      tableTitle: candidate.title,
      columns,
      rows: candidate.rows,
    })
    if (handle) dataset.sourceHandle = handle
    addDataset(dataset)
    void datasetRepository.save(dataset).catch((cause) => {
      const storageError = toStorageError(cause)
      toast.warning('Dataset tidak tersimpan permanen', { description: storageErrorMessage(storageError) })
    })
    setError(null)
    toast.success('Tabel diimpor', {
      description: `${dataset.rowCount} baris · ${dataset.columns.length} kolom.${handle ? ' File sumber tertaut untuk perbaruan satu klik.' : ''}`,
    })
    navigate(`/data-preview/${dataset.id}`)
  }

  async function runExtraction(file: File, fileType: SourceFileType, password?: string, handle?: LinkedFileHandle) {
    try {
      let candidates: TableCandidate[]
      try {
        candidates = await extractTableCandidates(file, fileType, password)
      } catch (caught) {
        // Preserve support for Croissant JSON files that point at a separate data file.
        if (fileType !== 'json' || !(caught instanceof ImportError && caught.code === 'no-rows')) throw caught
        const croissant = parseCroissantMetadata(await file.text())
        const distribution = selectBestDistribution(croissant.distributions)
        if (!distribution?.contentUrl) throw caught
        if (!/^https?:\/\//i.test(distribution.contentUrl)) {
          throw new ImportError('corrupted-file', `URL data Croissant "${distribution.contentUrl}" membutuhkan koneksi internet.`)
        }
        let host: string
        try {
          host = new URL(distribution.contentUrl).host
        } catch {
          throw new ImportError('corrupted-file', 'URL data Croissant tidak valid.')
        }
        if (!window.confirm(`File ini meminta Dashcraft mengunduh data dari ${host}. Lanjutkan?`)) {
          throw new ImportError('corrupted-file', 'Pengunduhan data Croissant dibatalkan.')
        }
        const response = await fetch(distribution.contentUrl)
        if (!response.ok) throw new Error('Data yang dirujuk file Croissant ini tidak dapat diunduh.')
        const declaredSize = Number(response.headers.get('content-length'))
        if (Number.isFinite(declaredSize) && declaredSize > MAX_FILE_SIZE_BYTES) {
          throw new ImportError('file-too-large', `File terlalu besar. Batas ukuran saat ini ${MAX_FILE_SIZE_LABEL}.`)
        }
        const blob = await response.blob()
        const dataFile = new File([blob], distribution.id || 'dataset.csv', { type: distribution.encodingFormat || 'text/csv' })
        const dataType = validateFile(dataFile)
        candidates = await extractTableCandidates(dataFile, dataType)
        setPending({ file: dataFile, fileType: dataType, candidates })
        setPasswordPending(null)
        return
      }
      setPending({ file, fileType, candidates, handle })
      setPasswordPending(null)
    } catch (caught) {
      if (caught instanceof ImportError && caught.code === 'password-required') {
        setPasswordPending({ file, fileType, error: null, handle })
        return
      }
      if (caught instanceof ImportError && (caught.code === 'wrong-password' || caught.code === 'unsupported-encryption')) {
        setPasswordPending((current) => current
          ? { ...current, error: caught.message }
          : { file, fileType, error: caught.message, handle })
        return
      }
      throw caught
    }
  }

  async function handleFile(file: File, handle?: LinkedFileHandle) {
    checkLargeFile(file)
    setError(null)
    setProcessing(true)
    try {
      const fileType = validateFile(file)
      await runExtraction(file, fileType, undefined, handle)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'File tidak dapat dibaca. Coba file lain.'
      setError(message)
      toast.error('File tidak dapat dibaca', { description: message })
    } finally {
      setProcessing(false)
    }
  }

  async function submitPassword(password: string) {
    if (!passwordPending || !password) return
    const { file, fileType, handle } = passwordPending
    setProcessing(true)
    try {
      await runExtraction(file, fileType, password, handle)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'File tidak dapat dibuka dengan password ini.'
      setPasswordPending((current) => current ? { ...current, error: message } : current)
    } finally {
      setProcessing(false)
    }
  }

  async function confirmTable(candidate: TableCandidate, columns: string[]) {
    if (!pending) return
    const { file, fileType, handle } = pending
    setPending(null)
    try {
      await finalizeImport(file, fileType, candidate, columns, handle)
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : 'Tabel yang dipilih tidak dapat diimpor.'
      setError(message)
      toast.error('Impor tabel gagal', { description: message })
    }
  }

  return {
    processing,
    error,
    pending,
    passwordPending,
    handleFile,
    submitPassword,
    cancelPassword: () => setPasswordPending(null),
    confirmTable,
    closeTable: () => setPending(null),
  }
}
