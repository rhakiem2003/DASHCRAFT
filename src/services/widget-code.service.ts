import type { DashboardWidget } from '@/domain/dashboard.types'
import type { DatasetColumn } from '@/domain/dataset.types'
import { sanitizeWidgetCardStyle } from './dashboard-theme.service'
import { validateChartConfig, validateKpiConfig } from './widget-validation'

export function widgetToJson(widget: DashboardWidget): string {
  return JSON.stringify(widget, null, 2)
}

export type ApplyWidgetJsonResult =
  | { ok: true; widget: DashboardWidget }
  | { ok: false; error: string }

const BASE_KEYS = ['title', 'description'] as const

const KPI_KEYS = [
  'metric', 'fieldId', 'secondaryFieldId', 'numberFormat',
  'comparisonType', 'comparisonValue', 'comparisonFieldId',
  'comparisonValueA', 'comparisonValueB', 'comparisonDateGroup',
] as const

const TEXTBOX_KEYS = ['content', 'fontSize', 'textAlign'] as const
const CONTAINER_KEYS = ['label', 'borderStyle', 'bgColor'] as const

const CHART_KEYS = [
  'chartType', 'colorMode', 'categoryFieldId', 'valueFieldId', 'aggregation',
  'dateGroup', 'sort', 'limit', 'seriesFieldId', 'stackMode',
  'secondaryValueFieldId', 'secondaryAggregation',
  'comparisonType', 'comparisonValue', 'comparisonFieldId',
  'comparisonValueA', 'comparisonValueB', 'layoutSize',
] as const

const ENUM_VALUES: Record<string, readonly string[]> = {
  metric: ['count', 'sum', 'average', 'min', 'max', 'distinctCount', 'margin', 'rate'],
  aggregation: ['count', 'sum', 'average', 'min', 'max', 'distinctCount'],
  secondaryAggregation: ['count', 'sum', 'average', 'min', 'max', 'distinctCount'],
  numberFormat: ['default', 'integer', 'decimal', 'compact', 'percent'],
  chartType: ['column', 'bar', 'line', 'area', 'pie', 'combo', 'scatter', 'heatmap', 'histogram', 'table'],
  colorMode: ['single', 'category'],
  dateGroup: ['day', 'month', 'year'],
  comparisonDateGroup: ['day', 'month', 'year'],
  sort: ['ascending', 'descending', 'none'],
  stackMode: ['clustered', 'stacked'],
  layoutSize: ['small', 'medium', 'large', 'wide', 'tall'],
  comparisonType: ['none', 'period', 'category', 'segment', 'target'],
  fontSize: ['sm', 'base', 'lg', 'xl', '2xl'],
  textAlign: ['left', 'center', 'right'],
  borderStyle: ['solid', 'dashed', 'subtle'],
}

const NUMBER_KEYS = new Set(['limit', 'comparisonValue'])

const REQUIRED_KEYS = new Set(['title', 'metric', 'numberFormat', 'chartType', 'aggregation', 'dateGroup', 'sort', 'limit'])

function fail(error: string): ApplyWidgetJsonResult {
  return { ok: false, error }
}

/**
 * Applies an AI-edited JSON payload onto the current widget. Identity fields
 * (id, kind, order, visible) are never taken from the payload, unknown keys
 * are ignored, and the result must pass the same validation as the visual editor.
 */
export function applyWidgetJson(
  text: string,
  current: DashboardWidget,
  columns: DatasetColumn[],
): ApplyWidgetJsonResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return fail('JSON tidak valid. Periksa tanda kutip, koma, dan kurung — lalu tempel ulang.')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return fail('JSON harus berupa satu objek widget { … }, bukan array atau teks biasa.')
  }
  const raw = parsed as Record<string, unknown>
  if (raw.kind !== undefined && raw.kind !== current.kind) {
    const kindLabel = current.kind === 'kpi' ? 'KPI' : current.kind === 'chart' ? 'grafik' : current.kind === 'textbox' ? 'textbox' : 'container'
    return fail(`Jenis widget tidak dapat diubah lewat kode (saat ini "${kindLabel}"). Buat widget baru bila perlu jenis lain.`)
  }

  const next: Record<string, unknown> = { ...current }
  const kindKeys = current.kind === 'kpi' ? KPI_KEYS : current.kind === 'chart' ? CHART_KEYS : current.kind === 'textbox' ? TEXTBOX_KEYS : CONTAINER_KEYS
  const allowedKeys = [...BASE_KEYS, ...kindKeys]

  for (const key of allowedKeys) {
    if (!(key in raw)) continue
    const value = raw[key]
    if (value === undefined || value === null) {
      if (REQUIRED_KEYS.has(key) || (current.kind === 'textbox' && key === 'content')) {
        return fail(`"${key}" wajib ada dan tidak boleh null.`)
      }
      delete next[key]
      continue
    }
    const enumValues = ENUM_VALUES[key]
    if (enumValues) {
      if (typeof value !== 'string' || !enumValues.includes(value)) {
        return fail(`Nilai "${key}" tidak dikenal: ${JSON.stringify(value)}. Pilihan yang valid: ${enumValues.join(', ')}.`)
      }
    } else if (NUMBER_KEYS.has(key)) {
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        return fail(`"${key}" harus berupa angka.`)
      }
    } else if (typeof value !== 'string') {
      return fail(`"${key}" harus berupa teks.`)
    }
    next[key] = value
  }

  if ('cardStyle' in raw) {
    const style = sanitizeWidgetCardStyle(raw.cardStyle)
    if (style) next.cardStyle = style
    else delete next.cardStyle
  }

  next.id = current.id
  next.kind = current.kind
  next.order = current.order
  next.visible = current.visible

  if (typeof next.title !== 'string' || !next.title.trim()) {
    return fail('Judul ("title") harus teks yang tidak kosong.')
  }

  const widget = next as unknown as DashboardWidget
  if (widget.kind === 'kpi') {
    const problems = validateKpiConfig(widget, columns)
    if (problems.length > 0) return fail(problems[0]!)
  } else if (widget.kind === 'chart') {
    const problems = validateChartConfig(widget, columns)
    if (problems.length > 0) return fail(problems[0]!)
  } else if (widget.kind === 'textbox' && typeof widget.content !== 'string') {
    return fail('Konten textbox harus berupa teks.')
  }
  return { ok: true, widget }
}