import { describe, expect, it } from 'vitest'
import type { Dataset, DatasetColumn } from '@/domain/dataset.types'
import { buildPeriodAnalysis } from '@/services/period-analysis.service'
import { buildInsightSlides } from '@/services/insight-deck.service'

const columns: DatasetColumn[] = [
  { id: 'date', originalName: 'Transaction Date', displayName: 'Tanggal Transaksi', type: 'date', nullCount: 0, distinctCount: 0, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
  { id: 'sales', originalName: 'Sales', displayName: 'Penjualan', type: 'number', nullCount: 0, distinctCount: 0, sampleValues: [80, 100, 130], inferenceConfidence: 1, typeMismatchCount: 0 },
]

function makeDataset(rows: Array<{ date: string; sales: number }>): Dataset {
  return {
    id: 'period-test',
    name: 'Period test',
    sourceFileName: 'period-test.csv',
    sourceFileType: 'csv',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    rowCount: rows.length,
    columns,
    rows,
    warnings: [],
  }
}

describe('period-level Insight analysis', () => {
  it('analyses every day in a short selected date range, including days with no rows', () => {
    const dataset = makeDataset([
      { date: '2026-05-01', sales: 100 },
      { date: '2026-05-02', sales: 130 },
      { date: '2026-05-04', sales: 90 },
      { date: '2026-05-05', sales: 80 },
    ])
    const analysis = buildPeriodAnalysis(dataset, dataset.rows, 'day', 'date', {
      start: '2026-05-01',
      end: '2026-05-05',
    })

    expect(analysis).not.toBeNull()
    expect(analysis?.mode).toBe('day')
    expect(analysis?.buckets.map((bucket) => bucket.key)).toEqual([
      '2026-05-01', '2026-05-02', '2026-05-03', '2026-05-04', '2026-05-05',
    ])
    expect(analysis?.buckets[2]?.rows).toBe(0)
    expect(analysis?.buckets[2]?.value).toBeNull()
    expect(analysis?.missingBucketCount).toBe(1)
    expect(analysis?.highest?.key).toBe('2026-05-02')
    expect(analysis?.lowest?.key).toBe('2026-05-05')
    expect(analysis?.netChange).toBe(-20)
    expect(analysis?.buckets[4]?.delta).toBe(-10)
  })

  it('analyses each month across a multi-month range and shows missing months instead of inventing zero values', () => {
    const dataset = makeDataset([
      { date: '2026-01-15', sales: 100 },
      { date: '2026-02-15', sales: 150 },
      { date: '2026-04-15', sales: 110 },
    ])
    const analysis = buildPeriodAnalysis(dataset, dataset.rows, 'month', 'date', {
      start: '2026-01-01',
      end: '2026-04-30',
    })

    expect(analysis?.mode).toBe('month')
    expect(analysis?.buckets.map((bucket) => bucket.key)).toEqual([
      '2026-01', '2026-02', '2026-03', '2026-04',
    ])
    expect(analysis?.buckets[2]?.value).toBeNull()
    expect(analysis?.missingBucketCount).toBe(1)
    expect(analysis?.highest?.key).toBe('2026-02')
    expect(analysis?.lowest?.key).toBe('2026-01')
  })

  it('applies the exact selected date range before monthly aggregation', () => {
    const dataset = makeDataset([
      { date: '2026-01-15', sales: 900 },
      { date: '2026-02-15', sales: 150 },
      { date: '2026-03-15', sales: 700 },
    ])
    const analysis = buildPeriodAnalysis(dataset, dataset.rows, 'month', 'date', {
      start: '2026-02-01',
      end: '2026-02-28',
    })

    expect(analysis?.buckets.map((bucket) => bucket.key)).toEqual(['2026-02'])
    expect(analysis?.buckets[0]?.value).toBe(150)
    expect(analysis?.datedRows).toBe(1)
    expect(analysis?.validRows).toBe(1)
  })

  it('reports a largest decrease only when at least one negative period delta exists', () => {
    const increasing = makeDataset([
      { date: '2026-01-15', sales: 100 },
      { date: '2026-02-15', sales: 120 },
      { date: '2026-03-15', sales: 140 },
    ])
    const decreasing = makeDataset([
      { date: '2026-01-15', sales: 140 },
      { date: '2026-02-15', sales: 120 },
      { date: '2026-03-15', sales: 100 },
    ])
    const up = buildPeriodAnalysis(increasing, increasing.rows, 'month')
    const down = buildPeriodAnalysis(decreasing, decreasing.rows, 'month')

    expect(up?.largestIncrease?.delta).toBe(20)
    expect(up?.largestDecrease).toBeNull()
    expect(down?.largestIncrease).toBeNull()
    expect(down?.largestDecrease?.delta).toBe(-20)
  })
  it('automatically chooses daily for a short range and monthly for a long range', () => {
    const daily = makeDataset([
      { date: '2026-06-01', sales: 12 },
      { date: '2026-06-20', sales: 18 },
    ])
    const monthly = makeDataset([
      { date: '2026-01-15', sales: 100 },
      { date: '2026-08-15', sales: 180 },
    ])

    expect(buildPeriodAnalysis(daily)?.mode).toBe('day')
    expect(buildPeriodAnalysis(monthly)?.mode).toBe('month')
  })

  it('marks first and last month as partial when the selected date range cuts through calendar months', () => {
    const dataset = makeDataset([
      { date: '2026-01-15', sales: 100 },
      { date: '2026-02-10', sales: 150 },
    ])
    const analysis = buildPeriodAnalysis(dataset, dataset.rows, 'month', 'date', {
      start: '2026-01-15',
      end: '2026-02-10',
    })

    expect(analysis?.selectedRangeLabel).toContain('15/1/2026')
    expect(analysis?.partialStartPeriod).toBe(true)
    expect(analysis?.partialEndPeriod).toBe(true)
    expect(analysis?.rangeLabel).toContain('Januari 2026')
    expect(analysis?.rangeLabel).toContain('Februari 2026')
  })

  it('uses the Dashboard date-range filter to retain selected calendar periods in Insight', () => {
    const dataset = makeDataset([
      { date: '2026-01-15', sales: 100 },
      { date: '2026-02-10', sales: 150 },
      { date: '2026-03-05', sales: 130 },
    ])
    const dashboard = {
      id: 'period-dashboard-filter',
      name: 'Period dashboard',
      datasetId: dataset.id,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      filters: [{ id: 'date-range', fieldId: 'date', kind: 'dateRange' as const, label: 'Tanggal' }],
      widgets: [],
    }
    const selectedRows = dataset.rows.slice(0, 2)
    const slides = buildInsightSlides(dashboard, dataset, selectedRows, 'month', {
      categoryValues: {},
      dateRanges: { date: { start: '2026-01-15', end: '2026-02-10' } },
    })
    const periodSlide = slides.find((slide) => slide.kind === 'period')

    expect(periodSlide?.kind).toBe('period')
    if (periodSlide?.kind !== 'period') throw new Error('Expected period analysis slide')
    expect(periodSlide.analysis.buckets.map((bucket) => bucket.key)).toEqual(['2026-01', '2026-02'])
    expect(periodSlide.analysis.buckets.map((bucket) => bucket.value)).toEqual([100, 150])
    expect(periodSlide.analysis.partialStartPeriod).toBe(true)
    expect(periodSlide.analysis.partialEndPeriod).toBe(true)
  })

  it('keeps a period analysis slide for a short filtered range instead of requiring four or six months', () => {
    const dataset = makeDataset([
      { date: '2026-07-01', sales: 100 },
      { date: '2026-07-02', sales: 120 },
      { date: '2026-07-03', sales: 115 },
    ])
    const dashboard = {
      id: 'period-dashboard',
      name: 'Period dashboard',
      datasetId: dataset.id,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      filters: [],
      widgets: [],
    }
    const slides = buildInsightSlides(dashboard, dataset, dataset.rows)

    expect(slides.some((slide) =>
      slide.kind === 'period' && slide.analysis.mode === 'day' && slide.analysis.buckets.length === 3,
    )).toBe(true)
  })
})
