import { describe, expect, it } from 'vitest'
import { parseWorkbook, readSheetRows, type SheetLimits } from '@/services/file-import.service'

function csvFile(dataRows: number, columns: number): File {
  const header = Array.from({ length: columns }, (_, index) => `K${index + 1}`).join(',')
  const body = Array.from({ length: dataRows }, (_, row) =>
    Array.from({ length: columns }, (_, column) => `${row}-${column}`).join(','),
  )
  return new File([[header, ...body].join('\n')], 'uji.csv', { type: 'text/csv' })
}

async function read(file: File, limits: SheetLimits) {
  const workbook = await parseWorkbook(file, undefined, limits)
  return readSheetRows(workbook, workbook.SheetNames[0], limits)
}

describe('batas ukuran worksheet', () => {
  const limits: SheetLimits = { rows: 5, columns: 3, cells: 15 }

  it('menerima worksheet tepat di batas', async () => {
    const rows = await read(csvFile(4, 3), limits)
    expect(rows).toHaveLength(5)
  })

  it('menolak worksheet dengan terlalu banyak baris', async () => {
    await expect(read(csvFile(10, 3), limits)).rejects.toMatchObject({ code: 'file-too-large' })
  })

  it('menolak worksheet dengan terlalu banyak kolom', async () => {
    await expect(read(csvFile(2, 4), limits)).rejects.toMatchObject({ code: 'file-too-large' })
  })

  it('menolak worksheet dengan terlalu banyak sel', async () => {
    const cellLimits: SheetLimits = { rows: 10, columns: 10, cells: 20 }
    await expect(read(csvFile(5, 5), cellLimits)).rejects.toMatchObject({ code: 'file-too-large' })
  })
})
