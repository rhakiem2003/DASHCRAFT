import { useState, type RefObject } from 'react'
import { toast } from 'sonner'
import type { Dashboard } from '@/domain/dashboard.types'
import type { Dataset, DatasetRow } from '@/domain/dataset.types'
import { EMPTY_FILTER_STATE, type ActiveFilterState } from '@/domain/filter.types'
import {
  buildCsv,
  buildExportFileName,
  captureNodeAsPng,
  downloadCsv,
  downloadPdfFromImage,
  downloadPngDataUrl,
  downloadBlob,
  waitForVisuals,
  type ExportFormat,
  type PdfLayout,
} from '@/services/export.service'
import { buildPowerBiProjectZip } from '@/services/powerbi-export.service'
import { buildDashboardExcelBlob } from '@/services/excel-export.service'
import { generateDashboardVbaExport, type DashboardVbaExport } from '@/services/dashboard-vba-export.service'

export function useDashboardExport({
  dashboard,
  dataset,
  filteredRows,
  filterState,
  targetRef,
}: {
  dashboard: Dashboard | null
  dataset: Dataset | null
  filteredRows: DatasetRow[]
  filterState: ActiveFilterState
  targetRef: RefObject<HTMLDivElement | null>
}) {
  const [busy, setBusy] = useState<ExportFormat | null>(null)
  const [activePdfLayout, setActivePdfLayout] = useState<PdfLayout | null>(null)
  const [excelVbaResult, setExcelVbaResult] = useState<DashboardVbaExport | null>(null)
  const [excelVbaOpen, setExcelVbaOpen] = useState(false)
  const canExportImage = dashboard?.widgets.some((widget) => widget.visible) ?? false
  const canExportCsv = dataset !== null && filteredRows.length > 0
  const canExportPowerBi = dataset !== null && dataset.rows.length > 0 && dataset.columns.length > 0
  const canExportXlsx = canExportPowerBi

  async function exportAs(format: ExportFormat, pdfLayout: PdfLayout = 'desktop'): Promise<void> {
    if (!dashboard || !dataset || busy) return

    if (format === 'xlsm' || format === 'excel-vba') {
      try {
        setExcelVbaResult(generateDashboardVbaExport(dashboard, dataset))
        setExcelVbaOpen(true)
      } catch (cause) {
        toast.error('Excel VBA export failed', {
          description: cause instanceof Error ? cause.message : 'Check that the dashboard has visible visuals and data.',
        })
      }
      return
    }

    if (format === 'csv') {
      if (filteredRows.length === 0) {
        toast.info('Tidak ada baris untuk diekspor', {
          description: 'Ubah atau reset filter terlebih dahulu.',
        })
        return
      }
      try {
        downloadCsv(
          buildCsv(filteredRows, dataset.columns),
          buildExportFileName(dashboard.name, 'csv'),
        )
        toast.success('CSV diunduh')
      } catch {
        toast.error('Ekspor CSV gagal', {
          description: 'Coba lagi setelah filter diterapkan ulang.',
        })
      }
      return
    }

    if (format === 'xlsx') {
      if (!canExportXlsx) {
        toast.info('Dataset belum siap untuk ekspor Excel')
        return
      }
      setBusy(format)
      try {
        let snapshot: { dataUrl: string; width: number; height: number } | undefined
        const node = targetRef.current
        if (node && canExportImage) {
          const previousExporting = node.dataset.exporting
          node.dataset.exporting = 'true'
          try {
            await waitForVisuals()
            snapshot = {
              dataUrl: await captureNodeAsPng(node),
              width: node.scrollWidth,
              height: node.scrollHeight,
            }
          } finally {
            if (previousExporting === undefined) delete node.dataset.exporting
            else node.dataset.exporting = previousExporting
          }
        }
        const blob = buildDashboardExcelBlob(
          dashboard,
          dataset,
          filteredRows,
          filterState ?? EMPTY_FILTER_STATE,
          snapshot,
        )
        downloadBlob(blob, buildExportFileName(dashboard.name, 'xlsx'))
        toast.success('Workbook Excel (.xlsx) diunduh', {
          description: 'Workbook memuat data sumber, ringkasan filter, dan snapshot dashboard statis.',
        })
      } catch (cause) {
        toast.error('Ekspor Excel gagal', {
          description: cause instanceof Error ? cause.message : 'Periksa dataset lalu coba lagi.',
        })
      } finally {
        setBusy(null)
      }
      return
    }

    if (format === 'pbip') {
      if (!canExportPowerBi) {
        toast.info('Dataset belum siap untuk ekspor Power BI')
        return
      }
      setBusy(format)
      try {
        const blob = buildPowerBiProjectZip(dashboard, dataset)
        downloadBlob(blob, buildExportFileName(dashboard.name, 'pbip') + '.zip')
        toast.success('Power BI Project diunduh', {
          description: 'Ekstrak ZIP, lalu buka file .pbip di Power BI Desktop.',
        })
      } catch (cause) {
        toast.error('Ekspor Power BI gagal', {
          description: cause instanceof Error ? cause.message : 'Periksa dataset lalu coba lagi.',
        })
      } finally {
        setBusy(null)
      }
      return
    }

    const node = targetRef.current
    if (!node || !canExportImage) {
      toast.info('Belum ada visual untuk diekspor')
      return
    }

    setBusy(format)
    if (format === 'pdf') setActivePdfLayout(pdfLayout)
    try {
      await waitForVisuals()
      const previousLayout = node.dataset.pdfLayout
      const previousFit = node.dataset.fit
      if (format === 'pdf') {
        node.dataset.pdfLayout = pdfLayout
        node.dataset.fit = 'page'
        node.dataset.pdfCapture = 'true'
      }
      node.dataset.exporting = 'true'
      let dataUrl: string
      try {
        dataUrl = await captureNodeAsPng(node)
      } finally {
        delete node.dataset.exporting
        delete node.dataset.pdfCapture
        if (previousLayout === undefined) delete node.dataset.pdfLayout
        else node.dataset.pdfLayout = previousLayout
        if (previousFit === undefined) delete node.dataset.fit
        else node.dataset.fit = previousFit
      }
      const fileName = buildExportFileName(dashboard.name, format)
      if (format === 'png') {
        downloadPngDataUrl(dataUrl, fileName)
      } else {
        await downloadPdfFromImage(dataUrl, fileName, pdfLayout)
      }
      toast.success(format === 'png' ? 'PNG diunduh' : 'PDF diunduh')
    } catch {
      toast.error('Ekspor gagal', {
        description: 'Coba lagi setelah dashboard selesai dimuat.',
      })
    } finally {
      setBusy(null)
      setActivePdfLayout(null)
    }
  }

  return {
    busy,
    activePdfLayout,
    canExportImage,
    canExportCsv,
    canExportXlsx,
    canExportPowerBi,
    excelVbaResult,
    excelVbaOpen,
    setExcelVbaOpen,
    exportAs,
  }
}
