import { formatCompactNumber, formatNumber } from '@/lib/formatters'
import { ChartTruncationNote } from './ChartTruncationNote'
import { SeriesTruncationNote } from './SeriesTruncationNote'
import type { MatrixViewProps } from './types'

function heatStyle(value: number, max: number) {
  const ratio = max > 0 ? Math.max(0, value) / max : 0
  // Ramp from the card surface toward the themed chart color so the heatmap
  // follows the active palette instead of a fixed blue.
  const strength = Math.round(8 + ratio * 88)
  return {
    backgroundColor: `color-mix(in srgb, var(--dashboard-chart-1, #1d4ed8) ${strength}%, var(--card, #ffffff))`,
    color: ratio > 0.55 ? '#ffffff' : 'var(--foreground, #0f172a)',
  }
}

export function HeatmapView({
  matrix,
  valueLabel,
  categoryLabel,
  seriesLabel,
  onSelectKey,
  onSelectSeries,
  selectedKeys = [],
  selectedSeries = [],
}: MatrixViewProps) {
  let max = 0
  for (const row of matrix.rows) {
    for (const series of matrix.series) {
      max = Math.max(max, row.values[series.key] ?? 0)
    }
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-4 pb-4">
      <div className="chart-scroll min-h-0 min-w-0 max-h-[300px] flex-1 overflow-auto rounded-lg border">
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
                <th key={series.key} scope="col" className="px-2 py-2 text-right font-medium">
                  {onSelectSeries ? (
                    <button
                      type="button"
                      className="w-full cursor-pointer rounded text-right focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      aria-label={`${seriesLabel}: ${series.label}`}
                      aria-pressed={selectedSeries.includes(series.label)}
                      onClick={() => onSelectSeries(series.label)}
                    >
                      {series.label}
                    </button>
                  ) : series.label}
                </th>
              ))}
              <th className="px-2 py-2 text-right font-semibold text-foreground">Total</th>
            </tr>
          </thead>
          <tbody>
            {matrix.rows.map((row) => (
              <tr key={row.key}>
                <th scope="row" className="px-2 py-1.5 text-left font-medium">
                  {onSelectKey ? (
                    <button
                      type="button"
                      className="w-full cursor-pointer rounded text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      aria-label={`${categoryLabel}: ${row.label}`}
                      aria-pressed={selectedKeys.includes(row.key)}
                      onClick={() => onSelectKey(row.key)}
                    >
                      {row.label}
                    </button>
                  ) : row.label}
                </th>
                {matrix.series.map((series) => {
                  const value = row.values[series.key]
                  const matchesSelection = (
                    (!selectedKeys.length || selectedKeys.includes(row.key)) &&
                    (!selectedSeries.length || selectedSeries.includes(series.label))
                  )
                  return (
                    <td
                      key={series.key}
                      title={value === undefined ? undefined : formatNumber(value)}
                      className={onSelectKey && value !== undefined
                        ? 'rounded p-0 text-right tabular-nums'
                        : 'rounded px-2 py-1.5 text-right tabular-nums'}
                      style={value === undefined ? undefined : {
                        ...heatStyle(value, max),
                        opacity: matchesSelection ? 1 : 0.25,
                      }}
                    >
                      {value === undefined ? '–' : onSelectKey ? (
                        <button
                          type="button"
                          className="w-full cursor-pointer rounded px-2 py-1.5 text-right focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                          aria-label={`${categoryLabel}: ${row.label}, ${seriesLabel}: ${series.label}, ${valueLabel}: ${formatNumber(value)}`}
                          aria-pressed={Boolean(selectedKeys.length || selectedSeries.length) && matchesSelection}
                          onClick={() => onSelectKey(row.key, series.label)}
                        >
                          {formatCompactNumber(value)}
                        </button>
                      ) : formatCompactNumber(value)}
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
