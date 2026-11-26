import { describe, expect, it } from 'vitest'
import type { Dataset } from '@/domain/dataset.types'
import type { DashboardWidget } from '@/domain/dashboard.types'
import { buildTableDataset } from '@/services/file-import.service'
import {
  applyBentoPreset,
  bentoChartHeight,
  clampSpan,
  composeBentoLayout,
  defaultSpanFor,
  sanitizeBentoSpan,
  type BentoPlacement,
} from '@/services/bento.service'
import { buildDashboardFromPlan } from '@/services/ai-generate.service'
import { createDefaultChartWidget, createDefaultKpiWidget } from '@/state/dashboard-widgets'

async function baseDataset(): Promise<Dataset> {
  return buildTableDataset({
    fileName: 'produk.csv',
    fileType: 'csv',
    tableTitle: 'Sheet1',
    columns: ['Produk', 'Terjual'],
    rows: [
      ['Kopi', 120],
      ['Teh', 90],
    ],
  })
}

/** Invarian grid rapi: tiap baris terisi penuh 12 kolom, sama tinggi, tanpa celah/overlap. */
function expectCleanRows(placements: Map<string, BentoPlacement>) {
  const rows = new Map<number, BentoPlacement[]>()
  for (const placement of placements.values()) {
    const list = rows.get(placement.rowStart) ?? []
    list.push(placement)
    rows.set(placement.rowStart, list)
  }
  let cursor = 1
  for (const [rowStart, list] of [...rows.entries()].sort((a, b) => a[0] - b[0])) {
    expect(rowStart).toBe(cursor)
    const h = Math.max(...list.map((p) => p.h))
    let col = 1
    for (const placement of [...list].sort((a, b) => a.colStart - b.colStart)) {
      expect(placement.colStart).toBe(col)
      expect(placement.h).toBe(h)
      col += placement.w
    }
    expect(col).toBe(13)
    cursor += h
  }
}

describe('bento.service', () => {
  it('memberi span default berbeda untuk KPI dan grafik', async () => {
    const dataset = await baseDataset()
    const kpi = createDefaultKpiWidget(dataset.columns, 0)
    const chart = createDefaultChartWidget(dataset.columns, 1)
    expect(defaultSpanFor(kpi)).toEqual({ w: 3, h: 1 })
    expect(defaultSpanFor(chart)).toEqual({ w: 6, h: 3 })
  })

  it('clampSpan membatasi lebar/tinggi dan posisi kolom', () => {
    expect(clampSpan({ w: 99, h: 99 })).toEqual({ w: 12, h: 4 })
    expect(clampSpan({ w: 0, h: 0 })).toEqual({ w: 1, h: 1 })
    expect(clampSpan({ w: 6, h: 2, colStart: 10 })).toEqual({ w: 6, h: 2, colStart: 7 })
  })

  it('sanitizeBentoSpan menolak bentuk tidak valid', () => {
    expect(sanitizeBentoSpan(null)).toBeUndefined()
    expect(sanitizeBentoSpan({ w: '6', h: 2 })).toBeUndefined()
    expect(sanitizeBentoSpan({ w: NaN, h: 2 })).toBeUndefined()
    expect(sanitizeBentoSpan({ w: 6, h: 2 })).toEqual({ w: 6, h: 2 })
  })

  it('compose default: strip KPI rata lalu grafik berpasangan, semua baris penuh', async () => {
    const dataset = await baseDataset()
    const widgets = [
      createDefaultKpiWidget(dataset.columns, 0),
      createDefaultKpiWidget(dataset.columns, 1),
      ...[2, 3, 4, 5].map((i) => createDefaultChartWidget(dataset.columns, i)),
    ]
    const placements = composeBentoLayout(widgets, 'default')
    expectCleanRows(placements)
    expect(placements.get(widgets[0]!.id)).toEqual({ w: 6, h: 1, colStart: 1, rowStart: 1 })
    expect(placements.get(widgets[1]!.id)).toEqual({ w: 6, h: 1, colStart: 7, rowStart: 1 })
    expect(placements.get(widgets[2]!.id)).toEqual({ w: 6, h: 3, colStart: 1, rowStart: 2 })
    expect(placements.get(widgets[3]!.id)).toEqual({ w: 6, h: 3, colStart: 7, rowStart: 2 })
    expect(placements.get(widgets[4]!.id)!.rowStart).toBe(5)
  })

  it('compose besar-kiri: hero 8 kolom di kiri + pendamping 4 kolom, tinggi sama', async () => {
    const dataset = await baseDataset()
    const widgets = [
      createDefaultKpiWidget(dataset.columns, 0),
      createDefaultChartWidget(dataset.columns, 1),
      createDefaultChartWidget(dataset.columns, 2),
      createDefaultChartWidget(dataset.columns, 3),
    ]
    const placements = composeBentoLayout(widgets, 'besar-kiri')
    expectCleanRows(placements)
    const charts = widgets.filter((w) => w.kind === 'chart')
    expect(placements.get(charts[0]!.id)).toEqual({ w: 8, h: 3, colStart: 1, rowStart: 2 })
    expect(placements.get(charts[1]!.id)).toEqual({ w: 4, h: 3, colStart: 9, rowStart: 2 })
    expect(placements.get(charts[2]!.id)).toEqual({ w: 12, h: 3, colStart: 1, rowStart: 5 })
  })

  it('compose besar-kanan: pendamping di kiri, hero 8 kolom di kanan', async () => {
    const dataset = await baseDataset()
    const widgets = [
      createDefaultChartWidget(dataset.columns, 0),
      createDefaultChartWidget(dataset.columns, 1),
    ]
    const placements = composeBentoLayout(widgets, 'besar-kanan')
    expectCleanRows(placements)
    expect(placements.get(widgets[1]!.id)).toEqual({ w: 4, h: 3, colStart: 1, rowStart: 1 })
    expect(placements.get(widgets[0]!.id)).toEqual({ w: 8, h: 3, colStart: 5, rowStart: 1 })
  })

  it('compose besar-atas: hero lebar penuh di baris 1, KPI di bawahnya', async () => {
    const dataset = await baseDataset()
    const widgets = [
      createDefaultChartWidget(dataset.columns, 0),
      createDefaultKpiWidget(dataset.columns, 1),
      createDefaultChartWidget(dataset.columns, 2),
    ]
    const placements = composeBentoLayout(widgets, 'besar-atas')
    expectCleanRows(placements)
    expect(placements.get(widgets[0]!.id)).toEqual({ w: 12, h: 3, colStart: 1, rowStart: 1 })
    expect(placements.get(widgets[1]!.id)).toEqual({ w: 12, h: 1, colStart: 1, rowStart: 4 })
    expect(placements.get(widgets[2]!.id)!.rowStart).toBe(5)
  })

  it('compose tetap rapi setelah resize pengguna (baris penuh, tanpa celah)', async () => {
    const dataset = await baseDataset()
    const charts = [0, 1, 2, 3, 4].map((i) => createDefaultChartWidget(dataset.columns, i))
    const resized: DashboardWidget = { ...charts[0]!, span: { w: 9, h: 4 } }
    const widgets = [resized, ...charts.slice(1)]
    const placements = composeBentoLayout(widgets, 'besar-kiri')
    expectCleanRows(placements)
    expect(placements.get(resized.id)!.h).toBe(4)
  })

  it('compose menyetarakan tinggi kartu dalam satu baris', async () => {
    const dataset = await baseDataset()
    const a: DashboardWidget = { ...createDefaultChartWidget(dataset.columns, 0), span: { w: 6, h: 4 } }
    const b: DashboardWidget = { ...createDefaultChartWidget(dataset.columns, 1), span: { w: 6, h: 2 } }
    const placements = composeBentoLayout([a, b], 'default')
    expect(placements.get(a.id)!.h).toBe(4)
    expect(placements.get(b.id)!.h).toBe(4)
    expectCleanRows(placements)
  })

  it('applyBentoPreset menulis petunjuk ukuran peran tanpa posisi terpaku', async () => {
    const dataset = await baseDataset()
    const widgets = [
      createDefaultKpiWidget(dataset.columns, 0),
      createDefaultChartWidget(dataset.columns, 1),
      createDefaultChartWidget(dataset.columns, 2),
    ]
    const kiri = applyBentoPreset(widgets, 'besar-kiri')
    expect(kiri[0]!.span).toEqual({ w: 3, h: 1 })
    expect(kiri[1]!.span).toEqual({ w: 8, h: 3 })
    expect(kiri[2]!.span).toEqual({ w: 4, h: 3 })
    const atas = applyBentoPreset(widgets, 'besar-atas')
    expect(atas[1]!.span).toEqual({ w: 12, h: 3 })
    expect(atas[1]!.span?.colStart).toBeUndefined()
  })

  it('tinggi grafik bento bertambah sesuai span baris dan punya batas minimum', () => {
    expect(bentoChartHeight({ w: 6, h: 3 }, false)).toBeGreaterThan(bentoChartHeight({ w: 6, h: 1 }, false))
    expect(bentoChartHeight({ w: 6, h: 1 }, true)).toBeGreaterThanOrEqual(120)
  })
})

describe('buildDashboardFromPlan', () => {
  const goodKpi = { kind: 'kpi', title: 'Total Terjual', metric: 'sum', fieldId: 'col_1', numberFormat: 'default' }
  const goodChart = {
    kind: 'chart', title: 'Per Produk', chartType: 'bar', categoryFieldId: 'col_0',
    valueFieldId: 'col_1', aggregation: 'sum', dateGroup: 'month', sort: 'descending', limit: 10,
  }

  it('membangun dashboard AI default freeform dan mempertahankan rekomendasi ukuran', async () => {
    const dataset = await baseDataset()
    const { dashboard, skipped } = buildDashboardFromPlan({
      name: 'Dashboard Keuangan',
      layoutPreset: 'besar-kiri',
      background: { kind: 'solid', color: '#0b1f4d' },
      widgets: [goodKpi, goodChart],
    }, dataset)
    expect(skipped).toBe(0)
    expect(dashboard.name).toBe('Dashboard Keuangan')
    expect(dashboard.layout).toEqual({ mode: 'freeform', preset: 'besar-kiri' })
    expect(dashboard.widgets).toHaveLength(2)
    expect(dashboard.widgets.every((widget) => widget.freeformPos)).toBe(true)
    expect(dashboard.widgets[0]!.span).toEqual({ w: 3, h: 1 })
    expect(dashboard.widgets[1]!.span).toEqual({ w: 8, h: 3 })
    expect(dashboard.background).toEqual({ kind: 'solid', color: '#0b1f4d' })
    expect(dashboard.datasetId).toBe(dataset.id)
    const placements = composeBentoLayout(dashboard.widgets, 'besar-kiri')
    expectCleanRows(placements)
  })

  it('maps different AI layout presets into different visible Freeform arrangements', async () => {
    const dataset = await baseDataset()
    const plan = {
      widgets: [
        goodKpi,
        goodChart,
        { ...goodChart, title: 'Per Wilayah', categoryFieldId: 'col_0' },
      ],
    }
    const left = buildDashboardFromPlan({ ...plan, layoutPreset: 'besar-kiri' }, dataset).dashboard
    const right = buildDashboardFromPlan({ ...plan, layoutPreset: 'besar-kanan' }, dataset).dashboard
    const signature = (dashboard: Dashboard) => dashboard.widgets.map((widget) => {
      const position = widget.freeformPos
      return [position?.x, position?.y, position?.w, position?.h].join(':')
    }).join('|')

    expect(left.layout).toEqual({ mode: 'freeform', preset: 'besar-kiri' })
    expect(right.layout).toEqual({ mode: 'freeform', preset: 'besar-kanan' })
    expect(left.widgets.every((widget) => widget.freeformPos)).toBe(true)
    expect(right.widgets.every((widget) => widget.freeformPos)).toBe(true)
    expect(signature(left)).not.toBe(signature(right))
  })
  it('mempertahankan span pilihan AI (hero lebih tinggi tidak di-reset preset)', async () => {
    const dataset = await baseDataset()
    const { dashboard } = buildDashboardFromPlan({
      layoutPreset: 'besar-kiri',
      widgets: [goodKpi, { ...goodChart, span: { w: 8, h: 4 } }],
    }, dataset)
    expect(dashboard.widgets[1]!.span).toEqual({ w: 8, h: 4 })
    const placements = composeBentoLayout(dashboard.widgets, 'besar-kiri')
    expectCleanRows(placements)
  })

  it('melewati widget AI yang tidak valid tanpa menggagalkan seluruh dashboard', async () => {
    const dataset = await baseDataset()
    const badChart = { ...goodChart, title: 'Rusak', valueFieldId: 'col_0' }
    const { dashboard, skipped } = buildDashboardFromPlan({ widgets: [goodKpi, badChart] }, dataset)
    expect(skipped).toBe(1)
    expect(dashboard.widgets).toHaveLength(1)
    expect(dashboard.widgets[0]!.kind).toBe('kpi')
  })

  it('menolak rencana yang tidak menghasilkan widget valid sama sekali', async () => {
    const dataset = await baseDataset()
    expect(() => buildDashboardFromPlan({ widgets: [{ kind: 'chart', title: 'X', chartType: 'bar', categoryFieldId: 'col_0', valueFieldId: 'col_0', aggregation: 'sum', dateGroup: 'month', sort: 'none', limit: 5 }] }, dataset)).toThrow()
  })

  it('melewati KPI hitung baris bawaan dari hasil AI', async () => {
    const dataset = await baseDataset()
    const rowCountKpi = {
      kind: 'kpi',
      title: 'Jumlah Baris',
      metric: 'count',
      numberFormat: 'integer',
    }
    const { dashboard, skipped } = buildDashboardFromPlan({
      widgets: [rowCountKpi, goodChart],
    }, dataset)

    expect(skipped).toBe(1)
    expect(dashboard.widgets.some((widget) => widget.title === 'Jumlah Baris')).toBe(false)
    expect(dashboard.widgets.some((widget) => widget.kind === 'chart')).toBe(true)
  })

  it('membatasi rekomendasi menjadi lima grafik dan dua KPI serta mengabaikan jenis widget lain', async () => {
    const dataset = await baseDataset()
    const widgets = [
      goodKpi,
      { ...goodKpi, title: 'Rata-rata Terjual', metric: 'average' },
      { ...goodKpi, title: 'KPI ketiga', metric: 'max' },
      ...Array.from({ length: 7 }, (_, index) => ({ ...goodChart, title: 'Grafik ' + (index + 1) })),
      { kind: 'textbox', title: 'Bukan rekomendasi grafik atau KPI' },
    ]
    const { dashboard, skipped } = buildDashboardFromPlan({ widgets }, dataset)

    expect(dashboard.widgets.filter((widget) => widget.kind === 'chart')).toHaveLength(5)
    expect(dashboard.widgets.filter((widget) => widget.kind === 'kpi')).toHaveLength(2)
    expect(skipped).toBe(4)
  })

  it('mengabaikan background dengan warna tidak valid', async () => {
    const dataset = await baseDataset()
    const { dashboard } = buildDashboardFromPlan({
      background: { kind: 'solid', color: 'javascript:alert(1)' },
      widgets: [goodKpi],
    }, dataset)
    expect(dashboard.background).toBeUndefined()
  })

  it('mengisi ukuran widget default bila AI tidak memberi preset', async () => {
    const dataset = await baseDataset()
    const { dashboard } = buildDashboardFromPlan({ widgets: [goodKpi, goodChart] }, dataset)
    expect(dashboard.layout).toEqual({ mode: 'freeform', preset: 'default' })
    expect(dashboard.widgets[0]!.span).toEqual({ w: 3, h: 1 })
    expect(dashboard.widgets[1]!.span).toEqual({ w: 6, h: 3 })
  })
})