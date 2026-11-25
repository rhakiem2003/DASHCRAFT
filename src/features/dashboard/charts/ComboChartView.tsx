import {
  Bar,
  CartesianGrid,
  Cell,
  Dot,
  ComposedChart,
  Legend,
  Line,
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
import type { TwoMeasureViewProps } from './types'

export function ComboChartView({
  points,
  valueLabel,
  secondaryLabel,
  truncated,
  totalGroups,
  onSelectKey,
  selectedKeys = [],
}: TwoMeasureViewProps) {
  function renderDot({ cx, cy, index }: DotItemDotProps | ActiveDotProps, radius = 3) {
    const point = points[index]
    if (!point) return <g />
    return (
      <Dot
        key={point.key}
        cx={cx}
        cy={cy}
        r={radius}
        fill={chartColor(2)}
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
        <ComposedChart
          data={points}
          margin={{ top: 8, right: 4, bottom: 8, left: 0 }}
        >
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
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: 'var(--muted-foreground, #64748b)' }} />
          <Bar
            isAnimationActive={false}
            yAxisId="left"
            dataKey="value"
            name={valueLabel}
            fill={chartColor(1)}
            radius={[4, 4, 0, 0]}
            onClick={onSelectKey ? ({ payload }) => {
              if (typeof payload?.key === 'string') onSelectKey(payload.key)
            } : undefined}
          >
            {points.map((point) => (
              <Cell
                key={point.key}
                opacity={selectedKeys.length && !selectedKeys.includes(point.key) ? 0.25 : 1}
                cursor={onSelectKey ? 'pointer' : undefined}
              />
            ))}
          </Bar>
          <Line
            isAnimationActive={false}
            yAxisId="right"
            type="monotone"
            dataKey="secondaryValue"
            name={secondaryLabel}
            stroke={chartColor(2)}
            strokeWidth={2.2}
            strokeOpacity={selectedKeys.length ? 0.35 : 1}
            dot={renderDot}
            activeDot={(props) => renderDot(props, 4)}
          />
        </ComposedChart>
      </ResponsiveContainer>
      <ChartTruncationNote truncated={truncated} pointCount={points.length} totalGroups={totalGroups} />
    </div>
  )
}
