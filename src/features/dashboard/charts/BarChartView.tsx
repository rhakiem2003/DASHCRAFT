import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  CHART_AXIS_TICK_PROPS,
  CHART_GRID_STROKE,
  CHART_TOOLTIP_STYLE,
  chartColor,
  formatAxisTick,
  formatTooltipValue,
} from './chart-theme'
import { ChartTruncationNote } from './ChartTruncationNote'
import type { ChartViewProps } from './types'

export function BarChartView({
  points,
  valueLabel,
  truncated,
  totalGroups,
  onSelectKey,
  selectedKeys = [],
  colorByCategory = false,
}: ChartViewProps & { colorByCategory?: boolean }) {
  return (
    <div className="h-full w-full min-h-0 flex-1 px-2 pb-3">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={points}
          layout="vertical"
          margin={{ top: 8, right: 20, bottom: 8, left: 8 }}
        >
          <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={CHART_GRID_STROKE} />
          <XAxis
            type="number"
            tickFormatter={formatAxisTick}
            tick={CHART_AXIS_TICK_PROPS}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="label"
            width={110}
            tick={CHART_AXIS_TICK_PROPS}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={CHART_TOOLTIP_STYLE}
            formatter={formatTooltipValue}
            cursor={{ fill: 'rgba(148, 163, 184, 0.12)' }}
          />
          <Bar
            isAnimationActive={false}
            dataKey="value"
            name={valueLabel}
            fill={chartColor(0)}
            radius={[0, 4, 4, 0]}
            onClick={onSelectKey ? ({ payload }) => {
              if (typeof payload?.key === 'string') onSelectKey(payload.key)
            } : undefined}
          >
            {points.map((point, index) => (
              <Cell
                key={point.key}
                fill={chartColor(colorByCategory ? index : 0)}
                opacity={selectedKeys.length && !selectedKeys.includes(point.key) ? 0.25 : 1}
                cursor={onSelectKey ? 'pointer' : undefined}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
      <ChartTruncationNote
        truncated={truncated}
        pointCount={points.length}
        totalGroups={totalGroups}
      />
    </div>
  )
}
