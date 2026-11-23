import { existsSync, readFileSync, statSync, unlinkSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Dashboard } from '@/domain/dashboard.types'
import type { Dataset, DatasetColumn } from '@/domain/dataset.types'
import { buildAutoInsights } from '@/services/insight.service'
import { buildInsightSlides, findInsightSourceChart, insightSlideSnippet, type InsightDeckData } from '@/services/insight-deck.service'
import { DASHBOARD_THEME_PRESETS } from '@/services/dashboard-theme.service'
import { exportInsightDeckToPptx } from '@/services/insight-pptx-export.service'
import { buildExportFileName } from '@/services/export.service'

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
    expect(findings.find((slide) => slide.kind === 'finding' && slide.text.includes('baris lengkap'))?.label).toBe('Kualitas data')
    expect(findings.find((slide) => slide.kind === 'finding' && slide.text.includes('Month mencakup'))?.label).toBe('Rentang tanggal')
    expect(findings.find((slide) => slide.kind === 'finding' && slide.text.includes('Sales terukur'))?.label).toBe('Total Sales')
  })

  it('matches evidence charts by finding dimension, not only by the shared metric', () => {
    const monthlyChart = {
      id: 'monthly-sales',
      kind: 'chart' as const,
      title: 'Sales per Bulan',
      visible: true,
      order: 1,
      chartType: 'line' as const,
      categoryFieldId: 'month',
      valueFieldId: 'sales',
      aggregation: 'sum' as const,
      dateGroup: 'month' as const,
      sort: 'ascending' as const,
      limit: 12,
    }
    const visibleCharts = [dashboard.widgets[1] as Extract<Dashboard['widgets'][number], { kind: 'chart' }>, monthlyChart]
    expect(findInsightSourceChart(
      'Temuan: Branch: Jakarta memberi kontribusi terbesar pada kenaikan Sales.',
      columns,
      visibleCharts,
    )?.id).toBe('branch-chart')
    expect(findInsightSourceChart(
      'Temuan: Total Sales naik dari Jan 2025 ke Des 2025.',
      columns,
      visibleCharts,
    )?.id).toBe('monthly-sales')
    expect(findInsightSourceChart(
      'Temuan: 146 nilai Sales berada di luar batas 1,5 × IQR.',
      columns,
      visibleCharts,
    )).toBeNull()
  })

  it('restores saved user edits for generated insight slides', () => {
    const originalFinding = buildInsightSlides(dashboard, dataset).find((slide) => slide.kind === 'finding')
    expect(originalFinding?.kind).toBe('finding')
    if (!originalFinding || originalFinding.kind !== 'finding') throw new Error('Expected a generated finding slide')

    const editedDashboard: Dashboard = {
      ...dashboard,
      insightEdits: {
        [originalFinding.id]: 'Temuan: Insight yang telah saya edit.\\nKonteks: Konteks yang saya perbarui.',
      },
    }
    const editedSlide = buildInsightSlides(editedDashboard, dataset).find((slide) => slide.id === originalFinding.id)
    expect(editedSlide?.kind).toBe('finding')
    expect(editedSlide?.kind === 'finding' ? editedSlide.text : '').toContain('Insight yang telah saya edit')
  })

  it('recalculates insight denominators from the currently filtered dashboard rows', () => {
    const filteredSlides = buildInsightSlides(dashboard, dataset, [dataset.rows[0]!])
    const completenessFinding = filteredSlides.find((slide) =>
      slide.kind === 'finding' && slide.text.includes('baris lengkap'),
    )
    const metricFinding = filteredSlides.find((slide) =>
      slide.kind === 'finding' && slide.text.includes('Sales terukur'),
    )
    expect(completenessFinding?.text).toContain('1 dari 1 baris lengkap')
    expect(metricFinding?.text).toContain('1/1 baris')
  })

  it('only includes visible charts as visual appendix slides', () => {
    const visuals = slides.filter((slide) => slide.kind === 'visual')
    expect(visuals).toHaveLength(1)
    expect(visuals[0]?.id).toBe('visual-branch-chart')
  })

  it('formats every automatic insight with five evidence-led sections', () => {
    const insights = buildAutoInsights(dataset)
    expect(insights.length).toBeGreaterThan(0)
    for (const insight of insights) {
      expect(insight).toContain('Temuan:')
      expect(insight).toContain('Konteks:')
      expect(insight).toContain('Arti:')
      expect(insight).toContain('Batasan:')
      expect(insight).toContain('Tindakan:')
    }
    expect(insights.some((insight) => /dari 2 baris/.test(insight))).toBe(true)
    expect(insights.some((insight) => /bukan total perusahaan atau total periode/i.test(insight))).toBe(true)
  })

  it('uses metric-specific and segment-specific denominators for incomplete data', () => {
    const sparseColumns: DatasetColumn[] = [
      { id: 'revenue', originalName: 'Revenue', displayName: 'Revenue', type: 'number', nullCount: 2, distinctCount: 2, sampleValues: [100, 50], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'units', originalName: 'Units Sold', displayName: 'Units Sold', type: 'number', nullCount: 1, distinctCount: 3, sampleValues: [2, 3, 4], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'product', originalName: 'Product', displayName: 'Product', type: 'text', nullCount: 0, distinctCount: 2, sampleValues: ['A', 'B'], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'channel', originalName: 'Channel', displayName: 'Channel', type: 'text', nullCount: 0, distinctCount: 2, sampleValues: ['Online', 'Retail'], inferenceConfidence: 1, typeMismatchCount: 0 },
    ]
    const sparseDataset: Dataset = {
      ...dataset,
      rowCount: 4,
      columns: sparseColumns,
      rows: [
        { revenue: 100, units: 2, product: 'A', channel: 'Online' },
        { revenue: null, units: 3, product: 'A', channel: 'Retail' },
        { revenue: 50, units: null, product: 'B', channel: 'Online' },
        { revenue: null, units: 4, product: 'B', channel: 'Retail' },
      ],
    }
    const insights = buildAutoInsights(sparseDataset)
    const revenueInsight = insights.find((insight) => insight.includes('Revenue terukur'))
    const unitsInsight = insights.find((insight) => insight.includes('Unit terukur'))
    const productInsight = insights.find((insight) => insight.includes('memiliki nilai Revenue terukur tertinggi'))

    expect(revenueInsight).toContain('2/4 baris')
    expect(unitsInsight).toContain('3/4 baris')
    expect(productInsight).toContain('1/2 baris')
    expect(productInsight).toContain('50%')
  })

  it('decomposes period sales change and identifies segment drivers without AI', () => {
    const driverColumns: DatasetColumn[] = [
      { id: 'date', originalName: 'Order Date', displayName: 'Tanggal Order', type: 'date', nullCount: 0, distinctCount: 12, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'orderId', originalName: 'Order ID', displayName: 'ID Order', type: 'text', nullCount: 0, distinctCount: 60, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'category', originalName: 'Category', displayName: 'Kategori', type: 'text', nullCount: 0, distinctCount: 2, sampleValues: ['A', 'B'], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'product', originalName: 'Product', displayName: 'Produk', type: 'text', nullCount: 0, distinctCount: 2, sampleValues: ['Laptop', 'Sofa'], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'city', originalName: 'City', displayName: 'Kota', type: 'text', nullCount: 0, distinctCount: 2, sampleValues: ['Yogyakarta', 'Jakarta'], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'sales', originalName: 'Sales', displayName: 'Sales', type: 'number', nullCount: 0, distinctCount: 3, sampleValues: [90, 100, 120], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'quantity', originalName: 'Quantity', displayName: 'Quantity', type: 'number', nullCount: 0, distinctCount: 1, sampleValues: [2], inferenceConfidence: 1, typeMismatchCount: 0 },
    ]
    const driverRows = Array.from({ length: 60 }, (_, index) => {
      const month = Math.floor(index / 5) + 1
      const rowInMonth = index % 5
      const isSecondHalf = month >= 7
      const isLeader = isSecondHalf ? rowInMonth < 4 : rowInMonth < 3
      const category = isLeader ? 'A' : 'B'
      return {
        date: `2025-${String(month).padStart(2, '0')}-15`,
        orderId: `ORD-${String(index + 1).padStart(3, '0')}`,
        category,
        product: category === 'A' ? 'Laptop' : 'Sofa',
        city: category === 'A' ? 'Yogyakarta' : 'Jakarta',
        sales: isSecondHalf ? (isLeader ? 120 : 90) : 100,
        quantity: 2,
      }
    })
    const driverDataset: Dataset = {
      ...dataset,
      rowCount: driverRows.length,
      columns: driverColumns,
      rows: driverRows,
    }

    const insights = buildAutoInsights(driverDataset)
    expect(insights[0]).toContain('Penjualan Sales naik 14%')
    expect(insights[0]).toContain('30 order / 30 baris menjadi 30 order / 30 baris')
    expect(insights[0]).toContain('efek jumlah order sebesar +0')
    expect(insights[0]).toContain('efek nilai rata-rata per order sebesar +420')
    expect(insights.some((insight) =>
      insight.includes('Kategori: A menjadi pendorong kenaikan terbesar dengan tambahan 1.080') &&
      insight.includes('B turun 660'),
    )).toBe(true)
    expect(insights.some((insight) => insight.includes('Yogyakarta') && insight.includes('Jakarta'))).toBe(true)

    const withoutOrderId: Dataset = {
      ...driverDataset,
      columns: driverColumns.filter((column) => column.id !== 'orderId'),
      rows: driverRows.map(({ orderId: _orderId, ...row }) => row),
    }
    const rowBasedFinding = buildAutoInsights(withoutOrderId)[0] ?? ''
    expect(rowBasedFinding).toContain('30 baris dengan nilai Sales valid menjadi 30 baris')
    expect(rowBasedFinding).toContain('Nilai rata-rata per baris')
    expect(rowBasedFinding).not.toContain(' order ')

    const partiallyIdentified: Dataset = {
      ...driverDataset,
      rows: driverRows.map((row, index) => index === 0 ? { ...row, orderId: '' } : row),
    }
    const partialIdFinding = buildAutoInsights(partiallyIdentified)[0] ?? ''
    expect(partialIdFinding).toContain('30 baris dengan nilai Sales valid menjadi 30 baris')
    expect(partialIdFinding).toContain('Nilai rata-rata per baris')
    expect(partialIdFinding).not.toContain(' order / ')

    const driverSlides = buildInsightSlides(dashboard, driverDataset)
    expect(driverSlides.some((slide) => slide.kind === 'finding' && slide.text.includes('Laptop menjadi pendorong') && slide.label === 'Laptop · Driver')).toBe(true)
    expect(driverSlides.some((slide) => slide.kind === 'finding' && slide.text.includes('Laptop memiliki nilai') && slide.label === 'Laptop · Top')).toBe(true)
  })

  it('detects monthly movement, IQR outliers, category concentration, and correlation without AI', () => {
    const advancedColumns: DatasetColumn[] = [
      { id: 'date', originalName: 'Transaction Date', displayName: 'Tanggal', type: 'date', nullCount: 0, distinctCount: 12, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'branch', originalName: 'Branch', displayName: 'Cabang', type: 'text', nullCount: 0, distinctCount: 4, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'revenue', originalName: 'Revenue', displayName: 'Pendapatan', type: 'number', nullCount: 0, distinctCount: 12, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'cost', originalName: 'Cost', displayName: 'Biaya', type: 'number', nullCount: 0, distinctCount: 12, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
    ]
    const values = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 1000]
    const advancedDataset: Dataset = {
      ...dataset,
      rowCount: values.length,
      columns: advancedColumns,
      rows: values.map((revenue, index) => ({
        date: `2025-${String(index + 1).padStart(2, '0')}-15`,
        branch: index < 6 ? 'A' : index < 9 ? 'B' : index < 11 ? 'C' : 'D',
        revenue,
        cost: revenue * 2,
      })),
    }

    const insights = buildAutoInsights(advancedDataset)
    expect(insights.some((insight) => insight.includes('berubah naik') && insight.includes('2025-01') && insight.includes('2025-12'))).toBe(true)
    expect(insights.some((insight) => insight.includes('di luar batas 1,5 × IQR'))).toBe(true)
    expect(insights.some((insight) => insight.includes('menyumbang') && insight.includes('Pendapatan terukur'))).toBe(true)
    expect(insights.some((insight) => insight.includes('Korelasi positif kuat') && insight.includes('Pendapatan') && insight.includes('Biaya'))).toBe(true)
  })

  it('keeps finding previews concise by showing only the headline', () => {
    const findingSlide = {
      kind: 'finding' as const,
      id: 'finding-preview',
      label: 'Temuan',
      number: 1,
      text: 'Temuan: Pendapatan naik 18% dibanding periode sebelumnya.\nKonteks: Perubahan dihitung dari 12 bulan yang lengkap.\nArti: Pertumbuhan terlihat konsisten.',
      chart: null,
    }
    expect(insightSlideSnippet(findingSlide)).toBe('Pendapatan naik 18% dibanding periode sebelumnya.')
  })

  it('gives every slide a non-empty snippet', () => {
    for (const slide of slides) {
      expect(insightSlideSnippet(slide).length).toBeGreaterThan(0)
    }
  })

  it('exports a valid editable PowerPoint package with native chart objects', async () => {
    const exportDashboard = { ...dashboard, name: 'DASHCRAFT PPTX Smoke Test' }
    const exportSlides = buildInsightSlides(exportDashboard, dataset)
    const exportDeck: InsightDeckData = {
      dashboard: exportDashboard,
      dataset,
      rows: dataset.rows,
      filterState: {} as InsightDeckData['filterState'],
      onFilterSelect: () => undefined,
      kpis: exportDashboard.widgets.filter((widget) => widget.kind === 'kpi' && widget.visible),
      activeFilterCount: 0,
      totalSlides: exportSlides.length,
      totalFindings: exportSlides.filter((slide) => slide.kind === 'finding').length,
      onStart: () => undefined,
      onResetFilters: () => undefined,
    }
    const fileName = buildExportFileName(exportDashboard.name, 'pptx')

    try {
      await exportInsightDeckToPptx(exportDeck, DASHBOARD_THEME_PRESETS.blue)
      expect(existsSync(fileName)).toBe(true)
      expect(statSync(fileName).size).toBeGreaterThan(5000)
      expect(readFileSync(fileName).subarray(0, 2).toString('ascii')).toBe('PK')
    } finally {
      if (existsSync(fileName)) unlinkSync(fileName)
    }
  })
})