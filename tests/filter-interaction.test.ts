import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { DatasetColumn, DatasetRow, DateGroup } from '@/domain/dataset.types'
import type { ActiveFilterState, DashboardFilterConfig } from '@/domain/filter.types'
import { getCategoryLabel } from '@/lib/value-utils'
import { aggregateMatrix, aggregateSeries } from '@/services/aggregation.service'
import {
  applyFilters,
  deriveFilterConfigs,
  getAvailableFilterConfigs,
  getCategoryOptions,
  getDateBucketRange,
  getInteractionFilters,
  getTimelinePeriods,
  isValidDateRange,
  toggleChartFilters,
  withoutFieldFilters,
} from '@/services/filter.service'

function column(id: string, overrides: Partial<DatasetColumn> = {}): DatasetColumn {
  return {
    id,
    originalName: id,
    displayName: id,
    type: 'text',
    nullCount: 0,
    distinctCount: 3,
    sampleValues: [],
    inferenceConfidence: 1,
    typeMismatchCount: 0,
    ...overrides,
  }
}

function emptyState(): ActiveFilterState {
  return { categoryValues: {}, dateRanges: {} }
}

const columns = [
  column('branch', { displayName: 'Cabang' }),
  column('category', { displayName: 'Kategori' }),
  column('product', { displayName: 'Product' }),
  column('region', { displayName: 'Wilayah' }),
  column('date', { displayName: 'Tanggal', type: 'date' }),
  column('delivery', { displayName: 'Pengiriman', type: 'date' }),
]

describe('available and effective interaction filters', () => {
  it('offers 2..100 text/boolean values and every date field, excluding identifiers', () => {
    const available = getAvailableFilterConfigs([
      column('two', { distinctCount: 2 }),
      column('hundred', { distinctCount: 100 }),
      column('boolean', { type: 'boolean', distinctCount: 2 }),
      column('one', { distinctCount: 1 }),
      column('many', { distinctCount: 101 }),
      column('number', { type: 'number' }),
      column('unknown', { type: 'unknown' }),
      column('transaction', { displayName: 'No. Transaksi' }),
      column('code', { displayName: 'Kode Produk' }),
      column('customer', { displayName: 'Customer ID' }),
      column('order_id'),
      column('sku', { displayName: 'Product-Code' }),
      column('renamed', { originalName: 'Nomor Pesanan', displayName: 'Pesanan' }),
      column('date', { type: 'date', distinctCount: 1 }),
      column('otherDate', { type: 'date', distinctCount: 200 }),
    ])

    expect(available.map((filter) => filter.fieldId)).toEqual([
      'two', 'hundred', 'boolean', 'date', 'otherDate',
    ])
    expect(available[0]).toEqual({ id: 'filter_two', fieldId: 'two', kind: 'category', label: 'two' })
    expect(available.slice(-2).map((filter) => filter.kind)).toEqual(['dateRange', 'dateRange'])
  })

  it('does not expand the default two categories or first date', () => {
    const defaults = deriveFilterConfigs(columns)
    expect(defaults.filter((filter) => filter.kind === 'category')).toHaveLength(2)
    expect(defaults.map((filter) => filter.fieldId)).toEqual(['branch', 'region', 'date'])
    expect(getAvailableFilterConfigs(columns)).toHaveLength(columns.length)
  })

  it('preserves configured labels/order and appends only known active fields once', () => {
    const configured: DashboardFilterConfig[] = [
      { id: 'custom', fieldId: 'branch', kind: 'category', label: 'Custom branch' },
      { id: 'duplicate', fieldId: 'branch', kind: 'category', label: 'Duplicate' },
      { id: 'stale', fieldId: 'missing', kind: 'category', label: 'Removed column' },
    ]
    const state: ActiveFilterState = {
      categoryValues: { branch: ['Jakarta'], product: ['Kopi'], category: [], missing: ['x'] },
      dateRanges: { delivery: { end: '2026-11-30' }, date: {}, missingDate: { start: '2026-01-01' } },
    }
    const original = structuredClone({ configured, state })
    const filters = getInteractionFilters(configured, columns, state)

    expect(filters).toEqual([
      configured[0],
      { id: 'filter_product', fieldId: 'product', kind: 'category', label: 'Product' },
      { id: 'filter_delivery', fieldId: 'delivery', kind: 'dateRange', label: 'Pengiriman' },
    ])
    expect(filters[0]).toBe(configured[0])
    expect({ configured, state }).toEqual(original)
    expect(getInteractionFilters(configured, columns, emptyState())).toEqual([configured[0]])
  })

  it('includes active numeric and high-cardinality dimensions even when unavailable as slicers', () => {
    const dimensions = [column('amount', { type: 'number' }), column('many', { distinctCount: 200 })]
    const filters = getInteractionFilters([], dimensions, {
      categoryValues: { amount: ['7'], many: ['A.B'] }, dateRanges: {},
    })
    expect(filters.map((filter) => filter.kind)).toEqual(['category', 'category'])
    expect(applyFilters([{ amount: 7, many: 'A.B' }, { amount: 8, many: 'A.B' }], filters, {
      categoryValues: { amount: ['7'], many: ['A.B'] }, dateRanges: {},
    })).toEqual([{ amount: 7, many: 'A.B' }])
  })

  it('actually applies an ad hoc Product crossfilter absent from default configs', () => {
    const rows: DatasetRow[] = [{ product: 'Kopi' }, { product: 'Teh' }]
    const defaults = deriveFilterConfigs(columns)
    const state = toggleChartFilters(emptyState(), [{ fieldId: 'product', key: 'Kopi' }], columns)

    expect(defaults.some((filter) => filter.fieldId === 'product')).toBe(false)
    expect(applyFilters(rows, defaults, state)).toEqual(rows)
    expect(applyFilters(rows, getInteractionFilters(defaults, columns, state), state)).toEqual([rows[0]])
  })
})

describe('date range validation', () => {
  it('accepts open-ended and ordered ISO date ranges, and rejects inverted ranges', () => {
    expect(isValidDateRange({})).toBe(true)
    expect(isValidDateRange({ start: '2025-01-01' })).toBe(true)
    expect(isValidDateRange({ end: '2025-12-31' })).toBe(true)
    expect(isValidDateRange({ start: '2025-01-01', end: '2025-12-31' })).toBe(true)
    expect(isValidDateRange({ start: '2025-05-01', end: '2025-05-01' })).toBe(true)
    expect(isValidDateRange({ start: '2025-12-01', end: '2025-01-01' })).toBe(false)
  })
})

describe('own-field filter exclusion', () => {
  it('immutably removes multiple fields from both maps and retains unrelated filters', () => {
    const state: ActiveFilterState = {
      categoryValues: { branch: ['Jakarta'], product: ['Kopi'], region: ['Utara'] },
      dateRanges: {
        branch: { start: '2026-01-01' }, product: { end: '2026-12-31' },
        date: { start: '2026-11-01', end: '2026-11-30' },
      },
    }
    const original = structuredClone(state)
    const next = withoutFieldFilters(state, ['branch', 'product', 'missing', 'branch'])

    expect(next).toEqual({
      categoryValues: { region: ['Utara'] },
      dateRanges: { date: { start: '2026-11-01', end: '2026-11-30' } },
    })
    expect(next.categoryValues).not.toBe(state.categoryValues)
    expect(next.dateRanges).not.toBe(state.dateRanges)
    expect(state).toEqual(original)
    expect(withoutFieldFilters(state, [])).toEqual(state)
  })

  it('shows all own options while still applying region and date filters', () => {
    const rows: DatasetRow[] = [
      { branch: 'Jakarta', region: 'Utara', date: '2026-11-01' },
      { branch: 'Bandung', region: 'Utara', date: '2026-11-30' },
      { branch: 'Surabaya', region: 'Selatan', date: '2026-11-10' },
      { branch: 'Medan', region: 'Utara', date: '2026-12-01' },
    ]
    const state: ActiveFilterState = {
      categoryValues: { branch: ['Jakarta'], region: ['Utara'] },
      dateRanges: { date: { start: '2026-11-01', end: '2026-11-30' } },
    }
    const effective = getInteractionFilters(deriveFilterConfigs(columns), columns, state)
    expect(applyFilters(rows, effective, state)).toEqual([rows[0]])
    const optionRows = applyFilters(rows, effective, withoutFieldFilters(state, ['branch']))
    expect(getCategoryOptions(optionRows, 'branch')).toEqual(['Bandung', 'Jakarta'])
    expect(state.categoryValues.branch).toEqual(['Jakarta'])
  })
})

describe('chart crossfilter toggling', () => {
  const rows: DatasetRow[] = [
    { branch: null }, { branch: undefined }, { branch: '' }, { branch: '  ' },
    { branch: 'Jakarta' }, { branch: 'Jakarta ' }, { branch: ' jakarta' },
    { branch: 'A.B' }, { branch: 'A B' },
  ]
  const points = aggregateSeries(rows, {
    categoryField: columns[0], aggregation: 'count', dateGroup: 'month', sort: 'none',
  }).points

  it.each(points.map((point) => [point.key, point.value] as const))(
    'uses the exact canonical aggregation key %s without trimming or localizing', (key, count) => {
      const selections = [{ fieldId: 'branch', key }]
      const state = toggleChartFilters(emptyState(), selections, columns)
      expect(state.categoryValues.branch).toEqual([key])
      const filtered = applyFilters(rows, getInteractionFilters([], columns, state), state)
      expect(filtered).toHaveLength(count)
      expect(filtered.every((row) => getCategoryLabel(row.branch) === key)).toBe(true)
      expect(toggleChartFilters(state, selections, columns)).toEqual(emptyState())
    },
  )

  it('keeps boolean aggregation keys rather than localized Ya/Tidak labels', () => {
    const boolean = column('flag', { type: 'boolean', distinctCount: 2 })
    const state = toggleChartFilters(emptyState(), [{ fieldId: 'flag', key: 'true' }], [boolean])
    expect(state.categoryValues.flag).toEqual(['true'])
    expect(applyFilters([{ flag: true }, { flag: false }], getInteractionFilters([], [boolean], state), state))
      .toEqual([{ flag: true }])
  })

  it('selects and clears heatmap row+series fields together, preserving unrelated filters', () => {
    const matrix = aggregateMatrix([{ branch: 'A.B', product: 'Kopi ' }], {
      categoryField: columns[0], seriesField: columns[2],
      aggregation: 'count', dateGroup: 'month', sort: 'none',
    })
    const selections = [
      { fieldId: 'branch', key: matrix.rows[0].key },
      { fieldId: 'product', key: matrix.series[0].key },
    ]
    const initial: ActiveFilterState = {
      categoryValues: { branch: ['A.B', 'Bandung'], region: ['Utara'] },
      dateRanges: { delivery: { end: '2026-12-31' } },
    }
    const original = structuredClone(initial)
    const selected = toggleChartFilters(initial, selections, columns)
    expect(selected).toEqual({
      categoryValues: { branch: ['A.B'], product: ['Kopi '], region: ['Utara'] },
      dateRanges: initial.dateRanges,
    })
    expect(toggleChartFilters(selected, selections, columns)).toEqual({
      categoryValues: { region: ['Utara'] }, dateRanges: initial.dateRanges,
    })
    expect(initial).toEqual(original)
  })

  it('replaces all selected fields instead of clearing fields that partially match', () => {
    const initial: ActiveFilterState = {
      categoryValues: { branch: ['Jakarta'], product: ['Teh'], region: ['Utara'] },
      dateRanges: { product: { start: '2026-01-01' }, delivery: { end: '2026-12-31' } },
    }
    const next = toggleChartFilters(initial, [
      { fieldId: 'branch', key: 'Jakarta' }, { fieldId: 'product', key: 'Kopi' },
    ], columns)
    expect(next.categoryValues).toEqual({ branch: ['Jakarta'], product: ['Kopi'], region: ['Utara'] })
    expect(next.dateRanges).toEqual({ delivery: { end: '2026-12-31' } })
  })

  it('ignores unknown columns and invalid dates, and empty selections never clear state', () => {
    const state: ActiveFilterState = {
      categoryValues: { branch: ['Jakarta'] }, dateRanges: { date: { start: '2026-01-01' } },
    }
    expect(toggleChartFilters(state, [], columns)).toBe(state)
    expect(toggleChartFilters(state, [
      { fieldId: 'missing', key: 'x' },
      { fieldId: 'date', key: 'Februari 2026', dateGroup: 'month' },
      { fieldId: 'delivery', key: '2026-02-30', dateGroup: 'day' },
    ], columns)).toBe(state)
    const next = toggleChartFilters(state, [
      { fieldId: 'product', key: 'Kopi' }, { fieldId: 'date', key: 'invalid' },
    ], columns)
    expect(next.categoryValues).toEqual({ branch: ['Jakarta'], product: ['Kopi'] })
    expect(next.dateRanges).toEqual(state.dateRanges)
  })
})

const ORIGINAL_TZ = process.env.TZ

describe('local calendar bucket ranges and timelines', () => {
  beforeEach(() => { process.env.TZ = 'Asia/Jakarta' })
  afterEach(() => {
    if (ORIGINAL_TZ === undefined) delete process.env.TZ
    else process.env.TZ = ORIGINAL_TZ
  })

  it.each<[string, DateGroup, string, string]>([
    ['2026', 'year', '2026-01-01', '2026-12-31'],
    ['2024', 'year', '2024-01-01', '2024-12-31'],
    ['2024-02', 'month', '2024-02-01', '2024-02-29'],
    ['2026-02', 'month', '2026-02-01', '2026-02-28'],
    ['2026-12', 'month', '2026-12-01', '2026-12-31'],
    ['2024-02-29', 'day', '2024-02-29', '2024-02-29'],
    ['0001-02', 'month', '0001-02-01', '0001-02-28'],
    ['9999', 'year', '9999-01-01', '9999-12-31'],
  ])('maps canonical %s (%s) to inclusive bounds', (key, group, start, end) => {
    expect(getDateBucketRange(key, group)).toEqual({ start, end })
  })

  it.each<[string, DateGroup]>([
    ['', 'day'], [' 2026', 'year'], ['26', 'year'], ['2026-01', 'year'],
    ['2026-1', 'month'], ['2026-00', 'month'], ['2026-13', 'month'],
    ['2026-02-01', 'month'], ['2026-2-01', 'day'], ['2026-02-1', 'day'],
    ['2026-02-29', 'day'], ['2024-02-30', 'day'], ['2026-04-31', 'day'],
    ['2026-01-00', 'day'], ['2026-01-01T00:00:00Z', 'day'], ['Nov 2026', 'month'],
    ['2026-01-01\n', 'day'], ['2026-01-01 ', 'day'], [' 2026-01-01', 'day'],
  ])('rejects invalid/noncanonical %s (%s)', (key, group) => {
    expect(getDateBucketRange(key, group)).toBeNull()
  })

  const timelineRows: DatasetRow[] = [
    { date: '2027-01-01' }, { date: '2026-12-31' }, { date: '29/02/2024' },
    { date: '2026-10-01' }, { date: '2025-05-06' }, { date: '2026-08-19' },
    { date: new Date(2024, 1, 1) },
  ]

  it('sorts observed multi-year months, deduplicates, and labels them in Indonesian with year', () => {
    const dateObject = timelineRows[6].date instanceof Date ? timelineRows[6].date : null
    const dateObjectTime = dateObject?.getTime()
    const periods = getTimelinePeriods(timelineRows, 'date', 'month')
    expect(periods).toEqual([
      { key: '2024-02', label: 'Feb 2024', start: '2024-02-01', end: '2024-02-29' },
      { key: '2025-05', label: 'Mei 2025', start: '2025-05-01', end: '2025-05-31' },
      { key: '2026-08', label: 'Agu 2026', start: '2026-08-01', end: '2026-08-31' },
      { key: '2026-10', label: 'Okt 2026', start: '2026-10-01', end: '2026-10-31' },
      { key: '2026-12', label: 'Des 2026', start: '2026-12-01', end: '2026-12-31' },
      { key: '2027-01', label: 'Jan 2027', start: '2027-01-01', end: '2027-01-31' },
    ])
    expect(timelineRows[6].date).toBe(dateObject)
    expect(dateObject?.getTime()).toBe(dateObjectTime)
  })

  it('provides full sorted quarter bounds, including leap-year Q1 and year-end Q4', () => {
    expect(getTimelinePeriods(timelineRows, 'date', 'quarter')).toEqual([
      { key: '2024-Q1', label: 'Q1 2024', start: '2024-01-01', end: '2024-03-31' },
      { key: '2025-Q2', label: 'Q2 2025', start: '2025-04-01', end: '2025-06-30' },
      { key: '2026-Q3', label: 'Q3 2026', start: '2026-07-01', end: '2026-09-30' },
      { key: '2026-Q4', label: 'Q4 2026', start: '2026-10-01', end: '2026-12-31' },
      { key: '2027-Q1', label: 'Q1 2027', start: '2027-01-01', end: '2027-03-31' },
    ])
  })

  it('provides deduplicated observed years with full calendar bounds', () => {
    expect(getTimelinePeriods(timelineRows, 'date', 'year')).toEqual([
      { key: '2024', label: '2024', start: '2024-01-01', end: '2024-12-31' },
      { key: '2025', label: '2025', start: '2025-01-01', end: '2025-12-31' },
      { key: '2026', label: '2026', start: '2026-01-01', end: '2026-12-31' },
      { key: '2027', label: '2027', start: '2027-01-01', end: '2027-12-31' },
    ])
  })

  it('ignores missing/invalid dates and does not generate unobserved buckets', () => {
    const invalid = [null, undefined, '', '  ', 'invalid', '2026-02-30', new Date(NaN), 123, {}]
    const rows = invalid.map((date) => ({ date }))
    for (const level of ['month', 'quarter', 'year'] as const) {
      expect(getTimelinePeriods([], 'date', level)).toEqual([])
      expect(getTimelinePeriods(rows, 'date', level)).toEqual([])
      expect(getTimelinePeriods(timelineRows, 'missing', level)).toEqual([])
    }
    expect(getTimelinePeriods([...rows, { date: '16 November 2026' }], 'date', 'month'))
      .toEqual([{ key: '2026-11', label: 'Nov 2026', start: '2026-11-01', end: '2026-11-30' }])
  })

  it('uses the parsed local calendar for timestamps crossing timezone/year boundaries', () => {
    const rows = [{ date: '2026-12-31T18:00:00Z' }, { date: '2026-01-01T00:30:00+14:00' }]
    expect(getTimelinePeriods(rows, 'date', 'month').map((period) => period.key))
      .toEqual(['2025-12', '2027-01'])
    expect(getTimelinePeriods(rows, 'date', 'year').map((period) => period.key))
      .toEqual(['2025', '2027'])
    process.env.TZ = 'America/Los_Angeles'
    expect(getTimelinePeriods([{ date: '2026-01-01T02:00:00Z' }], 'date', 'month'))
      .toEqual([{ key: '2025-12', label: 'Des 2025', start: '2025-12-01', end: '2025-12-31' }])
  })

  it('maps date chart keys to inclusive ranges and toggles date+category off as one selection', () => {
    const rows: DatasetRow[] = [
      { date: '2024-02-01T00:00:00', product: 'Kopi' },
      { date: '2024-02-29T23:59:59.999', product: 'Kopi' },
      { date: '2024-03-01T00:00:00', product: 'Kopi' },
      { date: '2024-01-31T23:59:59.999', product: 'Kopi' },
      { date: null, product: 'Kopi' }, { date: 'invalid', product: 'Kopi' },
    ]
    const points = aggregateSeries(rows, {
      categoryField: columns[4], aggregation: 'count', dateGroup: 'month', sort: 'none',
    }).points
    const february = points.find((point) => point.key === '2024-02')!
    expect(february.label).not.toBe(february.key)
    const initial: ActiveFilterState = {
      categoryValues: { region: ['Utara'] }, dateRanges: { delivery: { end: '2026-12-31' } },
    }
    const selections = [
      { fieldId: 'date', key: february.key, dateGroup: 'month' as const },
      { fieldId: 'product', key: 'Kopi' },
    ]
    const selected = toggleChartFilters(initial, selections, columns)
    expect(selected.dateRanges.date).toEqual({ start: '2024-02-01', end: '2024-02-29' })
    const filterRows = rows.map((row) => ({ ...row, region: 'Utara', delivery: '2026-12-31' }))
    expect(applyFilters(filterRows, getInteractionFilters([], columns, selected), selected))
      .toEqual(filterRows.slice(0, 2))
    expect(toggleChartFilters(selected, selections, columns)).toEqual(initial)
    expect(toggleChartFilters(initial, [{ fieldId: 'date', key: '2024-02-29' }], columns).dateRanges.date)
      .toEqual({ start: '2024-02-29', end: '2024-02-29' })
  })

  it('replaces a nonexact date range and preserves unrelated filters', () => {
    const initial: ActiveFilterState = {
      categoryValues: { product: ['Kopi'] }, dateRanges: { date: { start: '2026-01-01' } },
    }
    const selections = [{ fieldId: 'date', key: '2026', dateGroup: 'year' as const }]
    const selected = toggleChartFilters(initial, selections, columns)
    expect(selected).toEqual({
      categoryValues: initial.categoryValues,
      dateRanges: { date: { start: '2026-01-01', end: '2026-12-31' } },
    })
    expect(toggleChartFilters(selected, selections, columns)).toEqual({
      categoryValues: { product: ['Kopi'] }, dateRanges: {},
    })
    expect(initial.dateRanges.date).toEqual({ start: '2026-01-01' })
  })
})
