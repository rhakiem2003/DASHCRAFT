import { describe, expect, it } from 'vitest'
import type { Dataset } from '@/domain/dataset.types'
import { buildTableDataset, ImportError } from '@/services/file-import.service'
import { mergeRefreshedDataset, selectRefreshCandidate } from '@/services/linked-data.service'
import type { TableCandidate } from '@/services/table-extraction.service'

async function baseDataset(): Promise<Dataset> {
  const dataset = await buildTableDataset({
    fileName: 'produk.csv',
    fileType: 'csv',
    tableTitle: 'Sheet1',
    columns: ['Produk', 'Terjual'],
    rows: [
      ['Kopi', 120],
      ['Teh', 90],
    ],
  })
  dataset.columns[0].displayName = 'Nama Produk'
  return dataset
}

function candidate(overrides: Partial<TableCandidate>): TableCandidate {
  return {
    id: 'c1',
    title: 'Sheet1',
    source: 'spreadsheet',
    columns: ['Produk', 'Terjual'],
    rows: [['Kopi', 130]],
    confidence: 1,
    ...overrides,
  }
}

describe('mergeRefreshedDataset', () => {
  it('mempertahankan id, nama tampilan, dan tipe kolom saat header sama', async () => {
    const current = await baseDataset()
    const merged = mergeRefreshedDataset(current, ['Produk', 'Terjual'], [['Kopi', 130], ['Teh', 95], ['Susu', 75]])

    expect(merged.id).toBe(current.id)
    expect(merged.name).toBe(current.name)
    expect(merged.createdAt).toBe(current.createdAt)
    expect(merged.rowCount).toBe(3)
    expect(merged.columns.map((column) => column.id)).toEqual(current.columns.map((column) => column.id))
    expect(merged.columns[0].displayName).toBe('Nama Produk')
    expect(merged.columns[1].type).toBe('number')
    const produkId = current.columns[0].id
    expect(merged.rows[0][produkId]).toBe('Kopi')
    expect(merged.rows[2][current.columns[1].id]).toBe(75)
  })

  it('memetakan ulang baris saat urutan kolom berubah', async () => {
    const current = await baseDataset()
    const merged = mergeRefreshedDataset(current, ['Terjual', 'Produk'], [[130, 'Kopi'], [95, 'Teh']])

    const produkId = current.columns[0].id
    const terjualId = current.columns[1].id
    expect(merged.rows[0][produkId]).toBe('Kopi')
    expect(merged.rows[0][terjualId]).toBe(130)
    expect(merged.columns.map((column) => column.id).sort()).toEqual([produkId, terjualId].sort())
  })

  it('menambah kolom baru dengan id unik dan menghapus kolom yang hilang', async () => {
    const current = await baseDataset()
    const merged = mergeRefreshedDataset(current, ['Produk', 'Bonus'], [['Kopi', 5], ['Teh', 3]])

    expect(merged.columns).toHaveLength(2)
    const produkId = current.columns[0].id
    expect(merged.columns[0].id).toBe(produkId)
    const bonus = merged.columns[1]
    expect(bonus.originalName).toBe('Bonus')
    expect(bonus.id).not.toBe(produkId)
    expect(merged.rows[0][bonus.id]).toBe(5)
    expect(merged.columns.some((column) => column.originalName === 'Terjual')).toBe(false)
  })

  it('mengikuti tipe baru hanya untuk kolom bertipe unknown', async () => {
    const current = await baseDataset()
    current.columns[1].type = 'unknown'
    const merged = mergeRefreshedDataset(current, ['Produk', 'Terjual'], [['Kopi', 130]])
    expect(merged.columns[1].type).toBe('number')

    const locked = await baseDataset()
    locked.columns[1].type = 'text'
    const kept = mergeRefreshedDataset(locked, ['Produk', 'Terjual'], [['Kopi', 130]])
    expect(kept.columns[1].type).toBe('text')
  })

  it('menolak file tanpa baris data dan mempertahankan data lama', async () => {
    const current = await baseDataset()
    expect(() => mergeRefreshedDataset(current, ['Produk', 'Terjual'], [])).toThrow(ImportError)
  })

  it('memperbarui metadata file sumber dan waktu pembaruan', async () => {
    const current = await baseDataset()
    const merged = mergeRefreshedDataset(current, ['Produk', 'Terjual'], [['Kopi', 130]], {
      fileName: 'produk-baru.csv',
      fileType: 'csv',
      sheetName: 'Sheet1',
    })
    expect(merged.sourceFileName).toBe('produk-baru.csv')
    expect(new Date(merged.updatedAt).getTime()).toBeGreaterThanOrEqual(new Date(current.updatedAt).getTime())
  })
})

describe('selectRefreshCandidate', () => {
  it('memilih kandidat dengan judul yang cocok dengan sheet asal', async () => {
    const current = await baseDataset()
    const other = candidate({ id: 'c2', title: 'Ringkasan' })
    const match = candidate({ id: 'c1', title: 'Sheet1' })
    expect(selectRefreshCandidate([other, match], current)?.id).toBe('c1')
  })

  it('jatuh ke kandidat pertama bila tidak ada judul yang cocok', async () => {
    const current = await baseDataset()
    const other = candidate({ id: 'c2', title: 'Ringkasan' })
    expect(selectRefreshCandidate([other], current)?.id).toBe('c2')
    expect(selectRefreshCandidate([], current)).toBeNull()
  })
})