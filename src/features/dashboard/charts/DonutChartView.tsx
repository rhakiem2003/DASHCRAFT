import {
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts'
import { CHART_TOOLTIP_STYLE, chartColor, formatTooltipValue } from './chart-theme'
import { ChartTruncationNote } from './ChartTruncationNote'
import type { ChartViewProps } from './types'

export function DonutChartView({
  points,
  truncated,
  totalGroups,
  onSelectKey,
  selectedKeys = [],
}: ChartViewProps) {
  return (
    <div className="h-full w-full min-h-0 flex-1 px-2 pb-3">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            isAnimationActive={false}
            data={points}
            dataKey="value"
            nameKey="label"
            innerRadius="55%"
            outerRadius="82%"
            paddingAngle={2}
            stroke="var(--card, #ffffff)"
            strokeWidth={2}
            onClick={onSelectKey ? (_sector, index) => {
              const point = points[index]
              if (point) onSelectKey(point.key)
            } : undefined}
          >
            {points.map((point, index) => (
              <Cell
                key={point.key}
                fill={chartColor(index)}
                opacity={selectedKeys.length && !selectedKeys.includes(point.key) ? 0.25 : 1}
                cursor={onSelectKey ? 'pointer' : undefined}
              />
            ))}
          </Pie>
          <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={formatTooltipValue} />
          <Legend
            verticalAlign="bottom"
            iconType="circle"
            iconSize={8}
            wrapperStyle={{ fontSize: 12, color: 'var(--muted-foreground, #64748b)' }}
          />
        </PieChart>
      </ResponsiveContainer>
      <ChartTruncationNote
        truncated={truncated}
        pointCount={points.length}
        totalGroups={totalGroups}
      />
    </div>
  )
}
