import { useMemo } from 'react'
import { Plus } from 'lucide-react'
import type { ChartRecommendation, ChartSpec } from '@/domain/dashboard.types'
import type { Dataset } from '@/domain/dataset.types'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { CHART_TYPE_LABELS, suggestVisuals } from '@/services/chart-advisor.service'

function SuggestionList({
  dataset,
  existing,
  onPick,
  onPickBlank,
}: {
  dataset: Dataset
  existing: ChartSpec[]
  onPick: (recommendation: ChartRecommendation) => void
  onPickBlank: () => void
}) {
  const suggestions = useMemo(() => suggestVisuals(dataset, existing), [dataset, existing])

  return (
    <div className="grid max-h-[60vh] gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
      {suggestions.map((suggestion) => (
        <button
          key={`${suggestion.chartType}-${suggestion.title}`}
          type="button"
          onClick={() => onPick(suggestion)}
          className="rounded-lg border bg-card p-3 text-left transition-colors hover:border-brand/50 hover:bg-secondary/50"
        >
          <span className="block text-[10px] font-medium tracking-wide text-brand uppercase">
            {CHART_TYPE_LABELS[suggestion.chartType]}
          </span>
          <span className="mt-0.5 block text-sm font-semibold">{suggestion.title}</span>
          <span className="mt-1 block text-[11px] leading-snug text-muted-foreground">
            {suggestion.reason}
          </span>
        </button>
      ))}
      <button
        type="button"
        onClick={onPickBlank}
        className="flex min-h-24 flex-col items-center justify-center gap-1 rounded-lg border border-dashed p-3 text-center text-muted-foreground transition-colors hover:border-brand/50 hover:text-foreground"
      >
        <Plus className="size-4" />
        <span className="text-sm font-medium">Grafik kosong</span>
        <span className="text-[11px]">Atur sendiri dari awal</span>
      </button>
    </div>
  )
}

export function AddVisualDialog({
  open,
  onOpenChange,
  dataset,
  existing,
  onAdd,
  onAddBlank,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  dataset: Dataset
  existing: ChartSpec[]
  onAdd: (recommendation: ChartRecommendation) => void
  onAddBlank: () => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Tambah visual</DialogTitle>
          <DialogDescription>
            Ide grafik yang disusun dari kolom data Anda. Pilih satu untuk langsung ditambahkan.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <SuggestionList
            dataset={dataset}
            existing={existing}
            onPick={(recommendation) => {
              onAdd(recommendation)
              onOpenChange(false)
            }}
            onPickBlank={() => {
              onAddBlank()
              onOpenChange(false)
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
