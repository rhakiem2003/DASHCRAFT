import { describe, expect, it } from 'vitest'
import type { ChartType, DatasetColumn } from '@/domain/dataset.types'
import { createDefaultChartWidget } from '@/state/dashboard-widgets'
import { chartCanColorCategories, defaultColorMode } from '@/services/widget-validation'

function column(overrides: Partial<DatasetColumn>): DatasetColumn {
  return {
    id: 'col_0',
    originalName: 'Kolom',
    displayName: 'Kolom',
    type: 'text',
    nullCount: 0,
    distinctCount: 3,
    sampleValues: [],
    inferenceConfidence: 1,
    typeMismatchCount: 0,
    ...overrides,
  }
}

describe('defaultColorMode', () => {
  it('menyarankan warna per kategori untuk batang/kolom dengan kategori teks', () => {
    expect(defaultColorMode('bar', 'text')).toBe('category')
    expect(defaultColorMode('column', 'text')).toBe('category')
    expect(defaultColorMode('bar', 'boolean')).toBe('category')
  })

  it('menyarankan satu warna untuk kategori tanggal dan angka', () => {
    expect(defaultColorMode('column', 'date')).toBe('single')
    expect(defaultColorMode('bar', 'number')).toBe('single')
    expect(defaultColorMode('column', 'unknown')).toBe('single')
    expect(defaultColorMode('bar')).toBe('single')
  })

  it('selalu satu warna untuk jenis grafik lain', () => {
    const others: ChartType[] = ['line', 'area', 'pie', 'histogram', 'scatter', 'combo', 'heatmap', 'table']
    for (const chartType of others) {
      expect(defaultColorMode(chartType, 'text')).toBe('single')
    }
  })

  it('hanya batang dan kolom yang mendukung warna per kategori', () => {
    expect(chartCanColorCategories('bar')).toBe(true)
    expect(chartCanColorCategories('column')).toBe(true)
    expect(chartCanColorCategories('histogram')).toBe(false)
    expect(chartCanColorCategories('line')).toBe(false)
  })
})

describe('createDefaultChartWidget colorMode', () => {
  it('grafik batang baru dengan kategori teks memakai warna per kategori', () => {
    const textColumn = column({ id: 'col_1', displayName: 'Produk' })
    const numberColumn = column({ id: 'col_2', displayName: 'Terjual', type: 'number' })
    const widget = createDefaultChartWidget([textColumn, numberColumn], 0)
    expect(widget.colorMode).toBe('category')
  })

  it('grafik batang baru dengan kategori tanggal memakai satu warna', () => {
    const dateColumn = column({ id: 'col_1', displayName: 'Tanggal', type: 'date' })
    const numberColumn = column({ id: 'col_2', displayName: 'Terjual', type: 'number' })
    const widget = createDefaultChartWidget([dateColumn, numberColumn], 0)
    expect(widget.colorMode).toBe('single')
  })
})