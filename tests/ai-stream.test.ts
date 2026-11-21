import { describe, expect, it } from 'vitest'
import { buildTableDataset } from '@/services/file-import.service'
import { requestAiDashboardAdvice } from '@/services/ai-advisor.service'
import {
  buildDashboardFromPlan,
  countPlanWidgets,
  extractChunkText,
  generateDashboardPlan,
  parseSseEvents,
} from '@/services/ai-generate.service'

function sseEvent(text: string): string {
  return `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`
}

describe('parseSseEvents', () => {
  it('memisahkan event lengkap dari sisa yang belum selesai', () => {
    const buffer = `${sseEvent('a')}${sseEvent('b')}data: {"partial":`
    const { events, rest } = parseSseEvents(buffer)
    expect(events).toHaveLength(2)
    expect(rest).toBe('data: {"partial":')
  })

  it('mengembalikan buffer kosong bila belum ada event lengkap', () => {
    const { events, rest } = parseSseEvents('data: {"a":1}')
    expect(events).toHaveLength(0)
    expect(rest).toBe('data: {"a":1}')
  })

  it('mengabaikan potongan kosong', () => {
    const { events } = parseSseEvents(`\n\n${sseEvent('a')}\n\n`)
    expect(events).toHaveLength(1)
  })
})

describe('extractChunkText', () => {
  it('menggabungkan teks dari beberapa part', () => {
    const event = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'hal' }, { text: 'o' }] } }] })}`
    expect(extractChunkText(event)).toBe('halo')
  })

  it('mengabaikan baris non-data, [DONE], dan JSON rusak', () => {
    const event = `: keep-alive\nevent: message\ndata: [DONE]\ndata: {rusak\ndata: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] })}`
    expect(extractChunkText(event)).toBe('ok')
  })

  it('melempar pesan error dari payload API', () => {
    const event = `data: ${JSON.stringify({ error: { message: 'API key not valid.' } })}`
    expect(() => extractChunkText(event)).toThrow('API key not valid.')
  })

  it('menandai rancangan terpotong (MAX_TOKENS) dengan pesan yang jelas', () => {
    const event = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"name":' }] }, finishReason: 'MAX_TOKENS' }] })}`
    expect(() => extractChunkText(event)).toThrow('terpotong')
  })

  it('menghasilkan string kosong untuk event tanpa kandidat', () => {
    expect(extractChunkText('data: {}')).toBe('')
  })
})

describe('countPlanWidgets', () => {
  it('menghitung kemunculan kind dengan spasi bervariasi', () => {
    expect(countPlanWidgets('{"kind":"kpi"} {"kind" : "chart"}')).toBe(2)
    expect(countPlanWidgets('belum ada widget')).toBe(0)
  })
})

describe('alur streaming lengkap', () => {
  it('merakit rencana dari potongan SSE lalu membangun dashboard', async () => {
    const dataset = await buildTableDataset({
      fileName: 'produk.csv',
      fileType: 'csv',
      tableTitle: 'Sheet1',
      columns: ['Produk', 'Terjual'],
      rows: [['Kopi', 120], ['Teh', 90]],
    })
    const plan = {
      name: 'Dashboard Streaming',
      layoutPreset: 'besar-kiri',
      widgets: [
        { kind: 'kpi', title: 'Total Terjual', metric: 'sum', fieldId: 'col_1', numberFormat: 'default' },
        {
          kind: 'chart', title: 'Per Produk', chartType: 'bar', categoryFieldId: 'col_0',
          valueFieldId: 'col_1', aggregation: 'sum', dateGroup: 'month', sort: 'descending', limit: 10,
          span: { w: 8, h: 3 },
        },
      ],
    }
    const full = JSON.stringify(plan)
    const chunkSize = 40
    let buffer = ''
    let text = ''
    let lastWidgets = 0
    for (let i = 0; i < full.length; i += chunkSize) {
      buffer += sseEvent(full.slice(i, i + chunkSize))
      const { events, rest } = parseSseEvents(buffer)
      buffer = rest
      for (const event of events) text += extractChunkText(event)
      lastWidgets = countPlanWidgets(text)
    }
    expect(text).toBe(full)
    expect(lastWidgets).toBe(2)
    const { dashboard, skipped } = buildDashboardFromPlan(JSON.parse(text), dataset)
    expect(skipped).toBe(0)
    expect(dashboard.name).toBe('Dashboard Streaming')
    expect(dashboard.widgets).toHaveLength(2)
  })
})

describe('fallback thinkingConfig', () => {
  async function miniDataset() {
    return buildTableDataset({
      fileName: 'produk.csv',
      fileType: 'csv',
      tableTitle: 'Sheet1',
      columns: ['Produk', 'Terjual'],
      rows: [['Kopi', 120], ['Teh', 90]],
    })
  }

  function stubFetch(handler: (call: number, body: string) => Response) {
    const original = globalThis.fetch
    const bodies: string[] = []
    let calls = 0
    globalThis.fetch = (async (_url: unknown, init?: { body?: string }) => {
      calls += 1
      const body = typeof init?.body === 'string' ? init.body : ''
      bodies.push(body)
      return handler(calls, body)
    }) as typeof fetch
    return {
      bodies,
      get calls() { return calls },
      restore() { globalThis.fetch = original },
    }
  }

  function sseResponse(text: string): Response {
    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(sseEvent(text)))
        controller.close()
      },
    })
    return new Response(stream, { status: 200 })
  }

  it('mengulang sekali tanpa thinkingConfig saat ditolak 400', async () => {
    const dataset = await miniDataset()
    const plan = { name: 'Fallback', widgets: [{ kind: 'kpi', title: 'Total', metric: 'sum', fieldId: 'col_1', numberFormat: 'default' }] }
    const stub = stubFetch((call) => call === 1
      ? new Response(JSON.stringify({ error: { message: 'thinkingConfig is not supported for this model' } }), { status: 400 })
      : sseResponse(JSON.stringify(plan)))
    try {
      const result = await generateDashboardPlan({ dataset, apiKey: 'test', description: '' })
      expect(result.name).toBe('Fallback')
      expect(stub.calls).toBe(2)
      expect(stub.bodies[0]).toContain('thinkingConfig')
      expect(stub.bodies[1]).not.toContain('thinkingConfig')
    } finally {
      stub.restore()
    }
  })

  it('tidak mengulang untuk error 400 selain thinking (mis. key salah)', async () => {
    const dataset = await miniDataset()
    const stub = stubFetch(() => new Response(JSON.stringify({ error: { message: 'API key not valid. Please pass a valid API key.' } }), { status: 400 }))
    try {
      await expect(generateDashboardPlan({ dataset, apiKey: 'salah', description: '' })).rejects.toThrow('API key Gemini tidak valid')
      expect(stub.calls).toBe(1)
    } finally {
      stub.restore()
    }
  })
})

describe('konfigurasi request untuk Gemini 3.x', () => {
  async function miniDataset() {
    return buildTableDataset({
      fileName: 'produk.csv',
      fileType: 'csv',
      tableTitle: 'Sheet1',
      columns: ['Produk', 'Terjual'],
      rows: [['Kopi', 120], ['Teh', 90]],
    })
  }

  function sseResponse(text: string): Response {
    const encoder = new TextEncoder()
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(sseEvent(text)))
        controller.close()
      },
    })
    return new Response(stream, { status: 200 })
  }

  it('memakai thinkingLevel low (bukan thinkingBudget) dan budget token cukup besar', async () => {
    const dataset = await miniDataset()
    const bodies: string[] = []
    const original = globalThis.fetch
    globalThis.fetch = (async (_url: unknown, init?: { body?: string }) => {
      bodies.push(typeof init?.body === 'string' ? init.body : '')
      return sseResponse(JSON.stringify({ name: 'Konfig', widgets: [{ kind: 'kpi', title: 'Total', metric: 'sum', fieldId: 'col_1', numberFormat: 'default' }] }))
    }) as typeof fetch
    try {
      await generateDashboardPlan({ dataset, apiKey: 'test', description: '' })
      expect(bodies[0]).toContain('"thinkingLevel":"low"')
      expect(bodies[0]).not.toContain('thinkingBudget')
      expect(bodies[0]).toContain('"maxOutputTokens":6000')
      const request = JSON.parse(bodies[0]) as { contents: Array<{ parts: Array<{ text?: string }> }> }
      const datasetContext = request.contents[0]?.parts[0]?.text ?? ''
      expect(datasetContext).toContain('"distinctCount":2')
      expect(datasetContext).toContain('"nullCount":0')
      expect(datasetContext).not.toContain('Kopi')
    } finally {
      globalThis.fetch = original
    }
  })

  it('memberi pesan jelas saat JSON rancangan terpotong', async () => {
    const dataset = await miniDataset()
    const original = globalThis.fetch
    globalThis.fetch = (async () => sseResponse('{"name": "Terpotong", "widgets": [')) as typeof fetch
    try {
      await expect(generateDashboardPlan({ dataset, apiKey: 'test', description: '' })).rejects.toThrow('tidak lengkap')
    } finally {
      globalThis.fetch = original
    }
  })

  it('advisor memakai budget token ringkas tanpa thinkingConfig', async () => {
    const dataset = await miniDataset()
    const { dashboard } = buildDashboardFromPlan({ name: 'Uji', widgets: [{ kind: 'kpi', title: 'Total', metric: 'sum', fieldId: 'col_1', numberFormat: 'default' }] }, dataset)
    const bodies: string[] = []
    const original = globalThis.fetch
    globalThis.fetch = (async (_url: unknown, init?: { body?: string }) => {
      bodies.push(typeof init?.body === 'string' ? init.body : '')
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Insight: total 210.' }] } }] }), { status: 200 })
    }) as typeof fetch
    try {
      const advice = await requestAiDashboardAdvice(dataset, dashboard, 'test')
      expect(advice).toContain('Insight')
      expect(bodies[0]).not.toContain('thinkingConfig')
      expect(bodies[0]).toContain('"maxOutputTokens":900')
    } finally {
      globalThis.fetch = original
    }
  })
})