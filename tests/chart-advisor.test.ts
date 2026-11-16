import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import type { ChartSpec, ChartWidgetConfig } from '@/domain/dashboard.types'
import type { Dataset, DatasetColumn } from '@/domain/dataset.types'
import { aggregateHistogram, aggregateMatrix } from '@/services/aggregation.service'
import {
  adviceIdForSpec,
  adviseChartTypes,
  applyAdvice,
  classifyColumn,
  suggestVisuals,
} from '@/services/chart-advisor.service'
import { buildDataset, parseWorkbook } from '@/services/file-import.service'
import { buildRecommendation } from '@/services/recommendation.service'
import { validateChartConfig } from '@/services/widget-validation'

const CSV_PATH = path.resolve(import.meta.dirname, '../public/sample-data/sales_sample.csv')

let dataset: Dataset

function column(name: string): DatasetColumn {
  const found = dataset.columns.find((item) => item.displayName === name)
  if (!found) throw new Error(`Kolom "${name}" tidak ditemukan`)
  return found
}

function spec(overrides: Partial<ChartSpec>): ChartSpec {
  return {
    chartType: 'column',
    categoryFieldId: column('Cabang').id,
    valueFieldId: column('Revenue').id,
    aggregation: 'sum',
    dateGroup: 'month',
    sort: 'descending',
    limit: 10,
    ...overrides,
  }
}

function widget(overrides: Partial<ChartSpec>): ChartWidgetConfig {
  return { id: 'w1', kind: 'chart', title: 'Uji', visible: true, order: 0, ...spec(overrides) }
}

beforeAll(async () => {
  const buffer = await readFile(CSV_PATH)
  const file = new File([buffer], 'sales_sample.csv', { type: 'text/csv' })
  const workbook = await parseWorkbook(file)
  dataset = await buildDataset({
    workbook,
    fileName: file.name,
    fileType: 'csv',
    datasetId: 'sample-dataset',
  })
})

describe('klasifikasi peran kolom', () => {
  it('mengenali tanggal, ID, dimensi, dan ukuran', () => {
    const rows = dataset.rowCount
    expect(classifyColumn(column('Tanggal'), rows)).toBe('date')
    expect(classifyColumn(column('No Transaksi'), rows)).toBe('identifier')
    expect(classifyColumn(column('Cabang'), rows)).toBe('dimension')
    expect(classifyColumn(column('Produk'), rows)).toBe('dimension')
    expect(classifyColumn(column('Revenue'), rows)).toBe('measure')
    expect(classifyColumn(column('Quantity'), rows)).toBe('measure')
  })
})

describe('saran jenis grafik', () => {
  it('menyarankan batang tegak untuk Cabang dan donut masih cocok', () => {
    const advice = adviseChartTypes(spec({}), dataset.columns, dataset.rowCount)
    expect(advice[0].id).toBe('column')
    expect(advice[0].suitable).toBe(true)
    expect(advice.find((item) => item.id === 'pie')?.suitable).toBe(true)
    expect(advice.find((item) => item.id === 'line')?.suitable).toBe(false)
    expect(advice.every((item) => item.reason.length > 0)).toBe(true)
  })

  it('menolak donut untuk agregasi rata-rata', () => {
    const advice = adviseChartTypes(
      spec({ aggregation: 'average' }),
      dataset.columns,
      dataset.rowCount,
    )
    expect(advice.find((item) => item.id === 'pie')?.suitable).toBe(false)
  })

  it('menyarankan garis untuk tanggal, tabel untuk ID, histogram untuk angka', () => {
    const rows = dataset.rowCount
    const first = (categoryFieldId: string) =>
      adviseChartTypes(spec({ categoryFieldId }), dataset.columns, rows)[0].id
    expect(first(column('Tanggal').id)).toBe('line')
    expect(first(column('No Transaksi').id)).toBe('table')
    expect(first(column('Quantity').id)).toBe('histogram')
  })

  it('mengurutkan saran cocok sebelum yang tidak disarankan', () => {
    const advice = adviseChartTypes(spec({}), dataset.columns, dataset.rowCount)
    const firstRejected = advice.findIndex((item) => !item.suitable)
    expect(advice.slice(firstRejected).every((item) => !item.suitable)).toBe(true)
  })

  it('menerapkan saran menghasilkan konfigurasi yang valid', () => {
    const rows = dataset.rowCount
    for (const name of ['Cabang', 'Tanggal', 'Produk', 'Quantity', 'No Transaksi']) {
      const base = widget({ categoryFieldId: column(name).id })
      for (const item of adviseChartTypes(base, dataset.columns, rows)) {
        if (!item.suitable) continue
        const applied = applyAdvice(base, item)
        expect(validateChartConfig(applied, dataset.columns), `${name} → ${item.id}`).toEqual([])
        expect(adviceIdForSpec(applied)).toBe(item.id)
      }
    }
  })

  it('mengosongkan pemecah seri saat beralih ke grafik satu seri', () => {
    const stacked = widget({
      seriesFieldId: column('Kategori').id,
      stackMode: 'stacked',
    })
    expect(adviceIdForSpec(stacked)).toBe('column-stacked')
    const line = adviseChartTypes(stacked, dataset.columns, dataset.rowCount).find(
      (item) => item.id === 'bar',
    )
    expect(line).toBeDefined()
    const applied = applyAdvice(stacked, line!)
    expect(applied.seriesFieldId).toBeUndefined()
    expect(applied.stackMode).toBeUndefined()
    expect(applied.id).toBe('w1')
  })
})

describe('galeri visual', () => {
  it('tidak mengulang grafik yang sudah ada di dashboard', () => {
    const existing = buildRecommendation(dataset).charts
    const ideas = suggestVisuals(dataset, existing)
    expect(ideas.length).toBeGreaterThan(3)

    const key = (item: ChartSpec) =>
      [
        item.chartType,
        item.categoryFieldId,
        item.valueFieldId,
        item.aggregation,
        item.seriesFieldId ?? '',
        item.secondaryValueFieldId ?? '',
      ].join('|')
    const existingKeys = new Set(existing.map(key))
    expect(ideas.some((idea) => existingKeys.has(key(idea)))).toBe(false)

    const afterAdding = suggestVisuals(dataset, [...existing, ideas[0]])
    expect(afterAdding.map(key)).not.toContain(key(ideas[0]))
  })

  it('setiap ide galeri valid dan punya alasan', () => {
    for (const idea of suggestVisuals(dataset, [])) {
      expect(validateChartConfig(widget(idea), dataset.columns), idea.title).toEqual([])
      expect(idea.reason.length).toBeGreaterThan(0)
    }
  })
})

describe('agregasi matriks dan histogram', () => {
  it('menghitung Revenue Cabang × Kategori sesuai referensi', () => {
    const matrix = aggregateMatrix(dataset.rows, {
      categoryField: column('Cabang'),
      seriesField: column('Kategori'),
      valueField: column('Revenue'),
      aggregation: 'sum',
      dateGroup: 'month',
      sort: 'descending',
      limit: 10,
    })

    expect(matrix.series.map((series) => series.label)).toEqual([
      'Electronics',
      'Furniture',
      'Accessories',
    ])
    expect(matrix.rows.map((row) => row.label)).toEqual([
      'Yogyakarta',
      'Bandung',
      'Jakarta',
      'Surabaya',
    ])

    const cell = (rowLabel: string, seriesLabel: string) => {
      const row = matrix.rows.find((item) => item.label === rowLabel)!
      const series = matrix.series.find((item) => item.label === seriesLabel)!
      return row.values[series.key] ?? 0
    }
    expect(cell('Yogyakarta', 'Electronics')).toBe(250_000_000)
    expect(cell('Bandung', 'Furniture')).toBe(38_850_000)
    expect(cell('Surabaya', 'Accessories')).toBe(2_475_000)
    expect(cell('Jakarta', 'Furniture')).toBe(0)

    for (const row of matrix.rows) {
      const sum = Object.values(row.values).reduce((total, value) => total + value, 0)
      expect(sum).toBe(row.total)
    }
    expect(matrix.rows[0].total).toBe(261_800_000)
    expect(matrix.seriesTruncated).toBe(false)
  })

  it('membatasi jumlah seri dan menandainya', () => {
    const matrix = aggregateMatrix(dataset.rows, {
      categoryField: column('Cabang'),
      seriesField: column('Produk'),
      valueField: column('Revenue'),
      aggregation: 'sum',
      dateGroup: 'month',
      sort: 'descending',
      seriesLimit: 4,
    })
    expect(matrix.series).toHaveLength(4)
    expect(matrix.totalSeries).toBe(6)
    expect(matrix.seriesTruncated).toBe(true)
  })

  it('membagi Quantity ke dalam bin dengan jumlah data yang benar', () => {
    const histogram = aggregateHistogram(dataset.rows, {
      field: column('Quantity'),
      binCount: 7,
      aggregation: 'count',
    })
    expect(histogram.points.map((point) => point.value)).toEqual([4, 4, 4, 4, 5, 5, 10])
    expect(histogram.points.reduce((total, point) => total + point.value, 0)).toBe(36)
  })
})

describe('validasi grafik baru', () => {
  it('menandai konfigurasi yang belum lengkap', () => {
    const columns = dataset.columns
    expect(validateChartConfig(widget({ chartType: 'heatmap' }), columns)).toContain(
      'Pilih kolom kategori kedua untuk kolom matriks.',
    )
    expect(validateChartConfig(widget({ chartType: 'combo' }), columns)).toContain(
      'Pilih kolom angka kedua.',
    )
    expect(
      validateChartConfig(widget({ seriesFieldId: column('Cabang').id }), columns),
    ).toContain('Kolom pemecah seri harus berbeda dari kolom kategori.')
    expect(validateChartConfig(widget({ chartType: 'histogram' }), columns)).toContain(
      'Histogram membutuhkan kolom angka sebagai sumbu.',
    )
    expect(
      validateChartConfig(
        widget({ chartType: 'scatter', secondaryValueFieldId: column('Cabang').id }),
        columns,
      ),
    ).toContain('Kolom "Cabang" bukan kolom angka.')
  })

  it('mengabaikan pemecah seri lama pada grafik yang tidak memakainya', () => {
    expect(
      validateChartConfig(
        widget({ chartType: 'pie', seriesFieldId: column('Cabang').id }),
        dataset.columns,
      ),
    ).toEqual([])
  })
})
