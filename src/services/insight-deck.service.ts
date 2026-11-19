import { BarChart3, CheckCircle2, Presentation, Quote, Sparkles } from 'lucide-react'
import type { ChartType, Dataset, DatasetRow } from '@/domain/dataset.types'
import type { ChartWidgetConfig, Dashboard, KpiWidgetConfig } from '@/domain/dashboard.types'
import type { ActiveFilterState, ChartFilterSelection } from '@/domain/filter.types'
import { getAggregationLabel } from './aggregation.service'
import { buildAutoInsights } from './insight.service'

export type InsightSlide =
  | { kind: 'cover'; id: string; label: string }
  | { kind: 'finding'; id: string; label: string; number: number; text: string; chart: ChartWidgetConfig | null }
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
}

export const INSIGHT_SLIDE_ICONS = {
  cover: Presentation,
  finding: Quote,
  advice: Sparkles,
  visual: BarChart3,
  closing: CheckCircle2,
} as const

export const INSIGHT_SLIDE_KIND_LABELS: Record<InsightSlide['kind'], string> = {
  cover: 'Sampul',
  finding: 'Temuan',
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

export function buildInsightSlides(dashboard: Dashboard, dataset: Dataset): InsightSlide[] {
  const columns = dataset.columns
  const charts = dashboard.widgets.filter((widget): widget is ChartWidgetConfig => widget.kind === 'chart' && widget.visible)
  const insights = buildAutoInsights(dataset)

  function sourceForInsight(insight: string): ChartWidgetConfig | null {
    const normalized = insight.toLocaleLowerCase('id-ID')
    return charts.find((chart) => [chart.title, chart.categoryFieldId, chart.valueFieldId]
      .some((fieldId) => {
        const field = columns.find((column) => column.id === fieldId)
        return field && (normalized.includes(field.displayName.toLocaleLowerCase('id-ID')) || normalized.includes(field.originalName.toLocaleLowerCase('id-ID')))
      })) ?? null
  }

  const slides: InsightSlide[] = [{ kind: 'cover', id: 'cover', label: dashboard.name }]
  insights.forEach((text, position) => {
    const chart = sourceForInsight(text)
    slides.push({ kind: 'finding', id: `finding-${position}`, label: chart?.title ?? `Temuan ${position + 1}`, number: position + 1, text, chart })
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
    case 'finding':
      return slide.text
    case 'advice':
      return 'Insight otomatis dan saran AI dengan grafik konteks.'
    case 'visual':
      return `${CHART_TYPE_LABELS[slide.chart.chartType]} · ${getAggregationLabel(slide.chart.aggregation)}`
    case 'closing':
      return 'Ringkasan analisis dan langkah berikutnya.'
  }
}