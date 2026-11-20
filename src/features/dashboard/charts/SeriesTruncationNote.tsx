import type { AggregateMatrixResult } from '@/services/aggregation.service'

export function SeriesTruncationNote({
  matrix,
  noun,
}: {
  matrix: AggregateMatrixResult
  noun: string
}) {
  if (!matrix.seriesTruncated) return null

  return (
    <p className="text-center text-[11px] text-muted-foreground">
      Menampilkan {matrix.series.length} dari {matrix.totalSeries} {noun} teratas.
    </p>
  )
}
