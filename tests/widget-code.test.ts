import { describe, expect, it } from 'vitest'
import type { DatasetColumn } from '@/domain/dataset.types'
import type { ChartWidgetConfig, ContainerWidgetConfig, KpiWidgetConfig, TextboxWidgetConfig } from '@/domain/dashboard.types'
import { createDefaultChartWidget, createDefaultKpiWidget } from '@/state/dashboard-widgets'
import { applyWidgetJson, widgetToJson } from '@/services/widget-code.service'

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

const columns: DatasetColumn[] = [
  column({ id: 'col_0', originalName: 'Kategori', displayName: 'Kategori', type: 'text' }),
  column({ id: 'col_1', originalName: 'Terjual', displayName: 'Terjual', type: 'number' }),
  column({ id: 'col_2', originalName: 'Tanggal', displayName: 'Tanggal', type: 'date' }),
]

function chartWidget(): ChartWidgetConfig {
  return createDefaultChartWidget(columns, 0)
}

function kpiWidget(): KpiWidgetConfig {
  return createDefaultKpiWidget(columns, 0)
}

describe('widgetToJson + applyWidgetJson', () => {
  it('round-trip JSON menghasilkan widget yang sama', () => {
    const widget = chartWidget()
    const result = applyWidgetJson(widgetToJson(widget), widget, columns)
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.widget).toEqual(widget)
  })

  it('menerapkan perubahan judul dan konfigurasi dari AI', () => {
    const widget = chartWidget()
    const payload = { ...widget, title: 'Penjualan per Kategori', chartType: 'bar', limit: 8 }
    const result = applyWidgetJson(JSON.stringify(payload), widget, columns)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.widget.title).toBe('Penjualan per Kategori')
      expect(result.widget.kind === 'chart' && result.widget.chartType).toBe('bar')
      expect(result.widget.kind === 'chart' && result.widget.limit).toBe(8)
    }
  })

  it('mengunci id, jenis, dan urutan widget', () => {
    const widget = chartWidget()
    const payload = { ...widget, id: 'id-baru', order: 99 }
    const result = applyWidgetJson(JSON.stringify(payload), widget, columns)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.widget.id).toBe(widget.id)
      expect(result.widget.order).toBe(widget.order)
    }
    const kindSwap = applyWidgetJson(JSON.stringify({ ...widget, kind: 'kpi' }), widget, columns)
    expect(kindSwap.ok).toBe(false)
  })

  it('menolak JSON rusak dan bentuk yang bukan objek', () => {
    const widget = chartWidget()
    expect(applyWidgetJson('{rusak', widget, columns).ok).toBe(false)
    expect(applyWidgetJson('[1,2]', widget, columns).ok).toBe(false)
    expect(applyWidgetJson('"teks"', widget, columns).ok).toBe(false)
  })

  it('menolak nilai enum yang tidak dikenal', () => {
    const widget = chartWidget()
    const result = applyWidgetJson(JSON.stringify({ ...widget, chartType: 'donat' }), widget, columns)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toContain('chartType')
  })

  it('menolak konfigurasi yang tidak lolos validasi editor', () => {
    const widget = chartWidget()
    const badField = applyWidgetJson(JSON.stringify({ ...widget, categoryFieldId: 'col_tidak_ada' }), widget, columns)
    expect(badField.ok).toBe(false)
    const badLimit = applyWidgetJson(JSON.stringify({ ...widget, limit: 5000 }), widget, columns)
    expect(badLimit.ok).toBe(false)
    const nullRequired = applyWidgetJson(JSON.stringify({ ...widget, aggregation: null }), widget, columns)
    expect(nullRequired.ok).toBe(false)
  })

  it('mengabaikan kunci asing dan menyaring cardStyle', () => {
    const widget = chartWidget()
    const payload = {
      ...widget,
      kunciAsing: 'abaikan',
      cardStyle: { background: '#1e293b', accent: 'bukan-warna' },
    }
    const result = applyWidgetJson(JSON.stringify(payload), widget, columns)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect('kunciAsing' in result.widget).toBe(false)
      expect(result.widget.cardStyle).toEqual({ background: '#1e293b' })
    }
  })

  it('bekerja untuk widget KPI', () => {
    const widget = kpiWidget()
    const result = applyWidgetJson(JSON.stringify({ ...widget, title: 'Total Terjual', numberFormat: 'compact' }), widget, columns)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.widget.title).toBe('Total Terjual')
      expect(result.widget.kind === 'kpi' && result.widget.numberFormat).toBe('compact')
    }
    const badMetric = applyWidgetJson(JSON.stringify({ ...widget, metric: 'laba' }), widget, columns)
    expect(badMetric.ok).toBe(false)
  })

  it('menerapkan perubahan konfigurasi textbox tanpa mengubah identitas widget', () => {
    const widget: TextboxWidgetConfig = {
      id: 'textbox_1', kind: 'textbox', title: 'Catatan', content: 'Teks awal',
      fontSize: 'base', textAlign: 'left', visible: true, order: 2,
    }
    const result = applyWidgetJson(JSON.stringify({ ...widget, content: 'Insight baru', fontSize: 'lg', textAlign: 'center' }), widget, columns)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.widget.kind).toBe('textbox')
      expect(result.widget.id).toBe(widget.id)
      expect(result.widget.kind === 'textbox' && result.widget.content).toBe('Insight baru')
      expect(result.widget.kind === 'textbox' && result.widget.fontSize).toBe('lg')
    }
  })

  it('menerapkan perubahan label dan border pada container', () => {
    const widget: ContainerWidgetConfig = {
      id: 'container_1', kind: 'container', title: 'Area', label: 'Bagian 1',
      borderStyle: 'solid', visible: true, order: 3,
    }
    const result = applyWidgetJson(JSON.stringify({ ...widget, label: 'Ringkasan', borderStyle: 'dashed' }), widget, columns)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.widget.kind).toBe('container')
      expect(result.widget.id).toBe(widget.id)
      expect(result.widget.kind === 'container' && result.widget.label).toBe('Ringkasan')
      expect(result.widget.kind === 'container' && result.widget.borderStyle).toBe('dashed')
    }
  })
})