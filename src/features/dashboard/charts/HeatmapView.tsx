import { formatCompactNumber, formatNumber } from '@/lib/formatters'
import { ChartTruncationNote } from './ChartTruncationNote'
import { SeriesTruncationNote } from './SeriesTruncationNote'
import type { MatrixViewProps } from './types'

const HEAT_RGB = '30, 58, 138'

function heatStyle(value: number, max: number) {
  const ratio = max > 0 ? Math.max(0, value) / max : 0
  return {
    backgroundColor: `rgba(${HEAT_RGB}, ${0.06 + ratio * 0.84})`,
    color: ratio > 0.5 ? '#ffffff' : '#0f172a',
  }
}

export function HeatmapView({ matrix, valueLabel, categoryLabel, seriesLabel }: MatrixViewProps) {
  let max = 0
  for (const row of matrix.rows) {
    for (const series of matrix.series) {
      max = Math.max(max, row.values[series.key] ?? 0)
    }
  }

  return (
    <div className="px-4 pb-4">
      <div className="max-h-[300px] overflow-auto rounded-lg border">
        <table className="w-full border-separate border-spacing-0.5 text-xs">
          <caption className="sr-only">
            {valueLabel} per {categoryLabel} dan {seriesLabel}
          </caption>
          <thead className="sticky top-0 bg-card text-muted-foreground">
            <tr>
              <th className="px-2 py-2 text-left font-medium">
                {categoryLabel} / {seriesLabel}
              </th>
              {matrix.series.map((series) => (
                <th key={series.key} className="px-2 py-2 text-right font-medium">
                  {series.label}
                </th>
              ))}
              <th className="px-2 py-2 text-right font-semibold text-foreground">Total</th>
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((row) => (
              <tr key={row.key}>
                <th scope="row" className="px-2 py-1.5 text-left font-medium">
                  {row.label}
                </th>
                {matrix.series.map((series) => {
                  const value = row.values[series.key]
                  return (
                    <td
                      key={series.key}
                      title={value === undefined ? undefined : formatNumber(value)}
                      className="rounded px-2 py-1.5 text-right tabular-nums"
                      style={value === undefined ? undefined : heatStyle(value, max)}
                    >
                      {value === undefined ? '–' : formatCompactNumber(value)}
                    </td>
                  )
                })}
                <td className="px-2 py-1.5 text-right font-semibold tabular-nums">
                  {formatCompactNumber(row.total)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ChartTruncationNote
        truncated={matrix.truncated}
        pointCount={matrix.rows.length}
        totalGroups={matrix.totalGroups}
      />
      <SeriesTruncationNote matrix={matrix} noun="kolom" />
    </div>
  )
}
