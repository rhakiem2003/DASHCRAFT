import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import type { WorkBook } from 'xlsx'
import { useDashboardStore } from '@/state/dashboard-store'
import { datasetRepository } from '@/db/repositories/dataset.repository'
import { storageErrorMessage, toStorageError } from '@/db/storage-errors'
import type { SourceFileType } from '@/domain/dataset.types'
import {
  ImportError,
  buildDataset,
  listSheets,
  parseWorkbook,
  validateFile,
} from '@/services/file-import.service'
import { parseCroissantMetadata, selectBestDistribution } from '@/services/croissant.service'

export interface PendingImport {
  file: File
  workbook: WorkBook
  sheets: string[]
  fileType: SourceFileType
}

export function checkLargeFile(file: File) {
  const sizeMB = file.size / (1024 * 1024)
  const isMobile = typeof navigator !== 'undefined' && /Mobi|Android/i.test(navigator.userAgent)
  const deviceMemory = typeof navigator !== 'undefined' ? (navigator as Navigator & { deviceMemory?: number }).deviceMemory : undefined
  const isLowMemory = deviceMemory !== undefined && deviceMemory <= 4

  if (sizeMB > 30 && (isMobile || isLowMemory)) {
    toast.warning('File besar terdeteksi', {
      description: `Perangkat Anda mungkin melambat saat memproses ${sizeMB.toFixed(1)} MB. Lanjutkan?`,
    })
  }
}

export function useDatasetImport() {
  const navigate = useNavigate()
  const { addDataset } = useDashboardStore()
  const [processing, setProcessing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<PendingImport | null>(null)

  async function finalizeImport(
    file: File,
    workbook: WorkBook,
    fileType: SourceFileType,
    sheetName: string | undefined,
  ) {
    const dataset = await buildDataset({
      workbook,
      fileName: file.name,
      fileType,
      sheetName: fileType === 'csv' ? undefined : sheetName,
    })
    addDataset(dataset)
    void datasetRepository.save(dataset).catch((cause) => {
      const error = toStorageError(cause)
      toast.warning('Dataset tidak tersimpan permanen', {
        description: storageErrorMessage(error),
      })
    })
    setError(null)
    toast.success('File berhasil dibaca', {
      description: `${dataset.rowCount} baris · ${dataset.columns.length} kolom.`,
    })
    navigate(`/data-preview/${dataset.id}`)
  }

async function handleCroissantFile(file: File) {
    setError(null)
    setProcessing(true)
    try {
      const text = await file.text()
      const croissant = parseCroissantMetadata(text)
      const bestDist = selectBestDistribution(croissant.distributions)
      if (!bestDist) {
        throw new ImportError('no-sheets', 'Tidak ada file data yang ditemukan dalam metadata Croissant.')
      }

      if (bestDist.contentUrl.startsWith('http://') || bestDist.contentUrl.startsWith('https://')) {
        const res = await fetch(bestDist.contentUrl)
        if (!res.ok) throw new Error('Gagal mengunduh file data dari URL distribusi.')
        const blob = await res.blob()
        const dataFile = new File([blob], bestDist.id || 'dataset.csv', {
            type: bestDist.encodingFormat || 'text/csv'
        })
        checkLargeFile(dataFile)
        await handleFile(dataFile)
      } else {
        throw new ImportError('corrupted-file', `URL distribusi "${bestDist.contentUrl}" memerlukan akses internet.`)
      }
    } catch (caught: any) {
      const message = caught?.message || 'Gagal memproses metadata Croissant.'
      setError(message)
      toast.error('Gagal import Croissant', { description: message })
      setProcessing(false)
    }
  }

  async function handleFile(file: File) {
    checkLargeFile(file)
    setError(null)
    setProcessing(true)
    try {
      const fileType = validateFile(file)
      const workbook = await parseWorkbook(file)
      const sheets = listSheets(workbook)

      if (fileType !== 'csv' && sheets.length > 1) {
        setPending({ file, workbook, sheets, fileType })
        return
      }

      await finalizeImport(file, workbook, fileType, sheets[0])
    } catch (caught) {
      const message =
        caught instanceof ImportError
          ? caught.message
          : 'Terjadi kesalahan saat membaca file. Coba file lain.'
      setError(message)
      toast.error('File gagal dibaca', { description: message })
    } finally {
      setProcessing(false)
    }
  }

  async function confirmSheet(sheetName: string) {
    if (!pending) return
    const { file, workbook, fileType } = pending
    setPending(null)
    try {
      await finalizeImport(file, workbook, fileType, sheetName)
    } catch (caught) {
      const message =
        caught instanceof ImportError
          ? caught.message
          : 'Worksheet tidak dapat diproses. Coba sheet lain.'
      setError(message)
      toast.error('Worksheet gagal diproses', { description: message })
    }
  }

  return {
    processing,
    error,
    pending,
    handleFile,
    handleCroissantFile,
    confirmSheet,
    closeSheet: () => setPending(null),
  }
}
