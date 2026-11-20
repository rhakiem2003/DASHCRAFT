import { useState } from 'react'
import { Check, Clipboard, Download } from 'lucide-react'
import { toast } from 'sonner'
import type { Dashboard } from '@/domain/dashboard.types'
import type { Dataset } from '@/domain/dataset.types'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { sanitizeFileName, downloadBlob } from '@/services/export.service'
import { buildDashboardXlsmStarterBlob } from '@/services/excel-export.service'
import { dashboardVbaBasFile, type DashboardVbaExport } from '@/services/dashboard-vba-export.service'
import { VBA_EXPORT_STEPS, VBA_EXPORT_TROUBLESHOOTING } from '@/services/excel-vba-support.service'

export function ExcelVbaExportDialog({
  open,
  onOpenChange,
  result,
  dashboard,
  dataset,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  result: DashboardVbaExport | null
  dashboard: Dashboard
  dataset: Dataset
}) {
  const [copied, setCopied] = useState(false)

  async function copyCode(): Promise<void> {
    if (!result) return
    try {
      await navigator.clipboard.writeText(result.code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
      toast.success('Kode VBA disalin')
    } catch {
      toast.error('Gagal menyalin kode', { description: 'Pilih kode di blok lalu salin secara manual.' })
    }
  }

  function downloadModule(): void {
    if (!result) return
    const blob = new Blob([dashboardVbaBasFile(result.code)], { type: 'text/plain;charset=us-ascii' })
    downloadBlob(blob, result.fileName)
  }

  function downloadStarter(): void {
    try {
      const blob = buildDashboardXlsmStarterBlob(dashboard, dataset)
      downloadBlob(blob, `${sanitizeFileName(dashboard.name)}-starter.xlsm`)
      toast.success('Workbook starter .xlsm diunduh', {
        description: 'Workbook berisi data; impor module .bas lalu jalankan makro untuk membuat dashboard.',
      })
    } catch (cause) {
      toast.error('Workbook .xlsm gagal dibuat', {
        description: cause instanceof Error ? cause.message : 'Periksa dataset lalu coba lagi.',
      })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Ekspor dashboard Excel (.xlsm)</DialogTitle>
          <DialogDescription>
            Kode VBA mengikuti KPI, grafik, slicer, dan timeline dashboard saat ini. Unduh workbook data dan module VBA, lalu jalankan macro untuk membangun dashboard interaktif di Excel.
          </DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          File .xlsm starter berisi data dan tabel Excel. Module VBA diimpor terpisah melalui file .bas atau disalin ke Module1; setelah macro dijalankan, simpan workbook agar dashboard live ikut tersimpan.
        </div>

        {result?.warnings.length ? (
          <section className="space-y-2 rounded-lg border border-amber-300 bg-amber-50/60 p-3 text-sm">
            <h3 className="font-semibold">Catatan ekspor</h3>
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              {result.warnings.map((warning, index) => (
                <li key={`${warning.title}-${index}`}><strong>{warning.title}:</strong> {warning.detail}</li>
              ))}
            </ul>
          </section>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={downloadStarter}>
            <Download className="size-4" />
            Unduh workbook .xlsm
          </Button>
          <Button variant="outline" onClick={() => void copyCode()} disabled={!result}>
            {copied ? <Check className="size-4" /> : <Clipboard className="size-4" />}
            {copied ? 'Tersalin' : 'Salin kode'}
          </Button>
          <Button variant="outline" onClick={downloadModule} disabled={!result}>
            <Download className="size-4" />
            Unduh .bas
          </Button>
        </div>

        <pre className="max-h-[42vh] overflow-auto rounded-lg border bg-slate-950 p-4 text-xs leading-relaxed text-slate-100">
          <code>{result?.code ?? ''}</code>
        </pre>

        <section className="space-y-2">
          <h3 className="font-semibold">Cara memakai</h3>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            {VBA_EXPORT_STEPS.map((step) => (
              <li key={step.title}><strong>{step.title}.</strong> {step.detail}</li>
            ))}
          </ol>
        </section>

        <section className="space-y-2 rounded-lg border bg-muted/30 p-3 text-sm">
          <h3 className="font-semibold">Troubleshooting</h3>
          <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
            {VBA_EXPORT_TROUBLESHOOTING.map((item) => (
              <li key={item.title}><strong>{item.title}:</strong> {item.detail}</li>
            ))}
          </ul>
        </section>
      </DialogContent>
    </Dialog>
  )
}
