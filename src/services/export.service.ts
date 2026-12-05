import type { jsPDF } from 'jspdf'
import type { DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import { toNumber } from '@/lib/value-utils'

export type ExportFormat = 'png' | 'pdf' | 'pptx' | 'csv' | 'xlsx' | 'xlsm' | 'excel-vba' | 'pbip'
export type PdfLayout = 'desktop' | 'mobile'

function pad2(value: number): string {
  return String(value).padStart(2, '0')
}

function formatLocalDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function formatCsvValue(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  if (value instanceof Date) return formatLocalDate(value)
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  return String(value)
}

function csvEscape(value: string, forceText = false): string {
  // Quoting alone does not stop spreadsheet formula execution.
  const formulaLike = /^[\s\uFEFF]*[=+\-@]/.test(value)
  const safeValue = formulaLike && (forceText || toNumber(value) === null) ? "'" + value : value
  if (/[",\n\r]/.test(safeValue)) {
    return '"' + safeValue.replace(/"/g, '""') + '"'
  }
  return safeValue
}

export function buildCsv(rows: DatasetRow[], columns: DatasetColumn[]): string {
  const header = columns.map((column) => csvEscape(column.displayName, true)).join(',')
  const body = rows.map((row) =>
    columns.map((column) => {
      const value = row[column.id]
      const isText = typeof value === 'string' && toNumber(value) === null
      return csvEscape(formatCsvValue(value), isText)
    }).join(','),
  )
  return '\uFEFF' + [header, ...body].join('\r\n') + '\r\n'
}

export function sanitizeFileName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\s*-\s*/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-. ]+|[-. ]+$/g, '')
  return cleaned || 'dashboard'
}

export function buildExportFileName(
  dashboardName: string,
  extension: ExportFormat,
  date = new Date(),
): string {
  const stamp = `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}`
  return `${sanitizeFileName(dashboardName)}-${stamp}.${extension}`
}

export function downloadCsv(csv: string, fileName: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

const SVG_COLOR_ATTRS = ['fill', 'stroke', 'stop-color', 'color', 'flood-color'] as const

/**
 * Chart marks reference theme colors as `var(--dashboard-chart-N, …)` in SVG
 * presentation attributes. When the node is serialized for capture those custom
 * properties are out of scope, so resolve each one to its computed value first
 * and restore the originals afterwards.
 */
function inlineResolvedThemeColors(root: HTMLElement): () => void {
  const restore: Array<() => void> = []
  const marks = root.querySelectorAll('path, rect, circle, line, polyline, polygon, ellipse, text, tspan, stop')
  for (const mark of Array.from(marks)) {
    for (const attr of SVG_COLOR_ATTRS) {
      const raw = mark.getAttribute(attr)
      if (!raw || !raw.includes('var(')) continue
      const resolved = window.getComputedStyle(mark).getPropertyValue(attr)
      if (!resolved) continue
      mark.setAttribute(attr, resolved)
      restore.push(() => mark.setAttribute(attr, raw))
    }
  }
  return () => {
    for (const undo of restore) undo()
  }
}

export async function captureNodeAsPng(node: HTMLElement): Promise<string> {
  const { toPng } = await import('html-to-image')
  const restoreColors = inlineResolvedThemeColors(node)
  try {
    const capture = toPng(node, {
      pixelRatio: 2,
      backgroundColor: '#f8fafc',
      cacheBust: true,
      skipFonts: true,
      filter: (child) =>
        !(child instanceof HTMLElement && child.dataset.exportExclude !== undefined),
    })
    // A stalled rasterizer must surface as an error, not an endless spinner.
    const guard = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Penangkapan dashboard melebihi batas waktu.')), 25000),
    )
    return await Promise.race([capture, guard])
  } finally {
    restoreColors()
  }
}

function downloadDataUrl(dataUrl: string, fileName: string): void {
  const link = document.createElement('a')
  link.href = dataUrl
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
}

function loadImageSize(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight })
    image.onerror = () => reject(new Error('Gambar dashboard gagal dimuat.'))
    image.src = src
  })
}

export async function createDashboardPdf(
  dataUrl: string,
  width: number,
  height: number,
  layout: PdfLayout = 'desktop',
): Promise<jsPDF> {
  const { jsPDF: JsPdf } = await import('jspdf')
  // Without compress, jsPDF embeds the capture as raw RGB — a 2194x2384 dashboard
  // becomes a 15 MB file instead of ~200 KB.
  const pdf = new JsPdf({ orientation: layout === 'mobile' ? 'portrait' : 'landscape', unit: 'mm', format: 'a4', compress: true })
  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()
  if (!(width > 0) || !(height > 0) || !Number.isFinite(width / height)) {
    throw new Error('Ukuran gambar dashboard tidak valid.')
  }
  // Keep the capture's aspect ratio. A stretched dashboard makes chart
  // geometry and text visibly distorted in the exported document.
  // Preserve aspect ratio and split a tall Freeform canvas across pages.
  // Landscape uses the full page width; portrait/mobile uses the portrait width.
  const fullWidthImageHeight = height * (pageWidth / width)
  const pagesAtFullWidth = fullWidthImageHeight / pageHeight

  // Compact and square dashboards should remain a single readable page.
  // Split only genuinely tall canvases; otherwise use contain scaling.
  if (pagesAtFullWidth <= 1.5) {
    const scale = Math.min(pageWidth / width, pageHeight / height)
    const imageWidth = width * scale
    const imageHeight = height * scale
    const x = (pageWidth - imageWidth) / 2
    const y = (pageHeight - imageHeight) / 2
    pdf.addImage(dataUrl, 'PNG', x, y, imageWidth, imageHeight)
  } else {
    const pageCount = Math.max(1, Math.ceil(pagesAtFullWidth))
    for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
      if (pageIndex > 0) pdf.addPage()
      pdf.addImage(
        dataUrl,
        'PNG',
        0,
        -pageIndex * pageHeight,
        pageWidth,
        fullWidthImageHeight,
        'dashcraft-dashboard-capture',
        'FAST',
      )
    }
  }

  return pdf
}

export async function downloadPdfFromImage(
  dataUrl: string,
  fileName: string,
  layout: PdfLayout = 'desktop',
): Promise<void> {
  const { width, height } = await loadImageSize(dataUrl)
  const pdf = await createDashboardPdf(dataUrl, width, height, layout)
  pdf.save(fileName)
}

export function downloadPngDataUrl(dataUrl: string, fileName: string): void {
  downloadDataUrl(dataUrl, fileName)
}

export async function waitForVisuals(): Promise<void> {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  await new Promise((resolve) => setTimeout(resolve, 300))
}
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
