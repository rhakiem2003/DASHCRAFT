import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { inflateSync } from 'node:zlib'
import { beforeAll, describe, expect, it } from 'vitest'
import { createDashboardPdf } from '@/services/export.service'

const PNG_PATH = path.resolve(import.meta.dirname, 'fixtures/dashboard-capture.png')
const WIDTH = 96
const HEIGHT = 96

let dataUrl: string

function decodedStreams(bytes: Buffer): string {
  const text = bytes.toString('latin1')
  let out = ''
  let idx = 0
  for (;;) {
    const start = text.indexOf('stream', idx)
    if (start === -1) break
    let dataStart = start + 6
    if (text[dataStart] === '\r') dataStart += 1
    if (text[dataStart] === '\n') dataStart += 1
    const end = text.indexOf('endstream', dataStart)
    if (end === -1) break
    const chunk = Buffer.from(text.slice(dataStart, end), 'latin1')
    try {
      out += inflateSync(chunk).toString('latin1')
    } catch {
      out += chunk.toString('latin1')
    }
    idx = end + 9
  }
  return out
}

beforeAll(async () => {
  const buffer = await readFile(PNG_PATH)
  dataUrl = 'data:image/png;base64,' + buffer.toString('base64')
})

describe('PDF export', () => {
  it('compresses the embedded capture instead of storing raw pixels', async () => {
    const pdf = await createDashboardPdf(dataUrl, WIDTH, HEIGHT)
    const bytes = Buffer.from(pdf.output('arraybuffer'))
    const text = bytes.toString('latin1')

    const imageStart = text.indexOf('/Subtype /Image')
    const imageDict = text.slice(imageStart, text.indexOf('stream', imageStart))
    expect(imageStart).toBeGreaterThan(-1)
    expect(imageDict).toContain('/Filter /FlateDecode')
    expect(bytes.length).toBeLessThan(WIDTH * HEIGHT * 3)
  })

  it('preserves the image aspect ratio and paginates a tall dashboard across A4 pages', async () => {
    const pdf = await createDashboardPdf(dataUrl, WIDTH, HEIGHT * 6)
    const bytes = Buffer.from(pdf.output('arraybuffer'))
    const text = bytes.toString('latin1')
    const streams = decodedStreams(bytes)
    // jsPDF is configured with unit='mm'; the PDF content stream is emitted in points.
    const pageWidthMm = 297
    const pageHeightMm = 210
    const expectedImageHeightMm = pageWidthMm * (HEIGHT * 6 / WIDTH)
    const expectedPages = Math.ceil(expectedImageHeightMm / pageHeightMm)
    const pointsPerMm = 72 / 25.4

    expect(pdf.getNumberOfPages()).toBe(expectedPages)
    // The same compressed PNG is reused on every page.
    expect(text.match(/\/Subtype \/Image/g)).toHaveLength(1)
    expect((streams.match(/\/I\d+ Do/g) ?? [])).toHaveLength(expectedPages)
    const firstCtm = streams.match(/(-?[\d.]+) 0 0 (-?[\d.]+) (-?[\d.]+) (-?[\d.]+) cm/)
    expect(firstCtm).not.toBeNull()
    const [, scaleX, scaleY] = firstCtm!
    expect(Number(scaleX)).toBeCloseTo(pageWidthMm * pointsPerMm, 0)
    expect(Number(scaleY)).toBeCloseTo(expectedImageHeightMm * pointsPerMm, 0)
  })

  it('uses the requested page orientation for portrait/mobile captures', async () => {
    const pdf = await createDashboardPdf(dataUrl, WIDTH, HEIGHT, 'mobile')
    expect(pdf.internal.pageSize.getWidth()).toBeCloseTo(210, 0)
    expect(pdf.internal.pageSize.getHeight()).toBeCloseTo(297, 0)
  })

  it('rejects an invalid capture size', async () => {
    await expect(createDashboardPdf(dataUrl, 0, HEIGHT)).rejects.toThrow(
      'Ukuran gambar dashboard tidak valid.',
    )
  })
})