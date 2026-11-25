import { describe, expect, it } from 'vitest'
import { normalizeSheet } from '@/services/data-normalizer.service'
import { profileColumns } from '@/services/data-profiler.service'
import { classifyDatasetBusinessType, recommendBentoLayouts } from '@/services/dashboard-layout-recommendation.service'
import { applyBentoPreset, composeBentoLayout } from '@/services/bento.service'
import { applyFreeformPreset } from '@/services/freeform-layout.service'
import { createDashboardFromDataset } from '@/state/dashboard-widgets'
import type { Dataset } from '@/domain/dataset.types'

function dataset(fileName: string, name: string, headers: string[]): Dataset {
  const rawRows = [
    headers,
    headers.map((header, index) => index === 0 ? '2026-01-01' : index === 1 ? 'Main' : index * 100),
    headers.map((header, index) => index === 0 ? '2026-02-01' : index === 1 ? 'Retail' : index * 150),
  ]
  const normalized = normalizeSheet(rawRows)
  const columns = profileColumns(normalized.headers, normalized.rows)
  return {
    id: 'layout-test',
    name,
    sourceFileName: fileName,
    sourceFileType: 'xlsx',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    rowCount: normalized.rows.length,
    columns,
    rows: normalized.rows,
    warnings: normalized.warnings,
  }
}

describe('data-aware Bento layout recommendations', () => {
  it('recognises financial and bank statement columns', () => {
    const value = dataset('rekening-koran.xlsx', 'Mutasi rekening', ['Tanggal', 'Keterangan', 'Debit', 'Kredit', 'Saldo'])
    expect(classifyDatasetBusinessType(value)).toBe('finance')
    expect(recommendBentoLayouts(value).recommendations).toHaveLength(5)
  })

  it('recognises sales reports', () => {
    const value = dataset('laporan-penjualan.xlsx', 'Penjualan bulanan', ['Tanggal', 'Produk', 'Omzet', 'Profit', 'Jumlah Pesanan'])
    expect(classifyDatasetBusinessType(value)).toBe('sales')
    expect(recommendBentoLayouts(value).recommendations).toHaveLength(5)
  })

  it('recognises inventory and stock reports', () => {
    const value = dataset('stok-gudang.xlsx', 'Persediaan gudang', ['SKU', 'Nama Barang', 'Stok', 'Gudang', 'Reorder Point'])
    expect(classifyDatasetBusinessType(value)).toBe('inventory')
    expect(recommendBentoLayouts(value).recommendations).toHaveLength(5)
  })

  it('uses a useful generic default for unfamiliar datasets', () => {
    const value = dataset('survey.xlsx', 'Hasil survei', ['Tanggal', 'Responden', 'Skor', 'Kelompok'])
    expect(classifyDatasetBusinessType(value)).toBe('general')
    expect(recommendBentoLayouts(value).recommendations).toHaveLength(5)
  })

  it('applies every recommended preset to distinct Freeform coordinates', () => {
    const value = dataset('laporan-penjualan.xlsx', 'Penjualan', [
      'Tanggal', 'Produk', 'Omzet', 'Profit', 'Jumlah Pesanan', 'Wilayah', 'Kategori',
    ])
    const dashboard = createDashboardFromDataset(value)
    const presets = ['default', 'besar-kiri', 'besar-kanan', 'besar-atas', 'kpi-fokus'] as const
    const signatures = presets.map((preset) => {
      const widgets = applyFreeformPreset(dashboard.widgets, preset)
      return widgets.map((widget) => {
        const pos = widget.freeformPos
        return [widget.kind, pos?.x, pos?.y, pos?.w, pos?.h].join(':')
      }).join('|')
    })

    expect(new Set(signatures).size).toBe(presets.length)
    expect(signatures.every((signature) => !signature.includes('undefined'))).toBe(true)
  })
  it('KPI Fokus places one primary KPI wider than its supporting KPIs', () => {
    const value = dataset('laporan-penjualan.xlsx', 'Penjualan', ['Tanggal', 'Produk', 'Omzet', 'Profit', 'Unit'])
    const dashboard = createDashboardFromDataset(value)
    const widgets = applyBentoPreset(dashboard.widgets, 'kpi-fokus')
    const placements = composeBentoLayout(widgets, 'kpi-fokus')
    const kpis = widgets.filter((widget) => widget.kind === 'kpi')
    if (kpis.length >= 2) {
      expect(placements.get(kpis[0].id)?.w).toBeGreaterThan(placements.get(kpis[1].id)?.w ?? 0)
    }
  })
})
