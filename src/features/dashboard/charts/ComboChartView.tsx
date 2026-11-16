import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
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
import type { TwoMeasureViewProps } from './types'

export function ComboChartView({
  points,
  valueLabel,
  secondaryLabel,
  truncated,
  totalGroups,
}: TwoMeasureViewProps) {
  return (
    <div className="px-2 pb-3">
      <ResponsiveContainer width="100%" height={280}>
        <ComposedChart data={points} margin={{ top: 8, right: 4, bottom: 8, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_GRID_STROKE} />
          <XAxis dataKey="label" tick={CHART_AXIS_TICK_PROPS} axisLine={false} tickLine={false} />
          <YAxis
            yAxisId="left"
            tickFormatter={formatAxisTick}
            tick={CHART_AXIS_TICK_PROPS}
            axisLine={false}
            tickLine={false}
            width={56}
          />
          <YAxis
            yAxisId="right"
            orientation="right"
            tickFormatter={formatAxisTick}
            tick={CHART_AXIS_TICK_PROPS}
            axisLine={false}
            tickLine={false}
            width={48}
          />
          <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={formatTooltipValue} />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: '#64748b' }} />
          <Bar
            yAxisId="left"
            dataKey="value"
            name={valueLabel}
            fill={chartColor(1)}
            radius={[4, 4, 0, 0]}
          />
          <Line
            yAxisId="right"
            type="monotone"
            dataKey="secondaryValue"
            name={secondaryLabel}
            stroke={chartColor(2)}
            strokeWidth={2.2}
            dot={{ r: 3, strokeWidth: 0, fill: chartColor(2) }}
          />
        </ComposedChart>
      </ResponsiveContainer>
      <ChartTruncationNote truncated={truncated} pointCount={points.length} totalGroups={totalGroups} />
    </div>
  )
}
