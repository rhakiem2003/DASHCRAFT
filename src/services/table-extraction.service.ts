import type { WorkBook } from 'xlsx'
import type { SourceFileType } from '@/domain/dataset.types'
import { ImportError, parseWorkbook, readSheetRows } from './file-import.service'

/** A reviewable table found inside an uploaded file. Values remain typed where the source allows it. */
export type TableCandidate = {
  id: string
  title: string
  source: 'pdf' | 'image' | 'spreadsheet' | 'json'
  columns: string[]
  rows: unknown[][]
  confidence: number
  page?: number
  warnings?: string[]
}

const isEmpty = (value: unknown) => value === null || value === undefined || String(value).trim() === ''
const text = (value: unknown) => value instanceof Date ? value.toLocaleDateString() : String(value ?? '').trim()
const MAX_PDF_PAGES = 100
const MAX_OCR_PAGES = 15

function tableCandidate(
  matrix: unknown[][],
  source: TableCandidate['source'],
  title: string,
  id: string,
  page?: number,
  extractionConfidence?: number,
): TableCandidate | null {
  const trimmed = matrix.map((row) => [...row])
  while (trimmed.length && trimmed[trimmed.length - 1].every(isEmpty)) trimmed.pop()
  let width = Math.max(0, ...trimmed.map((row) => row.length))
  while (width > 0 && trimmed.every((row) => isEmpty(row[width - 1]))) width -= 1
  if (trimmed.length < 2 || width < 2) return null

  const rows = trimmed.map((row) => Array.from({ length: width }, (_, col) => row[col] ?? null))
  const scanCount = Math.min(rows.length - 1, 12)
  let headerIndex = 0
  let bestScore = Number.NEGATIVE_INFINITY
  for (let index = 0; index < scanCount; index += 1) {
    const row = rows[index]
    const nextRows = rows.slice(index + 1, Math.min(rows.length, index + 7))
    const filled = row.filter((cell) => !isEmpty(cell)).length
    const unique = new Set(row.filter((cell) => !isEmpty(cell)).map((cell) => text(cell).toLowerCase())).size
    const nextWidth = nextRows.length
      ? nextRows.reduce((sum, next) => sum + next.filter((cell) => !isEmpty(cell)).length, 0) / nextRows.length
      : 0
    const headerWords = row.filter((cell) => typeof cell === 'string' && /[a-z]/i.test(cell)).length
    const score = filled * 2 + unique * 1.5 + headerWords * 0.7 + Math.min(nextWidth, width) - (index === 0 ? 0 : 1)
    if (filled >= 2 && score > bestScore) {
      headerIndex = index
      bestScore = score
    }
  }

  const header = rows[headerIndex]
  const columns = header.map((value, index) => text(value) || `Column ${index + 1}`)
  if (new Set(columns.map((column) => column.toLowerCase())).size < 2) return null
  const warnings: string[] = []
  if (headerIndex > 0) warnings.push(`${headerIndex} baris judul/kosong di awal dikecualikan.`)
  if (extractionConfidence !== undefined) warnings.push('OCR digunakan; periksa kembali label dan angka hasil pengenalan sebelum melanjutkan.')

  let dataRows = rows.slice(headerIndex + 1).filter((row) => row.some((cell) => !isEmpty(cell)))
  while (dataRows.length) {
    const last = dataRows[dataRows.length - 1]
    const label = last.map(text).join(' ').toLowerCase()
    if (/\b(grand\s+total|sub\s*total|total)\b/.test(label)) {
      dataRows = dataRows.slice(0, -1)
      warnings.push('Baris total di akhir dikecualikan dari data yang terdeteksi.')
    } else break
  }
  if (!dataRows.length) return null

  const density = rows.slice(headerIndex).reduce((sum, row) => sum + row.filter((cell) => !isEmpty(cell)).length, 0) /
    Math.max(1, (rows.length - headerIndex) * width)
  const structureConfidence = Math.max(0.35, Math.min(0.99, 0.5 + density * 0.25 + Math.min(dataRows.length, 20) / 100))
  const confidence = extractionConfidence === undefined
    ? structureConfidence
    : Math.max(0.1, Math.min(0.99, structureConfidence * 0.4 + extractionConfidence * 0.6))
  return { id, title, source, columns, rows: dataRows, confidence, page, warnings }
}

function splitSpreadsheetRegions(raw: unknown[][], prefix: string, sheetName: string): TableCandidate[] {
  const width = Math.max(0, ...raw.map((row) => row.length))
  const bands: Array<[number, number]> = []
  let start: number | null = null
  for (let col = 0; col < width; col += 1) {
    const occupied = raw.some((row) => !isEmpty(row[col]))
    if (occupied && start === null) start = col
    if (!occupied && start !== null) {
      bands.push([start, col])
      start = null
    }
  }
  if (start !== null) bands.push([start, width])

  const candidates: TableCandidate[] = []
  for (const [left, right] of bands) {
    let region: unknown[][] = []
    const regions: unknown[][][] = []
    for (const sourceRow of raw) {
      const row = sourceRow.slice(left, right)
      if (row.every(isEmpty)) {
        if (region.length) regions.push(region)
        region = []
      } else region.push(row)
    }
    if (region.length) regions.push(region)
    for (const table of regions) {
      const index = candidates.length + 1
      const candidate = tableCandidate(table, 'spreadsheet', `${sheetName} - table ${index}`, `${prefix}-${index}`)
      if (candidate) candidates.push(candidate)
    }
  }
  return candidates
}

function jsonMatrices(value: unknown, path: string, output: TableCandidate[]) {
  if (Array.isArray(value)) {
    if (value.length >= 1 && value.every((item) => Array.isArray(item) || (typeof item === 'object' && item !== null))) {
      let matrix: unknown[][]
      if (value.every(Array.isArray)) matrix = value as unknown[][]
      else {
        const records = value.filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null && !Array.isArray(item))
        const flattenRecord = (record: Record<string, unknown>) => Object.fromEntries(Object.entries(record).flatMap(([key, cell]) => {
          if (Array.isArray(cell)) return [[key, cell.map((item) => text(item)).join(', ')]]
          if (typeof cell === 'object' && cell !== null && !(cell instanceof Date)) {
            return Object.entries(cell).map(([nestedKey, nestedValue]) => [`${key}.${nestedKey}`, nestedValue])
          }
          return [[key, cell]]
        }))
        const flattened = records.map(flattenRecord)
        const keys = [...new Set(flattened.flatMap((record) => Object.keys(record)))]
        matrix = [keys, ...flattened.map((record) => keys.map((key) => record[key] ?? null))]
      }
      const candidate = tableCandidate(matrix, 'json', path || 'data', `json-${output.length + 1}`)
      if (candidate) output.push(candidate)
    }
    value.forEach((item, index) => jsonMatrices(item, `${path}[${index}]`, output))
  } else if (typeof value === 'object' && value !== null) {
    Object.entries(value).forEach(([key, item]) => jsonMatrices(item, path ? `${path}.${key}` : key, output))
  }
}

async function extractSpreadsheet(file: File, password?: string): Promise<TableCandidate[]> {
  const workbook: WorkBook = await parseWorkbook(file, password)
  const candidates: TableCandidate[] = []
  let oversize: ImportError | null = null
  for (const sheetName of workbook.SheetNames) {
    let raw: unknown[][]
    try {
      raw = await readSheetRows(workbook, sheetName)
    } catch (error) {
      // Satu worksheet yang terlalu besar tidak boleh menghalangi worksheet lain.
      if (error instanceof ImportError && error.code === 'file-too-large') {
        oversize ??= error
        continue
      }
      throw error
    }
    candidates.push(...splitSpreadsheetRegions(raw, `sheet-${workbook.SheetNames.indexOf(sheetName)}`, sheetName))
  }
  if (candidates.length === 0 && oversize) throw oversize
  return candidates
}

function groupWordsIntoRows(words: Array<{ text: string; x: number; y: number }>, tolerance = 5): unknown[][] {
  const lines: Array<{ y: number; words: typeof words }> = []
  for (const word of [...words].sort((a, b) => a.y - b.y || a.x - b.x)) {
    let line = lines.find((item) => Math.abs(item.y - word.y) <= tolerance)
    if (!line) lines.push((line = { y: word.y, words: [] }))
    line.words.push(word)
  }
  return lines.sort((a, b) => a.y - b.y).map((line) => {
    const cells: string[] = []
    let lastX: number | null = null
    for (const word of line.words.sort((a, b) => a.x - b.x)) {
      if (lastX === null || word.x - lastX >= 36) cells.push(word.text)
      else cells[cells.length - 1] = `${cells.at(-1) ?? ''} ${word.text}`.trim()
      lastX = word.x
    }
    return cells
  })
}

async function loadPdfJs() {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
  return pdfjs
}

async function createOcrWorker() {
  const { createWorker } = await import('tesseract.js')
  const baseUrl = import.meta.env.BASE_URL
  return createWorker('eng', undefined, {
    workerPath: `${baseUrl}tesseract/worker.min.js`,
    corePath: `${baseUrl}tesseract/core`,
    langPath: `${baseUrl}tesseract/lang`,
  })
}

type OcrWorker = Awaited<ReturnType<typeof createOcrWorker>>

async function ocrCanvas(
  canvas: HTMLCanvasElement,
  reusableWorker?: OcrWorker,
): Promise<{ rows: unknown[][]; confidence: number }> {
  const worker = reusableWorker ?? await createOcrWorker()
  try {
    const result = await worker.recognize(canvas)
    const words = (result.data.blocks ?? []).flatMap((block) =>
      block.paragraphs.flatMap((paragraph) => paragraph.lines.flatMap((line) => line.words)),
    ).filter((word) => word.text.trim())
    const confidence = words.length
      ? words.reduce((total, word) => total + word.confidence, 0) / words.length / 100
      : 0.1
    const positionedWords = words.map((word) => ({
      text: word.text.trim(), x: word.bbox.x0, y: word.bbox.y0,
    }))
    return { rows: groupWordsIntoRows(positionedWords, 12), confidence }
  } finally {
    if (!reusableWorker) await worker.terminate()
  }
}

async function extractPdf(file: File, password?: string): Promise<TableCandidate[]> {
  const pdfjs = await loadPdfJs()
  const loadingTask = pdfjs.getDocument({ data: await file.arrayBuffer(), password })
  let pdf
  try {
    pdf = await loadingTask.promise
  } catch (error) {
    await loadingTask.destroy().catch(() => undefined)
    if (error instanceof Error && error.name === 'PasswordException') {
      const code = (error as Error & { code?: number }).code
      if (code === 2) {
        throw new ImportError('wrong-password', 'Password salah. Periksa lagi password file PDF ini.')
      }
      throw new ImportError('password-required', 'File PDF ini dilindungi password. Masukkan password untuk membuka datanya.')
    }
    throw error
  }

  const candidates: TableCandidate[] = []
  let ocrWorker: OcrWorker | null = null
  try {
    if (pdf.numPages > MAX_PDF_PAGES) {
      throw new ImportError('file-too-large', `PDF memiliki ${pdf.numPages} halaman; batasnya ${MAX_PDF_PAGES} halaman. Pecah PDF menjadi bagian yang lebih kecil.`)
    }
    let ocrPages = 0
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber)
      let canvas: HTMLCanvasElement | null = null
      try {
        const content = await page.getTextContent()
        const words = content.items.flatMap((item) => {
          if (!('str' in item) || !item.str.trim()) return []
          const transform = item.transform
          return [{ text: item.str.trim(), x: transform[4], y: -transform[5] }]
        })
        let matrix = groupWordsIntoRows(words)
        let candidate = tableCandidate(matrix, 'pdf', `Page ${pageNumber} table`, `pdf-${pageNumber}`, pageNumber)
        if (!candidate) {
          ocrPages += 1
          if (ocrPages > MAX_OCR_PAGES) {
            throw new ImportError('file-too-large', `PDF hasil scan ini membutuhkan OCR di lebih dari ${MAX_OCR_PAGES} halaman. Pecah PDF menjadi bagian yang lebih kecil.`)
          }
          const viewport = page.getViewport({ scale: 1.7 })
          canvas = document.createElement('canvas')
          canvas.width = Math.ceil(viewport.width)
          canvas.height = Math.ceil(viewport.height)
          const context = canvas.getContext('2d')
          if (!context) continue
          await page.render({ canvas, canvasContext: context, viewport }).promise
          // Reuse one OCR worker across scanned pages instead of loading the
          // English language data again for each page.
          ocrWorker ??= await createOcrWorker()
          const ocr = await ocrCanvas(canvas, ocrWorker)
          matrix = ocr.rows
          candidate = tableCandidate(matrix, 'pdf', `Page ${pageNumber} scanned table`, `pdf-ocr-${pageNumber}`, pageNumber, ocr.confidence)
        }
        if (candidate) candidates.push(candidate)
      } finally {
        if (canvas) {
          canvas.width = 0
          canvas.height = 0
        }
        page.cleanup()
      }
    }
    return candidates
  } finally {
    try {
      await ocrWorker?.terminate()
    } finally {
      // PDF.js exposes destroy() on the loading task, not PDFDocumentProxy.
      await loadingTask.destroy()
    }
  }
}
async function extractImage(file: File): Promise<TableCandidate[]> {
  const bitmap = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Gambar tidak dapat disiapkan untuk deteksi tabel.')
  context.drawImage(bitmap, 0, 0)
  bitmap.close()
  const ocr = await ocrCanvas(canvas)
  const candidate = tableCandidate(ocr.rows, 'image', 'Detected table in image', 'image-1', undefined, ocr.confidence)
  return candidate ? [candidate] : []
}

export async function extractTableCandidates(file: File, type: SourceFileType, password?: string): Promise<TableCandidate[]> {
  let candidates: TableCandidate[]
  if (type === 'xlsx' || type === 'xls' || type === 'csv') candidates = await extractSpreadsheet(file, password)
  else if (type === 'pdf') candidates = await extractPdf(file, password)
  else if (type === 'image') candidates = await extractImage(file)
  else {
    let json: unknown
    try { json = JSON.parse(await file.text()) } catch { throw new ImportError('corrupted-file', 'File JSON tidak valid.') }
    if (typeof json === 'object' && json !== null && !Array.isArray(json) &&
      ('distribution' in json || 'recordSet' in json) && '@context' in json) {
      throw new ImportError('no-rows', 'JSON ini berisi metadata dataset, bukan tabel data.')
    }
    candidates = []
    jsonMatrices(json, '', candidates)
    if (candidates.length === 0 && typeof json === 'object' && json !== null && !Array.isArray(json)) {
      const flat = Object.fromEntries(Object.entries(json).flatMap(([key, value]) => {
        if (Array.isArray(value)) return [[key, value.map((item) => text(item)).join(', ')]]
        if (typeof value === 'object' && value !== null && !(value instanceof Date)) {
          return Object.entries(value).map(([nestedKey, nestedValue]) => [`${key}.${nestedKey}`, nestedValue])
        }
        return [[key, value]]
      }))
      const fields = Object.entries(flat).filter(([, value]) => !isEmpty(value))
      if (fields.length >= 2) {
        const singleRecord = tableCandidate([
          fields.map(([key]) => key),
          fields.map(([, value]) => value),
        ], 'json', 'data', 'json-object')
        if (singleRecord) candidates.push(singleRecord)
      }
    }
  }
  if (!candidates.length) {
    throw new ImportError('no-rows', 'Tidak ada tabel yang terdeteksi. Coba gambar/PDF yang lebih jelas atau file dengan header kolom dan baris data.')
  }
  return candidates
}
