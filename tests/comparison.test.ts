import { describe, expect, it } from 'vitest'
import type { DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import { aggregateSeries, computeKpiMetric } from '@/services/aggregation.service'
import { formatNumber } from '@/lib/formatters'
import { validateChartConfig, validateKpiConfig } from '@/services/widget-validation'

function column(id: string, type: DatasetColumn['type']): DatasetColumn {
  return {
    id,
    originalName: id,
    displayName: id,
    type,
    nullCount: 0,
    distinctCount: 3,
    sampleValues: [],
    inferenceConfidence: 1,
    typeMismatchCount: 0,
  }
}

const dateField = column('date', 'date')
const revenueField = column('revenue', 'number')
const costField = column('cost', 'number')
const data: DatasetRow[] = [
  { date: '2026-01-20', revenue: 100, cost: 30 },
  { date: '2026-02-02', revenue: 150, cost: 50 },
  { date: '2026-03-05', revenue: 120, cost: 20 },
]

describe('comparison calculations', () => {
  it('compares date buckets chronologically even when the chart is sorted newest first', () => {
    const result = aggregateSeries(data, {
      categoryField: dateField,
      valueField: revenueField,
      aggregation: 'sum',
      dateGroup: 'month',
      sort: 'descending',
      limit: 20,
      comparisonType: 'period',
    })

    expect(result.points.map((point) => point.key)).toEqual(['2026-03', '2026-02', '2026-01'])
    expect(result.points[0]).toMatchObject({ value: 120, comparisonValue: 150, delta: -30, deltaPct: -0.2 })
    expect(result.points[1]).toMatchObject({ value: 150, comparisonValue: 100, delta: 50, deltaPct: 0.5 })
    expect(result.points[2].delta).toBeUndefined()
  })

  it('compares each category to a fixed target', () => {
    const result = aggregateSeries(data, {
      categoryField: dateField,
      valueField: revenueField,
      aggregation: 'sum',
      dateGroup: 'month',
      sort: 'ascending',
      limit: 20,
      comparisonType: 'target',
      comparisonValue: 125,
    })

    expect(result.points[0]).toMatchObject({ value: 100, comparisonValue: 125, delta: -25, deltaPct: -0.2 })
  })

  it('uses the absolute baseline for percentage deltas when values are negative', () => {
    const negativeData: DatasetRow[] = [
      { date: '2026-01-01', revenue: -100 },
      { date: '2026-02-01', revenue: -50 },
    ]
    const result = aggregateSeries(negativeData, {
      categoryField: dateField,
      valueField: revenueField,
      aggregation: 'sum',
      dateGroup: 'month',
      sort: 'ascending',
      limit: 20,
      comparisonType: 'period',
    })
    expect(result.points[1]).toMatchObject({ value: -50, comparisonValue: -100, delta: 50, deltaPct: 0.5 })
  })

  it('calculates margin and ratio KPIs from two numeric columns', () => {
    expect(computeKpiMetric(data, 'margin', revenueField, costField)).toBe(270)
    expect(computeKpiMetric(data, 'rate', costField, revenueField)).toBeCloseTo(100 / 370)
  })

  it('formats ratio values as Indonesian percentages', () => {
    expect(formatNumber(0.25, 'percent')).toBe('25%')
  })

  it('accepts a zero target and rejects missing comparison values', () => {
    const chartConfig = {
      id: 'chart-1',
      kind: 'chart' as const,
      title: 'Revenue',
      visible: true,
      order: 0,
      chartType: 'line' as const,
      categoryFieldId: 'date',
      valueFieldId: 'revenue',
      aggregation: 'sum' as const,
      dateGroup: 'month' as const,
      sort: 'ascending' as const,
      limit: 12,
      comparisonType: 'target' as const,
      comparisonValue: 0,
    }
    expect(validateChartConfig(chartConfig, [dateField, revenueField])).toEqual([])
    expect(validateChartConfig({ ...chartConfig, comparisonValue: undefined }, [dateField, revenueField]))
      .toContain('Masukkan nilai target yang valid.')
  })

  it('validates a two-column rate KPI and requires a distinct segment pair', () => {
    const rateKpi = {
      id: 'kpi-1',
      kind: 'kpi' as const,
      title: 'Rate',
      visible: true,
      order: 0,
      metric: 'rate' as const,
      fieldId: 'cost',
      secondaryFieldId: 'revenue',
      numberFormat: 'percent' as const,
    }
    expect(validateKpiConfig(rateKpi, [revenueField, costField])).toEqual([])
    expect(validateKpiConfig({ ...rateKpi, secondaryFieldId: undefined }, [revenueField, costField]))
      .toContain('Pilih kolom angka kedua untuk metrik ini.')

    const segmentKpi = {
      ...rateKpi,
      metric: 'sum' as const,
      secondaryFieldId: undefined,
      comparisonType: 'segment' as const,
      comparisonFieldId: 'region',
      comparisonValueA: 'West',
      comparisonValueB: 'West',
    }
    const regionField = column('region', 'text')
    expect(validateKpiConfig(segmentKpi, [revenueField, regionField]))
      .toContain('Segmen A dan Segmen B harus berbeda.')
  })
})
