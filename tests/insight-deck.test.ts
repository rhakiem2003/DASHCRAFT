import { describe, expect, it } from 'vitest'
import type { Dashboard } from '@/domain/dashboard.types'
import type { Dataset, DatasetColumn } from '@/domain/dataset.types'
import { buildAutoInsights } from '@/services/insight.service'
import { buildInsightSlides, insightSlideSnippet } from '@/services/insight-deck.service'

const columns: DatasetColumn[] = [
  { id: 'month', originalName: 'Month', displayName: 'Month', type: 'date', nullCount: 0, distinctCount: 2, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
  { id: 'branch', originalName: 'Branch', displayName: 'Branch', type: 'text', nullCount: 0, distinctCount: 2, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
  { id: 'sales', originalName: 'Sales', displayName: 'Sales', type: 'number', nullCount: 0, distinctCount: 2, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
]

const dataset: Dataset = {
  id: 'deck-dataset', name: 'Deck data', sourceFileName: 'deck.csv', sourceFileType: 'csv',
  createdAt: '2026-11-18T00:00:00.000Z', updatedAt: '2026-11-18T00:00:00.000Z',
  rowCount: 2, columns,
  rows: [
    { month: '2026-01-01', branch: 'Jakarta', sales: 120 },
    { month: '2026-02-01', branch: 'Bandung', sales: 180 },
  ],
  warnings: [],
}

const dashboard: Dashboard = {
  id: 'deck-dashboard', name: 'Deck Test', datasetId: dataset.id,
  createdAt: '2026-11-18T00:00:00.000Z', updatedAt: '2026-11-18T00:00:00.000Z',
  filters: [],
  widgets: [
    { id: 'sales-kpi', kind: 'kpi', title: 'Total Sales', visible: true, order: 0, metric: 'sum', fieldId: 'sales', numberFormat: 'default' },
    { id: 'branch-chart', kind: 'chart', title: 'Sales by Branch', visible: true, order: 1, chartType: 'column', categoryFieldId: 'branch', valueFieldId: 'sales', aggregation: 'sum', dateGroup: 'month', sort: 'descending', limit: 8 },
    { id: 'hidden-chart', kind: 'chart', title: 'Hidden', visible: false, order: 2, chartType: 'line', categoryFieldId: 'month', valueFieldId: 'sales', aggregation: 'sum', dateGroup: 'month', sort: 'ascending', limit: 12 },
  ],
}

describe('buildInsightSlides', () => {
  const slides = buildInsightSlides(dashboard, dataset)

  it('opens with a cover and closes with the closing slide', () => {
    expect(slides[0]?.kind).toBe('cover')
    expect(slides.at(-1)?.kind).toBe('closing')
    expect(slides.some((slide) => slide.kind === 'advice')).toBe(true)
  })

  it('creates one finding slide per auto insight and matches source charts', () => {
    const findings = slides.filter((slide) => slide.kind === 'finding')
    expect(findings).toHaveLength(buildAutoInsights(dataset).length)
    expect(findings.some((slide) => slide.kind === 'finding' && slide.chart?.id === 'branch-chart')).toBe(true)
  })

  it('only includes visible charts as visual appendix slides', () => {
    const visuals = slides.filter((slide) => slide.kind === 'visual')
    expect(visuals).toHaveLength(1)
    expect(visuals[0]?.id).toBe('visual-branch-chart')
  })

  it('gives every slide a non-empty snippet', () => {
    for (const slide of slides) {
      expect(insightSlideSnippet(slide).length).toBeGreaterThan(0)
    }
  })
})