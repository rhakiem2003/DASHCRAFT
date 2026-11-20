import { formatCompactNumber, formatNumber } from '@/lib/formatters'

export const CHART_COLORS = [
  '#1d4ed8',
  '#60a5fa',
  '#f97316',
  '#7c3aed',
  '#0e7490',
  '#dc2626',
  '#0891b2',
  '#65a30d',
  '#c026d3',
  '#475569',
]

// Variable-driven so per-card background overrides keep axes and grids readable.
export const CHART_GRID_STROKE = 'var(--border, #e2e8f0)'
export const CHART_AXIS_TICK = 'var(--muted-foreground, #64748b)'

export const CHART_TOOLTIP_STYLE = {
  borderRadius: 10,
  borderColor: '#e2e8f0',
  backgroundColor: '#ffffff',
  color: '#0f172a',
  fontSize: 12,
  boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
}

export const CHART_AXIS_TICK_PROPS = { fontSize: 11, fill: CHART_AXIS_TICK }

export function chartColor(index: number): string {
  const colorIndex = (index % CHART_COLORS.length) + 1
  return `var(--dashboard-chart-${colorIndex}, ${CHART_COLORS[index % CHART_COLORS.length]})`
}

export function formatTooltipValue(value: unknown): string {
  return formatNumber(Number(Array.isArray(value) ? value[0] : value))
}

export function formatAxisTick(value: unknown): string {
  return formatCompactNumber(Number(value))
}
