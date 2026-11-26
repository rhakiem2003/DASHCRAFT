import { existsSync, readFileSync, statSync, unlinkSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Dashboard } from '@/domain/dashboard.types'
import type { Dataset, DatasetColumn } from '@/domain/dataset.types'
import { buildAutoInsights } from '@/services/insight.service'
import { buildInsightSlides, findInsightSourceChart, insightSlideSnippet, type InsightDeckData } from '@/services/insight-deck.service'
import { DASHBOARD_THEME_PRESETS } from '@/services/dashboard-theme.service'
import { exportInsightDeckToPptx } from '@/services/insight-pptx-export.service'
import JSZip from 'jszip'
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
    const wrongMetricChart = { ...monthlyChart, id: 'monthly-quantity', title: 'Quantity per Bulan', valueFieldId: 'quantity' }
    const wrongAggregationChart = { ...monthlyChart, id: 'monthly-sales-average', aggregation: 'average' as const }
    expect(findInsightSourceChart(
      'Temuan: Total Sales naik dari Jan 2025 ke Des 2025.',
      columns,
      [wrongMetricChart, wrongAggregationChart],
    )).toBeNull()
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

  it('ranks categories by average when the selected metric is unit price and ignores text sales aliases', () => {
    const priceColumns: DatasetColumn[] = [
      { id: 'salesNotes', originalName: 'Sales Notes', displayName: 'Sales Notes', type: 'text', nullCount: 0, distinctCount: 1, sampleValues: ['manual'], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'product', originalName: 'Product', displayName: 'Produk', type: 'text', nullCount: 0, distinctCount: 2, sampleValues: ['A', 'B'], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'price', originalName: 'Unit Price', displayName: 'Unit Price', type: 'number', nullCount: 0, distinctCount: 2, sampleValues: [10, 40], inferenceConfidence: 1, typeMismatchCount: 0 },
    ]
    const priceRows = [
      ...Array.from({ length: 10 }, () => ({ salesNotes: 'manual', product: 'A', price: 10 })),
      ...Array.from({ length: 2 }, () => ({ salesNotes: 'manual', product: 'B', price: 40 })),
    ]
    const priceDataset: Dataset = {
      ...dataset,
      rowCount: priceRows.length,
      columns: priceColumns,
      rows: priceRows,
    }
    const findings = buildAutoInsights(priceDataset)
    const categoryLeader = findings.find((finding) => finding.includes('Produk:'))

    expect(categoryLeader).toContain('B memiliki nilai Unit Price terukur tertinggi: 40')
    expect(categoryLeader).not.toContain('A memiliki nilai Unit Price terukur tertinggi')
  })

  it('does not describe unit price or quantity trends as sales period drivers without a revenue metric', () => {
    const metricColumns: DatasetColumn[] = [
      { id: 'date', originalName: 'Order Date', displayName: 'Tanggal Order', type: 'date', nullCount: 0, distinctCount: 12, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'quantity', originalName: 'Quantity', displayName: 'Quantity', type: 'number', nullCount: 0, distinctCount: 2, sampleValues: [1, 2], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'price', originalName: 'Unit Price', displayName: 'Unit Price', type: 'number', nullCount: 0, distinctCount: 2, sampleValues: [10, 20], inferenceConfidence: 1, typeMismatchCount: 0 },
    ]
    const metricRows = Array.from({ length: 12 }, (_, index) => ({
      date: (index < 6 ? '2025-01-' : '2025-02-') + String((index % 6) + 1).padStart(2, '0'),
      quantity: index < 6 ? 1 : 2,
      price: index < 6 ? 10 : 20,
    }))
    const metricDataset: Dataset = {
      ...dataset,
      rowCount: metricRows.length,
      columns: metricColumns,
      rows: metricRows,
    }
    expect(buildAutoInsights(metricDataset).some((finding) => finding.includes('Penjualan Quantity'))).toBe(false)
    expect(buildAutoInsights(metricDataset).some((finding) => finding.includes('Penjualan Unit Price'))).toBe(false)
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

  it('attributes a net decline to declining segments instead of a growing offset segment', () => {
    const driverColumns: DatasetColumn[] = [
      { id: 'date', originalName: 'Order Date', displayName: 'Tanggal Order', type: 'date', nullCount: 0, distinctCount: 12, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'orderId', originalName: 'Order ID', displayName: 'ID Order', type: 'text', nullCount: 0, distinctCount: 60, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'category', originalName: 'Category', displayName: 'Kategori', type: 'text', nullCount: 0, distinctCount: 2, sampleValues: ['A', 'B'], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'sales', originalName: 'Sales', displayName: 'Sales', type: 'number', nullCount: 0, distinctCount: 3, sampleValues: [50, 80, 100], inferenceConfidence: 1, typeMismatchCount: 0 },
    ]
    const driverRows = Array.from({ length: 60 }, (_, index) => {
      const month = Math.floor(index / 5) + 1
      const rowInMonth = index % 5
      const isSecondHalf = month >= 7
      const isGrowingSegment = isSecondHalf ? rowInMonth < 4 : rowInMonth < 3
      const category = isGrowingSegment ? 'A' : 'B'
      return {
        date: `2025-${String(month).padStart(2, '0')}-15`,
        orderId: `ORD-${String(index + 1).padStart(3, '0')}`,
        category,
        sales: isSecondHalf ? (isGrowingSegment ? 80 : 50) : 100,
      }
    })
    const driverDataset: Dataset = {
      ...dataset,
      rowCount: driverRows.length,
      columns: driverColumns,
      rows: driverRows,
    }

    const insights = buildAutoInsights(driverDataset)
    const total = insights[0] ?? ''
    const categoryInsight = insights.find((insight) => insight.includes('Kategori: B mengalami penurunan terbesar'))

    expect(total).toContain('Penjualan Sales turun 26%')
    expect(categoryInsight).toContain('Kategori: B mengalami penurunan terbesar sebesar 900')
    expect(categoryInsight).toContain('Penahan penurunan terbesar: A naik 120')
    expect(categoryInsight).toContain('Label Kategori tersedia pada')
    expect(categoryInsight).not.toContain('A menjadi pendorong kenaikan terbesar')

    const blankCategoryDataset: Dataset = {
      ...driverDataset,
      rows: driverRows.map((row, index) => index === 0 ? { ...row, category: '' } : row),
    }
    const blankCategoryInsight = buildAutoInsights(blankCategoryDataset)
      .find((insight) => insight.includes('Kategori: B mengalami penurunan terbesar'))
    expect(blankCategoryInsight).toContain('Label Kategori tersedia pada 29/30 baris metrik valid')
  })

  it('labels unit-price monthly averages correctly and keeps months without valid metrics visible in coverage', () => {
    const priceColumns: DatasetColumn[] = [
      { id: 'date', originalName: 'Order Date', displayName: 'Tanggal Order', type: 'date', nullCount: 0, distinctCount: 4, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'price', originalName: 'Unit Price', displayName: 'Harga Satuan', type: 'number', nullCount: 1, distinctCount: 3, sampleValues: [10, 20, 30], inferenceConfidence: 1, typeMismatchCount: 0 },
    ]
    const priceRows = [
      { date: '2025-01-15', price: 10 },
      { date: '2025-02-15', price: null },
      { date: '2025-03-15', price: 20 },
      { date: '2025-04-15', price: 30 },
    ]
    const priceDataset: Dataset = {
      ...dataset,
      rowCount: priceRows.length,
      columns: priceColumns,
      rows: priceRows,
    }

    const monthlyInsight = buildAutoInsights(priceDataset)
      .find((insight) => insight.includes('Rata-rata Harga Satuan berubah naik 200%'))

    expect(monthlyInsight).toContain('4 bulan kalender dalam rentang')
    expect(monthlyInsight).toContain('1 bulan tidak memiliki nilai metrik valid')
    expect(monthlyInsight).toContain('rata-rata bulanan')
    expect(monthlyInsight).not.toContain('total bulanan')
  })

  it('counts calendar months beyond the former 1,200-month cap without materializing empty buckets', () => {
    const longRangeColumns: DatasetColumn[] = [
      { id: 'date', originalName: 'Order Date', displayName: 'Tanggal Order', type: 'date', nullCount: 0, distinctCount: 2, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
      { id: 'sales', originalName: 'Sales', displayName: 'Sales', type: 'number', nullCount: 0, distinctCount: 2, sampleValues: [10, 20], inferenceConfidence: 1, typeMismatchCount: 0 },
    ]
    const longRangeRows = [
      { date: '1900-01-15', sales: 10 },
      { date: '2001-12-15', sales: 20 },
    ]
    const longRangeDataset: Dataset = {
      ...dataset,
      rowCount: longRangeRows.length,
      columns: longRangeColumns,
      rows: longRangeRows,
    }

    const monthlyInsight = buildAutoInsights(longRangeDataset)
      .find((insight) => insight.includes('Sales berubah naik 100%'))
    expect(monthlyInsight).toContain('1.224 bulan kalender dalam rentang')
    expect(monthlyInsight).toContain('1.222 bulan tidak memiliki nilai metrik valid')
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

  it('exports scatter charts with the configured numeric X and Y measures', async () => {
    const scatterDataset: Dataset = {
      ...dataset,
      columns: [
        ...columns,
        { id: 'xMeasure', originalName: 'Ad Spend', displayName: 'Ad Spend', type: 'number', nullCount: 0, distinctCount: 2, sampleValues: [10, 20], inferenceConfidence: 1, typeMismatchCount: 0 },
      ],
      rows: [
        { month: '2026-01-01', branch: 'Jakarta', sales: 120, xMeasure: 10 },
        { month: '2026-02-01', branch: 'Bandung', sales: 180, xMeasure: 20 },
      ],
    }
    const scatterDashboard: Dashboard = {
      ...dashboard,
      widgets: [{
        id: 'scatter-sales',
        kind: 'chart',
        title: 'Ad Spend vs Sales',
        visible: true,
        order: 0,
        chartType: 'scatter',
        categoryFieldId: 'branch',
        valueFieldId: 'sales',
        secondaryValueFieldId: 'xMeasure',
        aggregation: 'sum',
        secondaryAggregation: 'sum',
        dateGroup: 'day',
        sort: 'none',
        limit: 10,
      }],
    }
    const scatterSlides = buildInsightSlides(scatterDashboard, scatterDataset)
    const scatterDeck: InsightDeckData = {
      dashboard: scatterDashboard,
      dataset: scatterDataset,
      rows: scatterDataset.rows,
      filterState: {} as InsightDeckData['filterState'],
      onFilterSelect: () => undefined,
      kpis: [],
      activeFilterCount: 1,
      totalSlides: scatterSlides.length,
      totalFindings: scatterSlides.filter((slide) => slide.kind === 'finding').length,
      onStart: () => undefined,
      onResetFilters: () => undefined,
    }
    const fileName = buildExportFileName(scatterDashboard.name, 'pptx')
    try {
      await exportInsightDeckToPptx(scatterDeck, DASHBOARD_THEME_PRESETS.blue)
      const zip = await JSZip.loadAsync(readFileSync(fileName))
      const chartEntry = Object.values(zip.files).find((entry) =>
        entry.name.startsWith('ppt/charts/chart') && entry.name.endsWith('.xml'),
      )
      expect(chartEntry).toBeTruthy()
      const chartXml = await chartEntry!.async('string')
      expect(chartXml).toContain('<c:xVal>')
      expect(chartXml).toContain('<c:yVal>')
      expect(chartXml).toContain('<c:v>10</c:v>')
      expect(chartXml).toContain('<c:v>120</c:v>')
      expect(chartXml).toContain('<c:v>20</c:v>')
      expect(chartXml).toContain('<c:v>180</c:v>')
    } finally {
      if (existsSync(fileName)) unlinkSync(fileName)
    }
  })
  it('exports combo visuals as separate native column and line chart types', async () => {
    const comboDataset: Dataset = {
      ...dataset,
      columns: [
        ...columns,
        { id: 'cost', originalName: 'Cost', displayName: 'Cost', type: 'number', nullCount: 0, distinctCount: 2, sampleValues: [40, 60], inferenceConfidence: 1, typeMismatchCount: 0 },
      ],
      rows: [
        { month: '2026-01-01', branch: 'Jakarta', sales: 120, cost: 40 },
        { month: '2026-02-01', branch: 'Bandung', sales: 180, cost: 60 },
      ],
    }
    const comboDashboard: Dashboard = {
      ...dashboard,
      name: 'DASHCRAFT PPTX Combo Test',
      widgets: [{
        id: 'sales-cost-combo',
        kind: 'chart',
        title: 'Sales and Cost',
        visible: true,
        order: 0,
        chartType: 'combo',
        categoryFieldId: 'month',
        valueFieldId: 'sales',
        secondaryValueFieldId: 'cost',
        aggregation: 'sum',
        secondaryAggregation: 'sum',
        dateGroup: 'month',
        sort: 'ascending',
        limit: 12,
      }],
    }
    const slides = buildInsightSlides(comboDashboard, comboDataset)
    const deck: InsightDeckData = {
      dashboard: comboDashboard,
      dataset: comboDataset,
      rows: comboDataset.rows,
      filterState: {} as InsightDeckData['filterState'],
      onFilterSelect: () => undefined,
      kpis: [],
      activeFilterCount: 0,
      totalSlides: slides.length,
      totalFindings: slides.filter((slide) => slide.kind === 'finding').length,
      onStart: () => undefined,
      onResetFilters: () => undefined,
    }
    const fileName = buildExportFileName(comboDashboard.name, 'pptx')

    try {
      await exportInsightDeckToPptx(deck, DASHBOARD_THEME_PRESETS.blue)
      const zip = await JSZip.loadAsync(readFileSync(fileName))
      const chartEntries = Object.values(zip.files).filter((entry) =>
        entry.name.startsWith('ppt/charts/chart') && entry.name.endsWith('.xml'),
      )
      expect(chartEntries).toHaveLength(1)
      const chartXml = await chartEntries[0]!.async('string')
      expect(chartXml).toContain('<c:barChart>')
      expect(chartXml).toContain('<c:lineChart>')
      expect(chartXml).toContain('<c:v>120</c:v>')
      expect(chartXml).toContain('<c:v>40</c:v>')
      expect(chartXml).toContain('<c:v>180</c:v>')
      expect(chartXml).toContain('<c:v>60</c:v>')
    } finally {
      if (existsSync(fileName)) unlinkSync(fileName)
    }
  })

  it('exports a valid editable PowerPoint package with native chart objects', async () => {
    const exportDashboard = { ...dashboard, name: 'DASHCRAFT PPTX Smoke Test' }
    const exportSlides = buildInsightSlides(exportDashboard, dataset)
    const exportDeck: InsightDeckData = {
      dashboard: exportDashboard,
      dataset,
      rows: [dataset.rows[0]!],
      filterState: {
        categoryValues: { branch: ['Jakarta'] },
        dateRanges: {},
      },
      onFilterSelect: () => undefined,
      kpis: exportDashboard.widgets.filter((widget) => widget.kind === 'kpi' && widget.visible),
      activeFilterCount: 1,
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

      const zip = await JSZip.loadAsync(readFileSync(fileName))
      const slideEntries = Object.values(zip.files).filter((entry) =>
        entry.name.startsWith('ppt/slides/slide') && entry.name.endsWith('.xml'),
      )
      const slideXml = await Promise.all(slideEntries.map((entry) => entry.async('string')))
      const periodSlideXml = slideXml.find((xml) => xml.includes('PERBANDINGAN PERIODE'))
      expect(periodSlideXml).toBeTruthy()
      expect(periodSlideXml).toContain('<a:tbl>')

      const notesEntries = Object.values(zip.files).filter((entry) =>
        entry.name.startsWith('ppt/notesSlides/notesSlide') && entry.name.endsWith('.xml'),
      )
      expect(notesEntries.length).toBeGreaterThan(0)
      const speakerNotes = (await Promise.all(notesEntries.map((entry) => entry.async('string')))).join('\n')
      expect(speakerNotes).toContain('deck.csv')
      expect(speakerNotes).toContain('Sumber data:')
      expect(speakerNotes).toContain('Baris sumber: 2')
      expect(speakerNotes).toContain('Filter aktif: 1 (Branch: Jakarta)')
    } finally {
      if (existsSync(fileName)) unlinkSync(fileName)
    }
  })
})