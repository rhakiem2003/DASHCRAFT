import {
  Area,
  AreaChart,
  CartesianGrid,
  Dot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { ActiveDotProps, DotItemDotProps } from 'recharts'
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

export function AreaChartView({
  points,
  valueLabel,
  truncated,
  totalGroups,
  onSelectKey,
  selectedKeys = [],
}: ChartViewProps) {
  function renderDot({ cx, cy, index }: DotItemDotProps | ActiveDotProps, radius = 3) {
    const point = points[index]
    if (!point) return <g />
    return (
      <Dot
        key={point.key}
        cx={cx}
        cy={cy}
        r={radius}
        fill={chartColor(0)}
        strokeWidth={0}
        opacity={selectedKeys.length && !selectedKeys.includes(point.key) ? 0.25 : 1}
        cursor={onSelectKey ? 'pointer' : undefined}
        onClick={onSelectKey ? (_props, event) => {
          event.stopPropagation()
          onSelectKey(point.key)
        } : undefined}
      />
    )
  }

  return (
    <div className="h-full w-full min-h-0 flex-1 px-2 pb-3">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={points}
          margin={{ top: 8, right: 16, bottom: 8, left: 0 }}
        >
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_GRID_STROKE} />
          <XAxis
            dataKey="label"
            tick={CHART_AXIS_TICK_PROPS}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            tickFormatter={formatAxisTick}
            tick={CHART_AXIS_TICK_PROPS}
            axisLine={false}
            tickLine={false}
            width={56}
          />
          <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={formatTooltipValue} />
          <Area
            isAnimationActive={false}
            type="monotone"
            dataKey="value"
            name={valueLabel}
            stroke={chartColor(0)}
            fill={chartColor(0)}
            fillOpacity={selectedKeys.length ? 0.05 : 0.14}
            strokeOpacity={selectedKeys.length ? 0.35 : 1}
            strokeWidth={2}
            dot={onSelectKey || selectedKeys.length ? renderDot : false}
            activeDot={(props) => renderDot(props, 4)}
          />
        </AreaChart>
      </ResponsiveContainer>
      <ChartTruncationNote
        truncated={truncated}
        pointCount={points.length}
        totalGroups={totalGroups}
      />
    </div>
  )
}
