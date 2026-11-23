import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Dot,
  Legend,
  Line,
  LineChart,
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
import { SeriesTruncationNote } from './SeriesTruncationNote'
import type { MatrixViewProps, SeriesChartKind } from './types'

const LEGEND_STYLE = { fontSize: 12, color: 'var(--muted-foreground, #64748b)' }
const BAR_CURSOR = { fill: 'rgba(148, 163, 184, 0.12)' }

export function SeriesChartView({
  matrix,
  kind,
  stacked,
  onSelectKey,
  onSelectSeries,
  selectedKeys = [],
  selectedSeries = [],
}: MatrixViewProps & { kind: SeriesChartKind; stacked: boolean }) {
  // Positional keys: raw labels may contain dots, which Recharts treats as nested paths.
  const data = matrix.rows.map((row) => {
    const entry: Record<string, string | number | undefined> = { key: row.key, label: row.label }
    matrix.series.forEach((series, index) => {
      entry[`s${index}`] = row.values[series.key]
    })
    return entry
  })
  const stackId = stacked ? 'stack' : undefined
  const margin = { top: 8, right: 16, bottom: 8, left: kind === 'bar' ? 8 : 0 }

  function markOpacity(key: string, seriesLabel: string) {
    return (
      (selectedKeys.length && !selectedKeys.includes(key)) ||
      (selectedSeries.length && !selectedSeries.includes(seriesLabel))
    ) ? 0.25 : 1
  }

  function pathOpacity(seriesLabel: string) {
    if (selectedSeries.length && !selectedSeries.includes(seriesLabel)) return 0.25
    return selectedKeys.length ? 0.35 : 1
  }

  function renderDot(
    { cx, cy, index }: DotItemDotProps | ActiveDotProps,
    seriesIndex: number,
    radius = 2.5,
  ) {
    const row = matrix.rows[index]
    const series = matrix.series[seriesIndex]
    if (!row || !series || row.values[series.key] === undefined) return <g />
    return (
      <Dot
        key={row.key}
        cx={cx}
        cy={cy}
        r={radius}
        fill={chartColor(seriesIndex)}
        strokeWidth={0}
        opacity={markOpacity(row.key, series.label)}
        cursor={onSelectKey ? 'pointer' : undefined}
        onClick={onSelectKey ? (_props, event) => {
          event.stopPropagation()
          onSelectKey(row.key, series.label)
        } : undefined}
      />
    )
  }

  const sharedChildren = [
    <Legend
      key="legend"
      wrapperStyle={LEGEND_STYLE}
      content={() => (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          {matrix.series.map((series, index) => {
            const label = (
              <>
                <span
                  aria-hidden="true"
                  className="inline-block size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: chartColor(index) }}
                />
                {series.label}
              </>
            )
            const opacity = selectedSeries.length && !selectedSeries.includes(series.label) ? 0.25 : 1
            return onSelectSeries ? (
              <button
                key={series.key}
                type="button"
                className="inline-flex cursor-pointer items-center gap-1.5"
                style={{ opacity }}
                aria-pressed={selectedSeries.includes(series.label)}
                aria-label={`Filter seri: ${series.label}`}
                onClick={(event) => {
                  event.stopPropagation()
                  onSelectSeries(series.label)
                }}
              >
                {label}
              </button>
            ) : (
              <span key={series.key} className="inline-flex items-center gap-1.5" style={{ opacity }}>
                {label}
              </span>
            )
          })}
        </div>
      )}
    />,
  ]

  function chart() {
    if (kind === 'line') {
      return (
        <LineChart
          data={data}
          margin={margin}
        >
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
              isAnimationActive={false}
              key={series.key}
              type="monotone"
              dataKey={`s${index}`}
              name={series.label}
              stroke={chartColor(index)}
              strokeWidth={2}
              strokeOpacity={pathOpacity(series.label)}
              dot={(props) => renderDot(props, index)}
              activeDot={(props) => renderDot(props, index, 4)}
            />
          ))}
        </LineChart>
      )
    }

    if (kind === 'area') {
      return (
        <AreaChart
          data={data}
          margin={margin}
        >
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
              isAnimationActive={false}
              key={series.key}
              type="monotone"
              dataKey={`s${index}`}
              name={series.label}
              stackId={stackId}
              stroke={chartColor(index)}
              fill={chartColor(index)}
              fillOpacity={(stacked ? 0.35 : 0.12) * pathOpacity(series.label)}
              strokeOpacity={pathOpacity(series.label)}
              strokeWidth={2}
              dot={onSelectKey || selectedKeys.length || selectedSeries.length
                ? (props) => renderDot(props, index)
                : false}
              activeDot={(props) => renderDot(props, index, 4)}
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
              isAnimationActive={false}
              key={series.key}
              dataKey={`s${index}`}
              name={series.label}
              stackId={stackId}
              fill={chartColor(index)}
              onClick={onSelectKey ? ({ payload }) => {
                const row = matrix.rows.find((row) => row.key === payload?.key)
                if (row && row.values[series.key] !== undefined) onSelectKey(row.key, series.label)
              } : undefined}
            >
              {matrix.rows.map((row) => (
                <Cell
                  key={row.key}
                  opacity={markOpacity(row.key, series.label)}
                  cursor={onSelectKey && row.values[series.key] !== undefined ? 'pointer' : undefined}
                  pointerEvents={row.values[series.key] === undefined ? 'none' : undefined}
                />
              ))}
            </Bar>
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
            isAnimationActive={false}
            key={series.key}
            dataKey={`s${index}`}
            name={series.label}
            stackId={stackId}
            fill={chartColor(index)}
            onClick={onSelectKey ? ({ payload }) => {
              const row = matrix.rows.find((row) => row.key === payload?.key)
              if (row && row.values[series.key] !== undefined) onSelectKey(row.key, series.label)
            } : undefined}
          >
            {matrix.rows.map((row) => (
              <Cell
                key={row.key}
                opacity={markOpacity(row.key, series.label)}
                cursor={onSelectKey && row.values[series.key] !== undefined ? 'pointer' : undefined}
                pointerEvents={row.values[series.key] === undefined ? 'none' : undefined}
              />
            ))}
          </Bar>
        ))}
      </BarChart>
    )
  }

  return (
      <div className="h-full w-full min-h-0 flex-1 px-2 pb-3">
      <ResponsiveContainer width="100%" height="100%">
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
