import { describe, expect, it } from 'vitest'
import { buildTableDataset } from '@/services/file-import.service'
import { buildAiSafeDatasetSummary } from '@/services/insight.service'
import { requestAiDashboardAdvice } from '@/services/ai-advisor.service'
import { buildDashboardFromPlan } from '@/services/ai-generate.service'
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
  it('keeps exact top categories for small categorical columns', async () => {
    const dataset = await miniDataset()
    const summary = await buildAiSafeDatasetSummary(dataset) as {
      columns: Array<{ topCategories?: Array<{ label: string; count: number }> }>
    }

    expect(summary.columns[0]?.topCategories?.[0]).toEqual({ label: 'Jakarta', count: 2 })
    expect(summary.columns[0]?.topCategories).toHaveLength(3)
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
      await expect(requestAiDashboardAdvice(dataset, dashboard, 'test-key')).rejects.toThrow('Kuota atau batas permintaan')
      expect(calls).toBe(1)
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})

describe('Gemini error classification', () => {
  it('retries only server-side transient statuses, not quota or credential failures', () => {
    expect(isRetryableGeminiStatus(503)).toBe(true)
    expect(isRetryableGeminiStatus(502)).toBe(true)
    expect(isRetryableGeminiStatus(429)).toBe(false)
    expect(isRetryableGeminiStatus(403)).toBe(false)
  })

  it('maps common API failures to actionable Indonesian messages', () => {
    expect(explainGeminiHttpError(403, 'Forbidden')).toContain('API key')
    expect(explainGeminiHttpError(429, 'RESOURCE_EXHAUSTED')).toContain('RPM, TPM, RPD')
    expect(explainGeminiHttpError(503, 'overloaded')).toContain('sedang sibuk')
  })
})
