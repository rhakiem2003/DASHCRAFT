import { Eye } from 'lucide-react'
import type { Dataset } from '@/domain/dataset.types'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/lib/formatters'
import { cn } from '@/lib/utils'

export function DatasetSummary({
  dataset,
  onPreview,
}: {
  dataset: Dataset
  onPreview: () => void
}) {
  const blankCells = dataset.columns.reduce((total, column) => total + column.nullCount, 0)
  const mismatchCells = dataset.columns.reduce((total, column) => total + column.typeMismatchCount, 0)
  const totalCells = Math.max(1, dataset.rowCount * dataset.columns.length)
  const qualityScore = Math.max(0, Math.round(100 - (blankCells / totalCells) * 70 - (mismatchCells / totalCells) * 30))
  const qualityLabel = qualityScore >= 95 ? 'Sangat baik' : qualityScore >= 80 ? 'Baik' : qualityScore >= 60 ? 'Perlu ditinjau' : 'Bermasalah'
  const scoreTone = qualityScore >= 80 ? 'text-success' : qualityScore >= 60 ? 'text-warning' : 'text-destructive'
  const stats = [
    { label: 'Baris', value: formatNumber(dataset.rowCount, 'integer') },
    { label: 'Kolom', value: formatNumber(dataset.columns.length, 'integer') },
    { label: 'Sel kosong', value: formatNumber(blankCells, 'integer') },
    { label: 'Kesehatan data', value: `${qualityScore}%` },
  ]

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
      {stats.map((stat) => (
        <div key={stat.label} className="rounded-xl border bg-card px-4 py-3">
          <p className="text-xs text-muted-foreground">{stat.label}</p>
          <p className={cn('mt-1 text-xl font-semibold tracking-tight tabular-nums', stat.label === 'Kesehatan data' && scoreTone)}>{stat.value}</p>
          {stat.label === 'Kesehatan data' ? (
            <>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary" role="progressbar" aria-label="Skor kesehatan data" aria-valuenow={qualityScore} aria-valuemin={0} aria-valuemax={100}>
                <div className={cn('h-full rounded-full', qualityScore >= 80 ? 'bg-success' : qualityScore >= 60 ? 'bg-warning' : 'bg-destructive')} style={{ width: `${qualityScore}%` }} />
              </div>
              <p className="mt-1 text-[10px] text-muted-foreground">{qualityLabel} · {formatNumber(mismatchCells, 'integer')} nilai tidak cocok dengan tipe</p>
            </>
          ) : null}
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        onClick={onPreview}
        className="h-full min-h-[92px] flex-col items-start justify-center gap-1 rounded-xl border-brand/30 bg-brand-soft/20 px-4 py-3 text-left shadow-sm hover:border-brand hover:bg-brand-soft/50"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Eye className="size-4 text-brand" />
          Preview data
        </span>
        <span className="text-[11px] font-normal leading-snug text-muted-foreground">
          Lihat isi tabel dan nilai setiap kolom
        </span>
      </Button>
    </div>
  )
}
