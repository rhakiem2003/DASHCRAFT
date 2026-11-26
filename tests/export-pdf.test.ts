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

  it('contains the capture without stretching it to the A4 page ratio', async () => {
    const pdf = await createDashboardPdf(dataUrl, WIDTH, HEIGHT)
    const bytes = Buffer.from(pdf.output('arraybuffer'))
    const text = bytes.toString('latin1')

    expect(pdf.getNumberOfPages()).toBe(1)
    expect(text.match(/\\/Subtype \\/Image/g)).toHaveLength(1)
    const ctm = decodedStreams(bytes).match(/([\\d.]+) 0 0 ([\\d.]+) ([\\d.]+) ([\\d.]+) cm/)
    expect(ctm).not.toBeNull()
    const [, scaleX, scaleY, offsetX, offsetY] = ctm!
    expect(Number(scaleX)).toBeCloseTo(Number(scaleY), 1)
    expect(Number(offsetX)).toBeGreaterThan(100)
    expect(Number(offsetY)).toBeCloseTo(0, 1)
  })

  it('centers a square capture on portrait A4 without changing its proportions', async () => {
    const pdf = await createDashboardPdf(dataUrl, WIDTH, HEIGHT, 'mobile')
    const bytes = Buffer.from(pdf.output('arraybuffer'))
    const text = bytes.toString('latin1')
    const ctm = decodedStreams(bytes).match(/([\\d.]+) 0 0 ([\\d.]+) ([\\d.]+) ([\\d.]+) cm/)
    expect(ctm).not.toBeNull()
    const [, scaleX, scaleY, offsetX, offsetY] = ctm!
    expect(pdf.internal.pageSize.getWidth()).toBeLessThan(pdf.internal.pageSize.getHeight())
    expect(Number(scaleX)).toBeCloseTo(Number(scaleY), 1)
    expect(Number(offsetX)).toBeCloseTo(0, 1)
    expect(Number(offsetY)).toBeGreaterThan(100)
    expect(text).toContain('/Subtype /Image')
  })

  it('rejects an invalid capture size', async () => {
    await expect(createDashboardPdf(dataUrl, 0, HEIGHT)).rejects.toThrow(
      'Ukuran gambar dashboard tidak valid.',
    )
  })
})