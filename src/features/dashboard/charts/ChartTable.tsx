import { formatNumber } from '@/lib/formatters'
import { ChartTruncationNote } from './ChartTruncationNote'
import type { ChartTableProps } from './types'

export function ChartTable({
  points,
  valueLabel,
  categoryLabel,
  truncated,
  totalGroups,
  onSelectKey,
  selectedKeys = [],
}: ChartTableProps) {
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-4 pb-4">
      <div className="chart-scroll min-h-0 min-w-0 max-h-[300px] flex-1 overflow-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-secondary/70 text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-medium">{categoryLabel}</th>
              <th className="px-3 py-2 text-right font-medium">{valueLabel}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point) => (
              <tr
                key={point.key}
                className="border-t"
                style={{ opacity: selectedKeys.length && !selectedKeys.includes(point.key) ? 0.25 : 1 }}
              >
                <td className="px-3 py-1.5">
                  {onSelectKey ? (
                    <button
                      type="button"
                      className="w-full cursor-pointer rounded text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                      aria-label={`${categoryLabel}: ${point.label}`}
                      aria-pressed={selectedKeys.includes(point.key)}
                      onClick={() => onSelectKey(point.key)}
                    >
                      {point.label}
                    </button>
                  ) : point.label}
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums">
                  {formatNumber(point.value)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ChartTruncationNote
        truncated={truncated}
        pointCount={points.length}
        totalGroups={totalGroups}
      />
    </div>
  )
}
