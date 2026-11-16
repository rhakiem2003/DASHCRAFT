import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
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
import { SeriesTruncationNote } from './SeriesTruncationNote'
import type { MatrixViewProps, SeriesChartKind } from './types'

const LEGEND_STYLE = { fontSize: 12, color: '#64748b' }
const BAR_CURSOR = { fill: 'rgba(148, 163, 184, 0.12)' }

export function SeriesChartView({
  matrix,
  kind,
  stacked,
}: MatrixViewProps & { kind: SeriesChartKind; stacked: boolean }) {
  // Positional keys: raw labels may contain dots, which Recharts treats as nested paths.
  const data = matrix.rows.map((row) => {
    const entry: Record<string, string | number> = { label: row.label }
    matrix.series.forEach((series, index) => {
      entry[`s${index}`] = row.values[series.key] ?? 0
    })
    return entry
  })
  const stackId = stacked ? 'stack' : undefined
  const margin = { top: 8, right: 16, bottom: 8, left: kind === 'bar' ? 8 : 0 }

  const sharedChildren = [
    <Legend key="legend" iconType="circle" iconSize={8} wrapperStyle={LEGEND_STYLE} />,
  ]

  function chart() {
    if (kind === 'line') {
      return (
        <LineChart data={data} margin={margin}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_GRID_STROKE} />
          <XAxis dataKey="label" tick={CHART_AXIS_TICK_PROPS} axisLine={false} tickLine={false} />
          <YAxis
            tickFormatter={formatAxisTick}
            tick={CHART_AXIS_TICK_PROPS}
            axisLine={false}
            tickLine={false}
            width={56}
          />
          <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={formatTooltipValue} />
          {sharedChildren}
          {matrix.series.map((series, index) => (
            <Line
              key={series.key}
              type="monotone"
              dataKey={`s${index}`}
              name={series.label}
              stroke={chartColor(index)}
              strokeWidth={2}
              dot={{ r: 2.5, strokeWidth: 0, fill: chartColor(index) }}
            />
          ))}
        </LineChart>
      )
    }

    if (kind === 'area') {
      return (
        <AreaChart data={data} margin={margin}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_GRID_STROKE} />
          <XAxis dataKey="label" tick={CHART_AXIS_TICK_PROPS} axisLine={false} tickLine={false} />
          <YAxis
            tickFormatter={formatAxisTick}
            tick={CHART_AXIS_TICK_PROPS}
            axisLine={false}
            tickLine={false}
            width={56}
          />
          <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={formatTooltipValue} />
          {sharedChildren}
          {matrix.series.map((series, index) => (
            <Area
              key={series.key}
              type="monotone"
              dataKey={`s${index}`}
              name={series.label}
              stackId={stackId}
              stroke={chartColor(index)}
              fill={chartColor(index)}
              fillOpacity={stacked ? 0.35 : 0.12}
              strokeWidth={2}
            />
          ))}
        </AreaChart>
      )
    }

    if (kind === 'bar') {
      return (
        <BarChart data={data} margin={margin} layout="vertical">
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
          <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={formatTooltipValue} cursor={BAR_CURSOR} />
          {sharedChildren}
          {matrix.series.map((series, index) => (
            <Bar
              key={series.key}
              dataKey={`s${index}`}
              name={series.label}
              stackId={stackId}
              fill={chartColor(index)}
            />
          ))}
        </BarChart>
      )
    }

    return (
      <BarChart data={data} margin={margin}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={CHART_GRID_STROKE} />
        <XAxis dataKey="label" tick={CHART_AXIS_TICK_PROPS} axisLine={false} tickLine={false} />
        <YAxis
          tickFormatter={formatAxisTick}
          tick={CHART_AXIS_TICK_PROPS}
          axisLine={false}
          tickLine={false}
          width={56}
        />
        <Tooltip contentStyle={CHART_TOOLTIP_STYLE} formatter={formatTooltipValue} cursor={BAR_CURSOR} />
        {sharedChildren}
        {matrix.series.map((series, index) => (
          <Bar
            key={series.key}
            dataKey={`s${index}`}
            name={series.label}
            stackId={stackId}
            fill={chartColor(index)}
          />
        ))}
      </BarChart>
    )
  }

  return (
    <div className="px-2 pb-3">
      <ResponsiveContainer width="100%" height={300}>
        {chart()}
      </ResponsiveContainer>
      <ChartTruncationNote
        truncated={matrix.truncated}
        pointCount={matrix.rows.length}
        totalGroups={matrix.totalGroups}
      />
      <SeriesTruncationNote matrix={matrix} noun="seri" />
    </div>
  )
}
