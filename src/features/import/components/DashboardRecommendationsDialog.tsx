import { useMemo, useState } from 'react'
import { BarChart3, Check, ChevronRight, Layers3 } from 'lucide-react'
import type { Dataset } from '@/domain/dataset.types'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { buildRecommendation } from '@/services/recommendation.service'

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

export function DashboardRecommendationsDialog({
  open,
  onOpenChange,
  dataset,
  onCreate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  dataset: Dataset
  onCreate: (selectedIndexes: number[]) => void
}) {
  const recommendation = useMemo(() => buildRecommendation(dataset), [dataset])
  const charts = recommendation.charts.slice(0, 5)
  const [selectedIndexes, setSelectedIndexes] = useState<number[] | null>(null)
  const selected = selectedIndexes ?? charts.map((_, index) => index)
  const selectedSet = new Set(selected)
  const kpiCount = recommendation.kpis.length

  function changeOpen(next: boolean) {
    if (!next) setSelectedIndexes(null)
    onOpenChange(next)
  }

  function toggle(index: number) {
    setSelectedIndexes((current) => {
      const values = current ?? charts.map((_, itemIndex) => itemIndex)
      return values.includes(index)
        ? values.filter((value) => value !== index)
        : [...values, index].sort((a, b) => a - b)
    })
  }

  function create() {
    if (selected.length === 0) return
    onCreate(selected)
    changeOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-h-[min(88vh,860px)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader className="pr-8">
          <div className="mb-1 flex items-center gap-2 text-brand">
            <BarChart3 className="size-4" aria-hidden="true" />
            <span className="text-xs font-semibold">Rekomendasi berbasis data</span>
          </div>
          <DialogTitle className="text-xl tracking-tight">Pilih visual yang ingin Anda bangun</DialogTitle>
          <DialogDescription className="max-w-2xl">
            Dashcraft membaca tipe kolom, rentang tanggal, dan variasi kategori untuk menyarankan
            visual yang paling masuk akal. Pilih satu atau beberapa sebelum dashboard dibuat.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-y py-3 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{dataset.name}</span>
          <span>{dataset.rowCount.toLocaleString('id-ID')} baris</span>
          <span>{dataset.columns.length} kolom</span>
          <span>{charts.length} rekomendasi tersedia</span>
        </div>

        {charts.length > 0 ? (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {charts.map((chart, index) => {
              const isSelected = selectedSet.has(index)
              const category = fieldName(chart.categoryFieldId, dataset)
              const value = fieldName(chart.valueFieldId, dataset)
              const series = fieldName(chart.seriesFieldId, dataset)
              return (
                <button
                  key={`${chart.chartType}-${chart.categoryFieldId}-${chart.valueFieldId}-${index}`}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => toggle(index)}
                  className={[
                    'group flex min-h-36 flex-col rounded-xl border p-4 text-left outline-none transition-colors',
                    'focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2',
                    isSelected
                      ? 'border-brand bg-brand-soft/60'
                      : 'border-border bg-card hover:border-foreground/25 hover:bg-secondary/40',
                  ].join(' ')}
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground">
                      <BarChart3 className="size-4" aria-hidden="true" />
                    </span>
                    {index === 0 ? (
                      <span className="mr-auto rounded-md bg-brand-soft px-2 py-1 text-[10px] font-semibold text-brand">Pilihan utama</span>
                    ) : null}
                    <span className={[
                      'flex size-5 items-center justify-center rounded-full border',
                      isSelected ? 'border-brand bg-brand text-white' : 'border-border text-transparent',
                    ].join(' ')}>
                      <Check className="size-3" aria-hidden="true" />
                    </span>
                  </span>
                  <span className="mt-3 block text-sm font-semibold leading-snug text-foreground">
                    {chart.title}
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                    {chart.reason}
                  </span>
                  <span className="mt-auto flex flex-wrap items-center gap-1.5 pt-3 text-[11px]">
                    <span className="rounded-md bg-secondary px-2 py-1 font-medium text-foreground">
                      {CHART_LABELS[chart.chartType] ?? 'Grafik'}
                    </span>
                    <span className="text-muted-foreground">
                      {AGGREGATION_LABELS[chart.aggregation] ?? chart.aggregation} {value === 'Jumlah data' ? '' : value}
                    </span>
                    <span className="w-full truncate text-muted-foreground">
                      {category}{chart.seriesFieldId ? ` × ${series}` : ''}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed p-6 text-center">
            <Layers3 className="mx-auto size-6 text-muted-foreground" />
            <p className="mt-2 text-sm font-semibold">Belum ada visual yang dapat direkomendasikan</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Periksa tipe kolom atau bersihkan data terlebih dahulu, lalu coba lagi.
            </p>
          </div>
        )}

        {charts.length > 0 && charts.length < 5 ? (
          <p className="text-xs leading-relaxed text-muted-foreground">
            Dataset ini mendukung {charts.length} rekomendasi yang berbeda. Kami tidak menambahkan
            opsi duplikat hanya untuk memenuhi jumlah lima.
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/60 px-3 py-2.5">
          <span className="text-xs text-muted-foreground">
            {kpiCount > 0
              ? `${kpiCount} KPI ringkasan ikut disertakan otomatis.`
              : 'Tidak ada KPI numerik yang cocok; visual dipilih berdasarkan kolom yang tersedia.'}
          </span>
          <span className="text-xs font-semibold tabular-nums text-foreground">
            {selected.length} dari {charts.length} dipilih
          </span>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" onClick={() => changeOpen(false)}>Batal</Button>
          <Button onClick={create} disabled={selected.length === 0}>
            Buat dashboard
            <ChevronRight className="size-4" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
