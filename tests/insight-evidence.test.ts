import { describe, expect, it } from 'vitest'
import type { Dataset, DatasetColumn } from '@/domain/dataset.types'
import { buildInsightEvidence } from '@/services/insight-evidence.service'

const columns: DatasetColumn[] = [
  { id: 'orderId', originalName: 'Order ID', displayName: 'ID Transaksi', type: 'text', nullCount: 0, distinctCount: 30, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
  { id: 'date', originalName: 'Order Date', displayName: 'Tanggal', type: 'date', nullCount: 0, distinctCount: 30, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
  { id: 'product', originalName: 'Product', displayName: 'Produk', type: 'text', nullCount: 0, distinctCount: 4, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
  { id: 'category', originalName: 'Category', displayName: 'Kategori', type: 'text', nullCount: 0, distinctCount: 2, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
  { id: 'sales', originalName: 'Sales', displayName: 'Sales', type: 'number', nullCount: 0, distinctCount: 30, sampleValues: [], inferenceConfidence: 1, typeMismatchCount: 0 },
]

const rows = [
  ...Array.from({ length: 25 }, (_, index) => ({
    orderId: 'ORD-' + String(index + 1).padStart(3, '0'),
    date: '2025-01-' + String((index % 28) + 1).padStart(2, '0'),
    product: index % 2 ? 'Laptop' : 'Monitor',
    category: index % 2 ? 'Electronics' : 'Office',
    sales: 100 + index,
  })),
  ...[400, 500, 600, 700, 900].map((sales, index) => ({
    orderId: 'OUT-' + index,
    date: '2025-02-' + String(index + 1).padStart(2, '0'),
    product: 'Special item ' + index,
    category: 'Special',
    sales,
  })),
]

const dataset: Dataset = {
  id: 'evidence-test',
  name: 'Sales test',
  sourceFileName: 'sales_sample.csv',
  sourceFileType: 'csv',
  createdAt: '2026-11-24T00:00:00.000Z',
  updatedAt: '2026-11-24T00:00:00.000Z',
  rowCount: rows.length,
  columns,
  rows,
  warnings: [],
}

describe('buildInsightEvidence', () => {
  it('shows actual representative source rows for an IQR outlier finding', () => {
    const evidence = buildInsightEvidence(
      'Temuan: 5 dari 30 nilai Sales berada di luar batas 1,5 × IQR (…).',
      dataset,
    )

    expect(evidence).not.toBeNull()
    expect(evidence?.sourceName).toBe('sales_sample.csv')
    expect(evidence?.totalMatchingRows).toBe(5)
    expect(evidence?.samples).toHaveLength(5)
    expect(evidence?.columns).toEqual([
      'Keterangan', 'ID Transaksi', 'Tanggal', 'Produk', 'Kategori', 'Sales',
    ])
    expect(evidence?.samples[0]?.values).toContain('400')
    expect(evidence?.samples.at(-1)?.values).toContain('900')
    expect(evidence?.method).toContain('terendah hingga tertinggi')
  })

  it('does not count generic sample rows as evidence matching an unmapped finding', () => {
    const evidence = buildInsightEvidence('Temuan: hasil perlu diperiksa lebih lanjut.', dataset)

    expect(evidence).not.toBeNull()
    expect(evidence?.totalMatchingRows).toBe(0)
    expect(evidence?.method).toContain('bukan bukti yang cocok secara spesifik')
  })
  it('shows real incomplete rows and preserves empty values explicitly', () => {
    const sparseDataset: Dataset = {
      ...dataset,
      rowCount: 3,
      rows: [
        { orderId: 'A-1', date: '2025-01-01', product: 'Laptop', category: 'Tech', sales: 100 },
        { orderId: 'A-2', date: '2025-01-02', product: '', category: 'Tech', sales: 200 },
        { orderId: 'A-3', date: '2025-01-03', product: 'Mouse', category: 'Office', sales: null },
      ],
    }
    const evidence = buildInsightEvidence(
      'Temuan: 1 dari 3 baris lengkap; 2 dari 15 sel kosong.',
      sparseDataset,
    )

    expect(evidence?.totalMatchingRows).toBe(2)
    expect(evidence?.samples).toHaveLength(2)
    expect(evidence?.samples[0]?.values).toContain('(Kosong)')
    expect(evidence?.method).toContain('contoh')
  })
})
