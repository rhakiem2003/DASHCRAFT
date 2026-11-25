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

export function ColumnChartView({
  points,
  valueLabel,
  truncated,
  totalGroups,
  onSelectKey,
  selectedKeys = [],
  gapless = false,
  colorByCategory = false,
}: ChartViewProps & { gapless?: boolean; colorByCategory?: boolean }) {
  return (
    <div className="h-full w-full min-h-0 flex-1 px-2 pb-3">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={points}
          margin={{ top: 8, right: 16, bottom: 8, left: 0 }}
          barCategoryGap={gapless ? 1 : '20%'}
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
            radius={gapless ? [2, 2, 0, 0] : [4, 4, 0, 0]}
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
