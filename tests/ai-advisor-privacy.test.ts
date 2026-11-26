import { describe, expect, it } from 'vitest'
import type { Dataset, DatasetColumn } from '@/domain/dataset.types'
import type { InsightPeriodAnalysis, InsightPeriodBucket } from '@/services/period-analysis.service'
import { buildAiSafeDatasetSummary } from '@/services/insight.service'
import { buildAiSafePeriodSummary } from '@/services/ai-advisor.service'

function column(id: string, name: string, type: DatasetColumn['type'], nullCount = 0): DatasetColumn {
  return {
    id,
    originalName: name,
    displayName: name,
    type,
    nullCount,
    distinctCount: 4,
    sampleValues: [],
    inferenceConfidence: 1,
    typeMismatchCount: 0,
  }
}

function makeDataset(): Dataset {
  const columns = [
    column('date', 'Tanggal', 'date'),
    column('sales', 'Penjualan', 'number'),
    column('privateMetric', 'Nilai privat', 'number', 2),
    column('city', 'Kota', 'text'),
  ]
  const rows = [
    { date: '2026-01-01', sales: 10, privateMetric: 100, city: 'Bandung' },
    { date: '2026-01-02', sales: 20, privateMetric: 200, city: 'Bandung' },
    { date: '2026-01-03', sales: 30, privateMetric: null, city: 'Bandung' },
    { date: '2026-01-04', sales: 40, privateMetric: null, city: 'Solo' },
  ]
  return {
    id: 'privacy-test',
    name: 'Privacy test',
    sourceFileName: 'privacy-test.csv',
    sourceFileType: 'csv',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    rowCount: rows.length,
    columns,
    rows,
    warnings: [],
  }
}

function bucket(
  key: string,
  label: string,
  rows: number,
  validRows: number,
  value: number | null,
  delta: number | null,
): InsightPeriodBucket {
  return {
    key,
    label,
    rows,
    validRows,
    value,
    coveragePct: rows ? (validRows / rows) * 100 : 0,
    delta,
    changePct: null,
  }
}

function makePeriodAnalysis(): InsightPeriodAnalysis {
  return {
    mode: 'month',
    metricMode: 'sum',
    metricLabel: 'Penjualan',
    dateLabel: 'Tanggal',
    rangeLabel: 'Januari 2026 – Maret 2026',
    selectedRangeLabel: '01/01/2026 – 31/03/2026',
    partialStartPeriod: false,
    partialEndPeriod: false,
    buckets: [
      bucket('2026-01', 'Januari 2026', 1, 1, 100, null),
      bucket('2026-02', 'Februari 2026', 3, 2, 300, 200),
      bucket('2026-03', 'Maret 2026', 4, 4, 250, -50),
    ],
    totalRows: 8,
    datedRows: 8,
    validRows: 7,
    coveragePct: 87.5,
    comparisonCount: 2,
    increaseCount: 1,
    decreaseCount: 1,
    stableCount: 0,
    missingBucketCount: 0,
    netChange: 150,
    netChangePct: 150,
    trendLabel: 'Cenderung meningkat',
    highest: bucket('2026-02', 'Februari 2026', 3, 2, 300, 200),
    lowest: bucket('2026-01', 'Januari 2026', 1, 1, 100, null),
    largestIncrease: bucket('2026-02', 'Februari 2026', 3, 2, 300, 200),
    largestDecrease: bucket('2026-03', 'Maret 2026', 4, 4, 250, -50),
    truncated: false,
  }
}

describe('AI Advisor small-cell privacy', () => {
  it('suppresses numeric summaries with fewer than three valid values and rare category labels', async () => {
    const summary = await buildAiSafeDatasetSummary(makeDataset()) as {
      rowCount?: number
      columns: Array<{
        name: string
        numeric?: { sum: number; average: number; min: number; max: number }
        topCategories?: Array<{ label: string; count: number }>
        dateRange?: { start: string; end: string }
        emptyCount?: number
      }>
    }

    expect(summary.rowCount).toBe(4)
    const sales = summary.columns.find((item) => item.name === 'Penjualan')!
    const privateMetric = summary.columns.find((item) => item.name === 'Nilai privat')!
    const city = summary.columns.find((item) => item.name === 'Kota')!
    const date = summary.columns.find((item) => item.name === 'Tanggal')!

    expect(sales.numeric).toEqual({ sum: 100, average: 25, min: 10, max: 40 })
    expect(privateMetric.numeric).toBeUndefined()
    expect(privateMetric.emptyCount).toBeUndefined()
    expect(city.topCategories).toEqual([{ label: 'Bandung', count: 3 }])
    expect(city.topCategories?.some((item) => item.label === 'Solo')).toBe(false)
    expect(date.dateRange).toEqual({ start: '2026-01-01', end: '2026-01-04' })
  })

  it('suppresses low-row and low-valid-value periods and never calculates their deltas', () => {
    const summary = buildAiSafePeriodSummary(makePeriodAnalysis()) as {
      suppressedPeriodCount: number
      periodsEvaluated: number
      periodRowsIncluded: Array<{
        period: string
        value: number
        rows: number
        validRows: number
        changeFromPrevious: number | null
      }>
      highest?: { period: string; value: number }
      lowest?: { period: string; value: number }
      largestIncrease?: { period: string; delta: number }
      largestDecrease?: { period: string; delta: number }
      netChange: number | null
      periodRowsNote: string
      range?: string
    }

    expect(summary.suppressedPeriodCount).toBe(2)
    expect(summary.periodsEvaluated).toBe(1)
    expect(summary.periodRowsIncluded.map((item) => item.period)).toEqual(['Maret 2026'])
    expect(summary.periodRowsIncluded[0]?.value).toBe(250)
    expect(summary.periodRowsIncluded[0]?.rows).toBe(4)
    expect(summary.periodRowsIncluded[0]?.validRows).toBe(4)
    expect(summary.periodRowsIncluded[0]?.changeFromPrevious).toBeNull()
    expect(summary.highest?.period).toBe('Maret 2026')
    expect(summary.lowest?.period).toBe('Maret 2026')
    expect(summary.largestIncrease).toBeUndefined()
    expect(summary.largestDecrease).toBeUndefined()
    expect(summary.netChange).toBeNull()
    expect(summary.periodRowsNote).toContain('2 periode')
    expect(summary.range).toBe('Maret 2026')
    expect(summary.range).not.toContain('Januari')
    expect(summary.range).not.toContain('Februari')
  })

  it('omits the period range when no period passes the privacy threshold', () => {
    const analysis = makePeriodAnalysis()
    analysis.buckets = [
      bucket('2026-01', 'Januari 2026', 1, 1, 100, null),
      bucket('2026-02', 'Februari 2026', 2, 2, 200, 100),
    ]
    const summary = buildAiSafePeriodSummary(analysis) as {
      range?: string
      netChange: number | null
      periodRowsIncluded: unknown[]
    }

    expect(summary.range).toBeUndefined()
    expect(summary.netChange).toBeNull()
    expect(summary.periodRowsIncluded).toHaveLength(0)
  })

  it('computes a period delta only when both adjacent periods pass the minimum threshold', () => {
    const analysis = makePeriodAnalysis()
    analysis.buckets = [
      bucket('2026-01', 'Januari 2026', 3, 3, 100, null),
      bucket('2026-02', 'Februari 2026', 4, 4, 125, 25),
      bucket('2026-03', 'Maret 2026', 2, 2, 200, 75),
      bucket('2026-04', 'April 2026', 3, 3, 150, -50),
    ]
    const summary = buildAiSafePeriodSummary(analysis) as {
      periodRowsIncluded: Array<{ period: string; changeFromPrevious: number | null }>
      suppressedPeriodCount: number
    }

    expect(summary.suppressedPeriodCount).toBe(1)
    expect(summary.periodRowsIncluded.map((item) => item.changeFromPrevious)).toEqual([null, 25, null])
  })
})
