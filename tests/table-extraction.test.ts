import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { createWorkerMock, getDocumentMock, workerMock, loadingTaskMock, pageMocks } = vi.hoisted(() => {
  const words = [
    { text: 'Region', confidence: 96, bbox: { x0: 10, y0: 10 } },
    { text: 'Sales', confidence: 95, bbox: { x0: 100, y0: 10 } },
    { text: 'Jakarta', confidence: 94, bbox: { x0: 10, y0: 30 } },
    { text: '120', confidence: 95, bbox: { x0: 100, y0: 30 } },
  ]
  const workerMock = {
    recognize: vi.fn(async () => ({
      data: { blocks: [{ paragraphs: [{ lines: [{ words }] }] }] },
    })),
    terminate: vi.fn(async () => undefined),
  }
  const pageMocks = Array.from({ length: 2 }, () => ({
    getTextContent: vi.fn(async () => ({ items: [] })),
    getViewport: vi.fn(() => ({ width: 200, height: 300 })),
    render: vi.fn(() => ({ promise: Promise.resolve() })),
    cleanup: vi.fn(() => true),
  }))
  const pdfMock = {
    numPages: 2,
    getPage: vi.fn(async (pageNumber: number) => pageMocks[pageNumber - 1]),
  }
  const loadingTaskMock = {
    promise: Promise.resolve(pdfMock),
    destroy: vi.fn(async () => undefined),
  }
  return {
    createWorkerMock: vi.fn(async () => workerMock),
    getDocumentMock: vi.fn(() => loadingTaskMock),
    workerMock,
    pdfMock,
    loadingTaskMock,
    pageMocks,
  }
})

vi.mock('tesseract.js', () => ({ createWorker: createWorkerMock }))
vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: {},
  getDocument: getDocumentMock,
}))

import { extractTableCandidates } from '@/services/table-extraction.service'

describe('PDF table OCR resources', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('document', {
      createElement: vi.fn(() => ({
        width: 0,
        height: 0,
        getContext: vi.fn(() => ({})),
      })),
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('reuses one worker for scanned pages and releases the PDF and page resources', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'scanned.pdf', { type: 'application/pdf' })

    const candidates = await extractTableCandidates(file, 'pdf')

    expect(candidates).toHaveLength(2)
    expect(candidates.map((candidate) => candidate.page)).toEqual([1, 2])
    expect(candidates[0]?.columns).toEqual(['Region', 'Sales'])
    expect(candidates[0]?.rows).toEqual([['Jakarta', '120']])
    expect(candidates.every((candidate) => candidate.warnings?.some((warning) => warning.includes('OCR digunakan')))).toBe(true)
    expect(createWorkerMock).toHaveBeenCalledTimes(1)
    const workerOptions = createWorkerMock.mock.calls[0]?.[2] as {
      workerPath: string
      corePath: string
      langPath: string
    } | undefined
    expect(workerOptions?.workerPath).toMatch(/(?:^|\/)tesseract\/worker\.min\.js$/)
    expect(workerOptions?.corePath).toMatch(/(?:^|\/)tesseract\/core$/)
    expect(workerOptions?.langPath).toMatch(/(?:^|\/)tesseract\/lang$/)
    expect(workerOptions?.workerPath).not.toMatch(/^https?:\/\//)
    expect(workerOptions?.corePath).not.toMatch(/^https?:\/\//)
    expect(workerOptions?.langPath).not.toMatch(/^https?:\/\//)
    expect(workerMock.recognize).toHaveBeenCalledTimes(2)
    expect(workerMock.terminate).toHaveBeenCalledTimes(1)
    expect(pageMocks.every((page) => page.cleanup.mock.calls.length === 1)).toBe(true)
    expect(loadingTaskMock.destroy).toHaveBeenCalledTimes(1)
  })
})
