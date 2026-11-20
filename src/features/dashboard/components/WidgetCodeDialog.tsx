import { useState } from 'react'
import { Check, ClipboardCopy, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import type { DatasetColumn } from '@/domain/dataset.types'
import type { DashboardWidget } from '@/domain/dashboard.types'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { applyWidgetJson, widgetToJson } from '@/services/widget-code.service'

export function WidgetCodeDialog({
  widget,
  columns,
  onOpenChange,
  onApply,
}: {
  widget: DashboardWidget
  columns: DatasetColumn[]
  onOpenChange: (open: boolean) => void
  onApply: (widget: DashboardWidget) => void
}) {
  const [draft, setDraft] = useState(() => widgetToJson(widget))
  const [error, setError] = useState<string | null>(null)

  async function copyJson() {
    try {
      await navigator.clipboard.writeText(draft)
      toast.success('JSON disalin', {
        description: 'Tempel ke AI, minta perubahan yang Anda inginkan, lalu tempel hasilnya kembali ke sini dan klik "Terapkan".',
      })
    } catch {
      toast.error('Tidak dapat menyalin otomatis', { description: 'Blok seluruh teks di kotak kode lalu salin manual (Ctrl+C).' })
    }
  }

  function apply() {
    const result = applyWidgetJson(draft, widget, columns)
    if (!result.ok) {
      setError(result.error)
      return
    }
    onApply(result.widget)
    toast.success('Kode widget diterapkan', { description: 'Periksa hasilnya di dashboard — Simpan untuk menyimpan permanen.' })
    onOpenChange(false)
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Kode widget untuk AI</DialogTitle>
          <DialogDescription>
            Salin JSON ini ke AI (ChatGPT, Gemini, Claude, dll.), minta redesign atau perubahan konfigurasi,
            lalu tempel hasilnya di sini. Id, jenis, dan urutan widget dikunci otomatis; konfigurasi divalidasi
            sebelum diterapkan.
          </DialogDescription>
        </DialogHeader>

        <textarea
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value)
            setError(null)
          }}
          rows={16}
          spellCheck={false}
          aria-label="Kode JSON widget"
          className="w-full resize-y rounded-md border bg-secondary/30 p-3 font-mono text-xs leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        />

        {error ? (
          <p role="alert" className="rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs leading-relaxed text-destructive">
            {error}
          </p>
        ) : null}

        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            variant="ghost"
            onClick={() => {
              setDraft(widgetToJson(widget))
              setError(null)
            }}
          >
            <RotateCcw className="size-4" />
            Reset
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => void copyJson()}>
              <ClipboardCopy className="size-4" />
              Salin JSON
            </Button>
            <Button onClick={apply}>
              <Check className="size-4" />
              Terapkan
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}