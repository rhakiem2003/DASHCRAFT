import { BarChart3, CheckCircle2, Presentation, Quote, Sparkles } from 'lucide-react'
import type { ChartType, Dataset, DatasetRow } from '@/domain/dataset.types'
import type { ChartWidgetConfig, Dashboard, KpiWidgetConfig } from '@/domain/dashboard.types'
import type { ActiveFilterState, ChartFilterSelection } from '@/domain/filter.types'
import { CalendarDays } from 'lucide-react'
import { getAggregationLabel } from './aggregation.service'
import { buildAutoInsights } from './insight.service'
import { buildPeriodAnalysis, type InsightPeriodAnalysis, type InsightPeriodMode } from './period-analysis.service'

export type InsightSlide =
  | { kind: 'cover'; id: string; label: string }
  | { kind: 'finding'; id: string; label: string; number: number; text: string; chart: ChartWidgetConfig | null }
  | { kind: 'period'; id: string; label: string; analysis: InsightPeriodAnalysis }
  | { kind: 'advice'; id: string; label: string }
  | { kind: 'visual'; id: string; label: string; chart: ChartWidgetConfig }
  | { kind: 'closing'; id: string; label: string }

export interface InsightDeckData {
  dashboard: Dashboard
  dataset: Dataset
  rows: DatasetRow[]
  filterState: ActiveFilterState
  onFilterSelect: (selection: ChartFilterSelection[]) => void
  kpis: KpiWidgetConfig[]
  activeFilterCount: number
  totalSlides: number
  totalFindings: number
  onStart: () => void
  onResetFilters: () => void
  onSaveInsightEdit?: (insightId: string, content: string) => Promise<boolean>
  periodMode?: InsightPeriodMode
  periodAnalysis?: InsightPeriodAnalysis | null
}

export const INSIGHT_SLIDE_ICONS = {
  cover: Presentation,
  finding: Quote,
  period: CalendarDays,
  advice: Sparkles,
  visual: BarChart3,
  closing: CheckCircle2,
} as const

/** Stable override key tied to the generated finding content, not its slide position. */
export function insightOverrideId(generatedText: string): string {
  let hash = 2166136261
  for (let index = 0; index < generatedText.length; index += 1) {
    hash = Math.imul(hash ^ generatedText.charCodeAt(index), 16777619)
  }
  return `finding-${(hash >>> 0).toString(36)}`
}

export const INSIGHT_SLIDE_KIND_LABELS: Record<InsightSlide['kind'], string> = {
  cover: 'Sampul',
  finding: 'Temuan',
  period: 'Analisis periode',
  advice: 'Saran',
  visual: 'Visual',
  closing: 'Penutup',
}

export const CHART_TYPE_LABELS: Record<ChartType, string> = {
  column: 'Grafik batang',
  bar: 'Batang horizontal',
  line: 'Grafik garis',
  area: 'Grafik area',
  pie: 'Donut',
  combo: 'Kombinasi',
  scatter: 'Sebar',
  heatmap: 'Heatmap',
  histogram: 'Histogram',
  table: 'Tabel',
}

/**
 * Match only a chart whose category axis represents the finding dimension.
 * A metric appearing in the finding (for example Sales) is not enough to
 * claim that a monthly chart is evidence for a city or product comparison.
 */
export function findInsightSourceChart(
  insight: string,
  columns: Dataset['columns'],
  charts: ChartWidgetConfig[],
): ChartWidgetConfig | null {
  const headline = (insight.split('\n').find((line) => line.startsWith('Temuan:')) ?? insight.split('\n')[0] ?? '')
    .replace(/^Temuan:\s*/, '').trim()
  const dimensionPrefix = headline.match(/^([^:]{1,80}):\s/)
  if (dimensionPrefix) {
    const dimensionName = dimensionPrefix[1]!.trim().toLocaleLowerCase('id-ID')
    const dimension = columns.find((column) =>
      column.type === 'text' && [column.displayName, column.originalName]
        .some((name) => name.toLocaleLowerCase('id-ID') === dimensionName),
    )
    if (dimension) return charts.find((chart) => chart.categoryFieldId === dimension.id) ?? null
  }

  const dateColumn = columns.find((column) => column.type === 'date')
  const dateLikeFinding = Boolean(dateColumn && (
    headline.toLocaleLowerCase('id-ID').includes(dateColumn.displayName.toLocaleLowerCase('id-ID')) ||
    headline.toLocaleLowerCase('id-ID').includes(dateColumn.originalName.toLocaleLowerCase('id-ID')) ||
    /\b(?:jan|feb|mar|apr|mei|jun|jul|agu|sep|okt|nov|des)\b|\b20\d{2}-\d{2}\b|\bperiode\b/i.test(headline)
  ))
  if (dateColumn && dateLikeFinding) {
    return charts.find((chart) => chart.categoryFieldId === dateColumn.id) ?? null
  }

  return null
}

function findingNavigationLabel(insight: string, position: number): string {
  const headline = (insight.split('\n').find((line) => line.startsWith('Temuan:')) ?? insight.split('\n')[0] ?? '')
    .replace(/^Temuan:\s*/, '').trim()
  const dimensionDriver = headline.match(/^([^:]{1,40}):\s*([^.!]+?)(?:\s+menjadi pendorong|\s+mengalami penurunan terbesar|\s+memiliki nilai)/)
  if (dimensionDriver) {
    const segmentLabel = dimensionDriver[2]!.trim()
    const kind = /menjadi pendorong|mengalami penurunan terbesar/i.test(headline) ? 'Driver' : 'Top'
    return (segmentLabel + ' · ' + kind).slice(0, 30)
  }
  if (/baris lengkap|sel kosong/i.test(headline)) return 'Kualitas data'
  if (/harga rata-rata/i.test(headline)) return 'Harga rata-rata'
  if (/unit terukur/i.test(headline)) return 'Total Quantity'
  if (/\b(?:sales|revenue) terukur/i.test(headline)) return 'Total Sales'
  if (/mencakup/.test(headline)) return 'Rentang tanggal'
  const outlier = headline.match(/nilai\s+(.+?)\s+berada di luar batas/i)
  if (outlier) return ('Outlier ' + outlier[1]!.trim()).slice(0, 30)
  if (/\b(?:naik|turun|berubah)\b/i.test(headline)) return 'Tren penjualan'
  return 'Temuan ' + String(position + 1)
}

export function buildInsightSlides(
  dashboard: Dashboard,
  dataset: Dataset,
  analysisRows: DatasetRow[] = dataset.rows,
  periodMode: InsightPeriodMode = 'auto',
  filterState?: ActiveFilterState,
): InsightSlide[] {
  const columns = dataset.columns
  const charts = dashboard.widgets.filter((widget): widget is ChartWidgetConfig => widget.kind === 'chart' && widget.visible)
  const analysisDataset = { ...dataset, rows: analysisRows, rowCount: analysisRows.length }
  const insights = buildAutoInsights(analysisDataset)
  const activeDateFilter = dashboard.filters.find((filter) =>
    filter.kind === 'dateRange' && Boolean(filterState?.dateRanges[filter.fieldId]?.start || filterState?.dateRanges[filter.fieldId]?.end),
  )
  const selectedRange = activeDateFilter ? filterState?.dateRanges[activeDateFilter.fieldId] : undefined
  const periodAnalysis = buildPeriodAnalysis(
    analysisDataset,
    analysisRows,
    periodMode,
    activeDateFilter?.fieldId,
    selectedRange,
  )

  const slides: InsightSlide[] = [{ kind: 'cover', id: 'cover', label: dashboard.name }]
  if (periodAnalysis) {
    slides.push({
      kind: 'period',
      id: 'period-series',
      label: periodAnalysis.mode === 'month' ? 'Analisis per Bulan' : 'Analisis per Tanggal',
      analysis: periodAnalysis,
    })
  }
  insights.forEach((generatedText, position) => {
    const id = insightOverrideId(generatedText)
    const text = dashboard.insightEdits?.[id] ?? generatedText
    const chart = findInsightSourceChart(generatedText, columns, charts)
    slides.push({ kind: 'finding', id, label: chart?.title ?? findingNavigationLabel(generatedText, position), number: position + 1, text, chart })
  })
  slides.push({ kind: 'advice', id: 'advice', label: 'Saran & AI' })
  charts.forEach((chart) => slides.push({ kind: 'visual', id: `visual-${chart.id}`, label: chart.title, chart }))
  slides.push({ kind: 'closing', id: 'closing', label: 'Penutup' })
  return slides
}

export function insightSlideSnippet(slide: InsightSlide): string {
  switch (slide.kind) {
    case 'cover':
      return 'Sampul presentasi, KPI utama, dan konteks dataset.'
    case 'finding': {
      const headline = slide.text.match(/^Temuan:\s*(.+)$/m)?.[1]
      return headline ?? slide.text.split('\n')[0] ?? 'Temuan analisis'
    }
    case 'period':
      return `${slide.analysis.buckets.length} periode · ${slide.analysis.trendLabel} · ${slide.analysis.metricLabel}`
    case 'advice':
      return 'Insight otomatis dan saran AI dengan grafik konteks.'
    case 'visual':
      return `${CHART_TYPE_LABELS[slide.chart.chartType]} · ${getAggregationLabel(slide.chart.aggregation)}`
    case 'closing':
      return 'Ringkasan analisis dan langkah berikutnya.'
  }
}