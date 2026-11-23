import {
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatNumber } from '@/lib/formatters'
import type { AggregatedPoint } from '@/services/aggregation.service'
import {
  CHART_AXIS_TICK,
  CHART_AXIS_TICK_PROPS,
  CHART_GRID_STROKE,
  CHART_TOOLTIP_STYLE,
  chartColor,
  formatAxisTick,
} from './chart-theme'
import { ChartTruncationNote } from './ChartTruncationNote'
import type { TwoMeasureViewProps } from './types'

function ScatterTooltip({
  active,
  payload,
  valueLabel,
  secondaryLabel,
}: {
  active?: boolean
  payload?: ReadonlyArray<{ payload?: AggregatedPoint }>
  valueLabel: string
  secondaryLabel: string
}) {
  const point = active ? payload?.[0]?.payload : undefined
  if (!point) return null
  return (
    <div className="border bg-card px-3 py-2 text-xs" style={CHART_TOOLTIP_STYLE}>
      <p className="font-semibold">{point.label}</p>
      <p className="text-muted-foreground">
        {secondaryLabel}: {formatNumber(point.secondaryValue ?? 0)}
      </p>
      <p className="text-muted-foreground">
        {valueLabel}: {formatNumber(point.value)}
      </p>
    </div>
  )
}

export function ScatterChartView({
  points,
  valueLabel,
  secondaryLabel,
  truncated,
  totalGroups,
  onSelectKey,
  selectedKeys = [],
}: TwoMeasureViewProps) {
  return (
      <div className="h-full w-full min-h-0 flex-1 px-2 pb-3">
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 8, right: 16, bottom: 20, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} />
          <XAxis
            type="number"
            dataKey="secondaryValue"
            name={secondaryLabel}
            tickFormatter={formatAxisTick}
            tick={CHART_AXIS_TICK_PROPS}
            axisLine={false}
            tickLine={false}
            label={{
              value: secondaryLabel,
              position: 'insideBottom',
              offset: -12,
              fontSize: 11,
              fill: CHART_AXIS_TICK,
            }}
          />
          <YAxis
            type="number"
            dataKey="value"
            name={valueLabel}
            tickFormatter={formatAxisTick}
            tick={CHART_AXIS_TICK_PROPS}
            axisLine={false}
            tickLine={false}
            width={56}
          />
          <Tooltip
            cursor={{ strokeDasharray: '3 3' }}
            content={(props) => (
              <ScatterTooltip
                active={props.active}
                payload={props.payload as ReadonlyArray<{ payload?: AggregatedPoint }>}
                valueLabel={valueLabel}
                secondaryLabel={secondaryLabel}
              />
            )}
          />
          <Scatter
            isAnimationActive={false}
            data={points}
            fill={chartColor(1)}
            fillOpacity={0.75}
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
          </Scatter>
        </ScatterChart>
      </ResponsiveContainer>
      <ChartTruncationNote truncated={truncated} pointCount={points.length} totalGroups={totalGroups} />
    </div>
  )
}
