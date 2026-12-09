import { describe, expect, it, vi } from 'vitest'
import { buildTableDataset } from '@/services/file-import.service'
import { buildAiSafeDatasetSummary } from '@/services/insight.service'
import { requestAiDashboardAdvice } from '@/services/ai-advisor.service'
import { buildDashboardFromPlan, generateDashboardPlan } from '@/services/ai-generate.service'
import { explainGeminiHttpError, isRetryableGeminiStatus } from '@/services/gemini-api.service'

async function miniDataset() {
  return buildTableDataset({
    fileName: 'penjualan.csv',
    fileType: 'csv',
    tableTitle: 'Sheet1',
    columns: ['Kota', 'Pendapatan'],
    rows: [
      ['Jakarta', 100],
      ['Bandung', 150],
      ['Jakarta', 80],
      ['Surabaya', 200],
    ],
  })
}

function dashboardFor(dataset: Awaited<ReturnType<typeof miniDataset>>) {
  return buildDashboardFromPlan({
    name: 'Ringkasan penjualan',
    widgets: [{
      kind: 'kpi',
      title: 'Total pendapatan',
      metric: 'sum',
      fieldId: 'col_1',
      numberFormat: 'default',
    }],
  }, dataset).dashboard
}

function successResponse(): Response {
  return new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text: 'Pendapatan tertinggi berasal dari Surabaya.' }] } }],
  }), { status: 200 })
}

describe('AI dataset summary performance', () => {
  it('keeps only categories meeting the three-record minimum', async () => {
    const dataset = await buildTableDataset({
      fileName: 'penjualan.csv',
      fileType: 'csv',
      tableTitle: 'Sheet1',
      columns: ['Kota', 'Pendapatan'],
      rows: [
        ['Jakarta', 100],
        ['Bandung', 150],
        ['Jakarta', 80],
        ['Jakarta', 90],
        ['Surabaya', 200],
      ],
    })
    const summary = await buildAiSafeDatasetSummary(dataset) as {
      columns: Array<{ topCategories?: Array<{ label: string; count: number }> }>
    }

    expect(summary.columns[0]?.topCategories).toEqual([{ label: 'Jakarta', count: 3 }])
  })

  it('stops category collection if the profiler distinct-count estimate is stale', async () => {
    const rows = Array.from({ length: 120 }, (_, index) => ['Pelanggan ' + index, index + 1])
    const dataset = await buildTableDataset({
      fileName: 'pelanggan.csv',
      fileType: 'csv',
      tableTitle: 'Sheet1',
      columns: ['Nama pelanggan', 'Pendapatan'],
      rows,
    })
    dataset.columns[0]!.distinctCount = 2
    const summary = await buildAiSafeDatasetSummary(dataset) as {
      columns: Array<{ topCategories?: Array<{ label: string; count: number }> }>
    }
    expect(summary.columns[0]?.topCategories).toBeUndefined()
  })

  it('allows cancellation between processing chunks', async () => {
    const rows = Array.from({ length: 12_000 }, (_, index) => ['Pelanggan ' + index, index + 1])
    const dataset = await buildTableDataset({
      fileName: 'pelanggan.csv',
      fileType: 'csv',
      tableTitle: 'Sheet1',
      columns: ['Nama pelanggan', 'Pendapatan'],
      rows,
    })
    const controller = new AbortController()
    const promise = buildAiSafeDatasetSummary(dataset, controller.signal)
    setTimeout(() => controller.abort(), 0)
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('does not enumerate high-cardinality values into the AI prompt', async () => {
    const rows = Array.from({ length: 120 }, (_, index) => ['Pelanggan ' + index, index + 1])
    const dataset = await buildTableDataset({
      fileName: 'pelanggan.csv',
      fileType: 'csv',
      tableTitle: 'Sheet1',
      columns: ['Nama pelanggan', 'Pendapatan'],
      rows,
    })
    const summary = await buildAiSafeDatasetSummary(dataset) as {
      columns: Array<{
        distinctCount: number
        topCategories?: Array<{ label: string; count: number }>
        numeric?: { sum: number }
      }>
    }

    expect(summary.columns[0]?.distinctCount).toBeGreaterThan(64)
    expect(summary.columns[0]?.topCategories).toBeUndefined()
    expect(summary.columns[1]?.numeric?.sum).toBe(7260)
  })
})

describe('AI advisor request reliability', () => {
  it('uses the lightweight model and a bounded output budget', async () => {
    const dataset = await miniDataset()
    const dashboard = dashboardFor(dataset)
    const originalFetch = globalThis.fetch
    let requestUrl = ''
    let requestBody: Record<string, unknown> = {}

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      requestUrl = String(input)
      requestBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
      return successResponse()
    }) as typeof fetch

    try {
      const advice = await requestAiDashboardAdvice(dataset, dashboard, 'test-key')
      expect(advice).toContain('Surabaya')
      expect(requestUrl).toContain('gemini-3.5-flash-lite')
      const generationConfig = requestBody.generationConfig as Record<string, unknown>
      expect(generationConfig.maxOutputTokens).toBe(900)
      expect(generationConfig.thinkingConfig).toBeUndefined()
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('does not send user-authored textbox notes or container labels to Gemini', async () => {
    const dataset = await miniDataset()
    const dashboard = dashboardFor(dataset)
    const sensitiveNote = 'PRIVATE_INTERNAL_NOTE_DO_NOT_SEND_9384'
    const sensitiveLabel = 'PRIVATE_CONTAINER_LABEL_DO_NOT_SEND_2817'
    dashboard.widgets.push(
      { id: 'private-note', kind: 'textbox', title: 'Catatan internal', content: sensitiveNote, visible: true, order: 2 },
      { id: 'private-container', kind: 'container', title: 'Area internal', label: sensitiveLabel, visible: true, order: 3 },
    )
    const originalFetch = globalThis.fetch
    let requestBody = ''

    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      requestBody = String(init?.body ?? '')
      return successResponse()
    }) as typeof fetch

    try {
      await requestAiDashboardAdvice(dataset, dashboard, 'test-key')
      expect(requestBody).not.toContain(sensitiveNote)
      expect(requestBody).not.toContain(sensitiveLabel)
      expect(requestBody).toContain('hasUserNotes')
    } finally {
      globalThis.fetch = originalFetch
    }
  })
  it('retries one temporary 503 before succeeding', async () => {
    const dataset = await miniDataset()
    const dashboard = dashboardFor(dataset)
    const originalFetch = globalThis.fetch
    let calls = 0

    globalThis.fetch = (async () => {
      calls += 1
      return calls === 1
        ? new Response(JSON.stringify({ error: { message: 'Temporarily unavailable' } }), { status: 503 })
        : successResponse()
    }) as typeof fetch

    try {
      await expect(requestAiDashboardAdvice(dataset, dashboard, 'test-key')).resolves.toContain('Surabaya')
      expect(calls).toBe(2)
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('retries one short-lived 429 rate-limit response', async () => {
    const dataset = await miniDataset()
    const dashboard = dashboardFor(dataset)
    const originalFetch = globalThis.fetch
    let calls = 0

    globalThis.fetch = (async () => {
      calls += 1
      return calls === 1
        ? new Response(JSON.stringify({ error: { message: 'rate_limit_exceeded: requests per minute' } }), { status: 429 })
        : successResponse()
    }) as typeof fetch

    try {
      await expect(requestAiDashboardAdvice(dataset, dashboard, 'test-key')).resolves.toContain('Surabaya')
      expect(calls).toBe(2)
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('does not retry a 429 quota error and shows an actionable message', async () => {
    const dataset = await miniDataset()
    const dashboard = dashboardFor(dataset)
    const originalFetch = globalThis.fetch
    let calls = 0

    globalThis.fetch = (async () => {
      calls += 1
      return new Response(JSON.stringify({ error: { message: 'RESOURCE_EXHAUSTED' } }), { status: 429 })
    }) as typeof fetch

    try {
      await expect(requestAiDashboardAdvice(dataset, dashboard, 'test-key')).rejects.toThrow('Kuota atau batas pemakaian Gemini habis')
      expect(calls).toBe(1)
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('gives the Gemini network request a 120-second deadline', async () => {
    const dataset = await miniDataset()
    const dashboard = dashboardFor(dataset)
    const originalFetch = globalThis.fetch
    let requestSignal: AbortSignal | undefined
    const abortError = () => new DOMException('The operation was aborted.', 'AbortError')

    vi.useFakeTimers()
    globalThis.fetch = ((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      requestSignal = init?.signal ?? undefined
      requestSignal?.addEventListener('abort', () => reject(abortError()), { once: true })
    })) as typeof fetch

    try {
      const request = requestAiDashboardAdvice(dataset, dashboard, 'test-key')
      const rejected = expect(request).rejects.toThrow('insight dalam 120 detik')
      await vi.advanceTimersByTimeAsync(0)
      expect(requestSignal?.aborted).toBe(false)
      await vi.advanceTimersByTimeAsync(119_999)
      expect(requestSignal?.aborted).toBe(false)
      await vi.advanceTimersByTimeAsync(1)
      await rejected
      expect(requestSignal?.aborted).toBe(true)
    } finally {
      vi.useRealTimers()
      globalThis.fetch = originalFetch
    }
  })
})

describe('AI dashboard generation transient failures', () => {
  it('retries one temporary 503 before completing the streamed plan', async () => {
    const dataset = await miniDataset()
    const originalFetch = globalThis.fetch
    const plan = {
      name: 'Rancangan pulih',
      widgets: [{
        kind: 'kpi',
        title: 'Total',
        metric: 'sum',
        fieldId: 'col_1',
        numberFormat: 'default',
      }],
    }
    let calls = 0
    const encoder = new TextEncoder()
    globalThis.fetch = (async () => {
      calls += 1
      if (calls === 1) {
        return new Response(JSON.stringify({ error: { message: 'Temporarily unavailable' } }), { status: 503 })
      }
      return new Response(new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode('data: ' + JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(plan) }] } }],
          }) + '\n\n'))
          controller.close()
        },
      }), { status: 200 })
    }) as typeof fetch

    try {
      await expect(generateDashboardPlan({
        dataset,
        apiKey: 'test-key',
        description: 'Dashboard penjualan',
      })).resolves.toMatchObject({ name: 'Rancangan pulih' })
      expect(calls).toBe(2)
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})

describe('Gemini error classification', () => {
  it('retries only server-side transient statuses, not quota or credential failures', () => {
    expect(isRetryableGeminiStatus(503)).toBe(true)
    expect(isRetryableGeminiStatus(502)).toBe(true)
    expect(isRetryableGeminiStatus(429, 'rate_limit_exceeded: requests per minute')).toBe(true)
    expect(isRetryableGeminiStatus(429, 'quota_exceeded: daily quota')).toBe(false)
    expect(isRetryableGeminiStatus(403)).toBe(false)
  })

  it('maps common API failures to actionable Indonesian messages', () => {
    expect(explainGeminiHttpError(403, 'Forbidden')).toContain('API key')
    expect(explainGeminiHttpError(429, 'RESOURCE_EXHAUSTED')).toContain('RPD, saldo')
    expect(explainGeminiHttpError(503, 'overloaded')).toContain('sedang sibuk')
  })
})
