import type { Dataset } from '@/domain/dataset.types'
import type { BentoPresetId, Dashboard, DashboardBackground, DashboardWidget } from '@/domain/dashboard.types'
import { deriveFilterConfigs } from './filter.service'
import { applyWidgetJson } from './widget-code.service'
import { presetSpanFor, sanitizeBentoSpan } from './bento.service'
import { deriveFreeformFromBento } from './freeform-layout.service'
import { createDefaultChartWidget, createDefaultKpiWidget, reindexWidgets } from '@/state/dashboard-widgets'
import { GEMINI_KEY_STORAGE } from './ai-advisor.service'
import { explainGeminiHttpError, GeminiHttpError, GEMINI_MODELS, isRetryableGeminiStatus, waitForRetry } from './gemini-api.service'

const PRESETS: BentoPresetId[] = ['default', 'besar-kiri', 'besar-kanan', 'besar-atas', 'kpi-fokus']
const STREAM_TIMEOUT_MS = 90_000
const STREAM_STALL_MS = 35_000
const MAX_TRANSIENT_RETRIES = 1
const MAX_PLAN_CHARTS = 5
const MAX_PLAN_KPIS = 2
const MAX_PLAN_WIDGET_CANDIDATES = 50

export interface AiGenerateProgress {
  receivedChars: number
  detectedWidgets: number
}

export interface AiGenerateInput {
  dataset: Dataset
  apiKey: string
  description: string
  /** Optional reference example image (data URL) the AI should imitate. */
  imageDataUrl?: string
  signal?: AbortSignal
  onProgress?: (progress: AiGenerateProgress) => void
}

/** Split an SSE buffer into complete events plus the unfinished remainder. */
export function parseSseEvents(buffer: string): { events: string[]; rest: string } {
  const parts = buffer.split(/\r?\n\r?\n|\r\r/)
  const rest = parts.pop() ?? ''
  return { events: parts.filter((part) => part.trim().length > 0), rest }
}

/** Extract generated text from one SSE event; surface API error payloads. */
export function extractChunkText(event: string): string {
  let text = ''
  for (const line of event.split(/\r\n|\r|\n/)) {
    if (!line.startsWith('data:')) continue
    const payload = line.slice(5).trim()
    if (!payload || payload === '[DONE]') continue
    let parsed: { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>; error?: { message?: string } }
    try {
      parsed = JSON.parse(payload)
    } catch {
      continue
    }
    if (parsed.error?.message) throw new Error(parsed.error.message)
    if (parsed.candidates?.[0]?.finishReason === 'MAX_TOKENS') {
      throw new Error('Rancangan AI terpotong karena batas token. Coba lagi — biasanya berhasil pada percobaan berikutnya.')
    }
    text += parsed.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? ''
  }
  return text
}

export function countPlanWidgets(text: string): number {
  return (text.match(/"kind"\s*:/g) ?? []).length
}

export function readStoredGeminiKey(): string {
  if (typeof window === 'undefined') return ''
  return window.sessionStorage.getItem(GEMINI_KEY_STORAGE) ?? ''
}

const SYSTEM_PROMPT = `You are the lead dashboard designer for DASHCRAFT, an Indonesian spreadsheet-to-dashboard app. You have FULL creative freedom over how the dashboard looks: composition, hierarchy, chart mix, palette, card colours and background. Design it like a premium dashboard template (Dribbble/Behance quality), not a generic grid.
Return ONLY a single JSON object (no markdown, no commentary) with this shape:
{
  "name": string,                       // short Indonesian dashboard title
  "layoutPreset": "default"|"besar-kiri"|"besar-kanan"|"besar-atas",
  "background": { "kind":"solid","color":"#rrggbb" } | { "kind":"gradient","from":"#rrggbb","to":"#rrggbb","angle":number } | null,
  "widgets": [
    { "kind":"kpi", "title":string, "description":string, "metric":"count"|"sum"|"average"|"min"|"max"|"distinctCount",
      "fieldId":string, "numberFormat":"default"|"integer"|"decimal"|"compact"|"percent",
      "cardStyle": { "background":"#rrggbb", "accent":"#rrggbb" }, "span": { "w":number, "h":number } },
    { "kind":"chart", "title":string, "description":string,
      "chartType":"column"|"bar"|"line"|"area"|"pie"|"combo"|"scatter"|"heatmap"|"histogram"|"table",
      "categoryFieldId":string, "valueFieldId":string, "aggregation":"count"|"sum"|"average"|"min"|"max"|"distinctCount",
      "dateGroup":"day"|"month"|"year", "sort":"ascending"|"descending"|"none", "limit":number,
      "colorMode":"single"|"category", "seriesFieldId":string,
      "cardStyle": { "background":"#rrggbb", "accent":"#rrggbb" }, "span": { "w":number, "h":number } }
  ]
}
How the layout engine works (design with it, not against it):
- Widgets are auto-composed into clean aligned rows: a uniform KPI strip on top, then chart rows. Every row fills the full 12-column width and all cards in a row share the same height — you never place coordinates.
- span is an EMPHASIS HINT: span.w 1-12 (hero chart 8, companion 4, balanced half 6, full-width 12; KPI widths are equalised automatically), span.h 1-4 (KPI 1, standard chart 3, tall hero 4). The engine packs rows and equalises heights, so think in emphasis, not exact geometry.
- layoutPreset picks the composition: "default" = balanced pairs; "besar-kiri" = hero chart left + companion right; "besar-kanan" = hero right + companion left; "besar-atas" = full-width hero on top.
Design rules:
- Use ONLY the exact column ids supplied in the user message for fieldId/categoryFieldId/valueFieldId/seriesFieldId. Never invent columns.
- Numeric aggregations (sum/average/min/max) require a number column; count works on any column. categoryFieldId must differ from seriesFieldId. dateGroup only matters for date categories.
- Return exactly 5 distinct chart recommendations, plus up to 2 meaningful numeric KPIs when the available columns support them. The five charts are options for the user to review before creating the dashboard; make each answer a different analytical question, not five cosmetic variations of one chart. Use a varied and appropriate mix (for example trend, category comparison, contribution, ranking, relationship, or detail) based only on the available columns. Never invent measures or repeat the same field/aggregation/type combination merely to reach five.
- Make the first chart the strongest recommendation and give it span w8 h3 or w8 h4. Give the remaining charts complementary emphasis hints. Use different category fields or analytical questions where the dataset supports them; avoid duplicate field/aggregation/type combinations.
- Never create a default row-count KPI. KPI cards must explain a meaningful numeric measure such as total revenue, average value, highest value, or another useful numeric field. If the dataset does not support two meaningful KPIs, use the best available numeric summaries without inventing columns.
- Titles and descriptions in Indonesian, specific to the data (e.g. "Penjualan per Negara Bagian", not "Grafik 1"). Keep descriptions to 6 words or fewer; omit optional fields you do not need.
- Commit to a cohesive palette: one dominant hue family plus 1-2 accents. Use background (solid or a subtle 2-stop gradient) and cardStyle on the hero and KPI cards to build hierarchy; keep text readable on every card background (light text on dark cards is handled by the app theme, so prefer either light cards with dark text or a fully dark scheme). All colours must be 6-digit hex.
- If a reference image is supplied, imitate its layout hierarchy, chart mix and colour mood using layoutPreset + spans + background + cardStyle.
- cardStyle/background are optional; omit or null when the default theme is fine. Prefer clarity over decoration.`

function parsePlan(text: string): Record<string, unknown> {
  const cleaned = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/,'').trim()
  let parsed: unknown
  try {
    parsed = JSON.parse(cleaned)
  } catch {
    throw new Error('AI mengembalikan rancangan yang tidak lengkap. Coba lagi — biasanya berhasil pada percobaan berikutnya.')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('AI mengembalikan bentuk yang tidak dikenali. Coba lagi dengan deskripsi yang lebih spesifik.')
  }
  return parsed as Record<string, unknown>
}

function requestBody(parts: Array<Record<string, unknown>>, withThinkingConfig: boolean): string {
  const generationConfig: Record<string, unknown> = {
    temperature: 0.4,
    maxOutputTokens: 6000,
    responseMimeType: 'application/json',
  }
  // Gemini 3.x hanya menerima thinkingLevel; thinkingBudget ditolak 400, dan
  // thinking bawaan (medium) memakan maxOutputTokens sehingga JSON terpotong.
  if (withThinkingConfig) generationConfig.thinkingConfig = { thinkingLevel: 'low' }
  return JSON.stringify({
    systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [{ role: 'user', parts }],
    generationConfig,
  })
}

async function streamPlanText(
  apiKey: string,
  body: string,
  signal: AbortSignal,
  onProgress?: (progress: AiGenerateProgress) => void,
  onActivity?: () => void,
): Promise<string> {
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODELS.dashboardPlan}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body,
    signal,
  })
  if (!response.ok) {
    const details = await response.json().catch(() => null) as { error?: { message?: string } } | null
    throw new GeminiHttpError(
      details?.error?.message ?? `Gemini API returned HTTP ${response.status}. Periksa API key dan akses API.`,
      response.status,
    )
  }
  if (!response.body) {
    const payload = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }> }
    if (payload.candidates?.[0]?.finishReason === 'MAX_TOKENS') {
      throw new Error('Rancangan AI terpotong karena batas token. Coba lagi — biasanya berhasil pada percobaan berikutnya.')
    }
    return payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? ''
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    onActivity?.()
    buffer += decoder.decode(value, { stream: true })
    const { events, rest } = parseSseEvents(buffer)
    buffer = rest
    if (events.length === 0) continue
    for (const event of events) text += extractChunkText(event)
    onProgress?.({ receivedChars: text.length, detectedWidgets: countPlanWidgets(text) })
  }
  buffer += decoder.decode()
  if (buffer.trim()) text += extractChunkText(buffer)
  return text
}

async function streamPlanTextWithRetry(
  apiKey: string,
  body: string,
  signal: AbortSignal,
  onProgress?: (progress: AiGenerateProgress) => void,
  onActivity?: () => void,
): Promise<string> {
  for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt += 1) {
    try {
      return await streamPlanText(apiKey, body, signal, onProgress, onActivity)
    } catch (cause) {
      const transientHttp = cause instanceof GeminiHttpError && isRetryableGeminiStatus(cause.status, cause.message)
      const transientNetwork = cause instanceof TypeError
      if ((!transientHttp && !transientNetwork) || attempt >= MAX_TRANSIENT_RETRIES || signal.aborted) {
        throw cause
      }
      await waitForRetry(cause instanceof GeminiHttpError && cause.status === 429 ? 1200 * (attempt + 1) : 650 * (attempt + 1), signal)
    }
  }
  throw new Error('Gemini gagal menyelesaikan rancangan setelah percobaan ulang.')
}

export async function generateDashboardPlan(input: AiGenerateInput): Promise<Record<string, unknown>> {
  if (input.signal?.aborted) throw new Error('Generasi dibatalkan.')
  const columns = input.dataset.columns.map((column) => ({
    id: column.id,
    name: column.displayName,
    type: column.type,
    distinctCount: column.distinctCount,
    nullCount: column.nullCount,
    completeness: input.dataset.rowCount > 0
      ? Number(((input.dataset.rowCount - column.nullCount) / input.dataset.rowCount).toFixed(3))
      : 0,
  }))
  const parts: Array<Record<string, unknown>> = [{
    text: `Dataset: ${input.dataset.name} (${input.dataset.rowCount} baris).\nKolom (gunakan id persis):\n${JSON.stringify(columns)}\n\nTujuan / contoh dashboard yang diinginkan:\n${input.description.trim() || 'Dashboard ringkas yang menonjolkan angka utama dan tren.'}`,
  }]
  if (input.imageDataUrl) {
    const match = /^data:(image\/[a-z+]+);base64,(.+)$/i.exec(input.imageDataUrl)
    if (match) parts.push({ inlineData: { mimeType: match[1], data: match[2] } })
  }

  const controller = new AbortController()
  let abortReason: 'timeout' | 'stall' | null = null
  const timeout = setTimeout(() => { abortReason = 'timeout'; controller.abort() }, STREAM_TIMEOUT_MS)
  let stall = setTimeout(() => { abortReason = 'stall'; controller.abort() }, STREAM_STALL_MS)
  const kickStall = () => {
    clearTimeout(stall)
    stall = setTimeout(() => { abortReason = 'stall'; controller.abort() }, STREAM_STALL_MS)
  }
  const forwardAbort = () => controller.abort()
  input.signal?.addEventListener('abort', forwardAbort, { once: true })
  try {
    let text: string
    try {
      text = await streamPlanTextWithRetry(input.apiKey, requestBody(parts, true), controller.signal, input.onProgress, kickStall)
    } catch (cause) {
      // Models that reject thinkingConfig get one retry without it.
      if (cause instanceof GeminiHttpError && cause.status === 400 && /thinking/i.test(cause.message)) {
        text = await streamPlanTextWithRetry(input.apiKey, requestBody(parts, false), controller.signal, input.onProgress, kickStall)
      } else {
        throw cause
      }
    }
    const trimmed = text.trim()
    if (!trimmed) throw new Error('AI tidak mengembalikan rancangan. Coba lagi.')
    return parsePlan(trimmed)
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') {
      if (input.signal?.aborted) throw new Error('Generasi dibatalkan.')
      if (abortReason === 'stall') throw new Error('Koneksi ke AI tersendat — tidak ada data selama 35 detik. Coba lagi.')
      throw new Error('AI tidak merespons dalam 90 detik. Coba lagi — periksa koneksi internet.')
    }
    if (cause instanceof GeminiHttpError) {
      throw new Error(explainGeminiHttpError(cause.status, cause.message))
    }
    if (cause instanceof TypeError) {
      throw new Error('Tidak dapat terhubung ke Gemini. Periksa internet, DNS, dan pembatasan jaringan browser.')
    }
    throw cause
  } finally {
    clearTimeout(timeout)
    clearTimeout(stall)
    input.signal?.removeEventListener('abort', forwardAbort)
  }
}

function sanitizeBackground(value: unknown): DashboardBackground | undefined {
  if (!value || typeof value !== 'object') return undefined
  const record = value as Record<string, unknown>
  const hex = (input: unknown): string | undefined =>
    typeof input === 'string' && /^#[0-9a-fA-F]{6}$/.test(input) ? input : undefined
  if (record.kind === 'solid') {
    const color = hex(record.color)
    return color ? { kind: 'solid', color } : undefined
  }
  if (record.kind === 'gradient') {
    const from = hex(record.from)
    const to = hex(record.to)
    if (!from || !to) return undefined
    const angle = typeof record.angle === 'number' && Number.isFinite(record.angle) ? record.angle : 135
    return { kind: 'gradient', from, to, angle }
  }
  return undefined
}

export interface BuiltAiDashboard {
  dashboard: Dashboard
  skipped: number
}

export function buildDashboardFromPlan(plan: Record<string, unknown>, dataset: Dataset): BuiltAiDashboard {
  const rawWidgets = Array.isArray(plan.widgets) ? plan.widgets : []
  const columns = dataset.columns
  const built: DashboardWidget[] = []
  const candidates = rawWidgets.slice(0, MAX_PLAN_WIDGET_CANDIDATES)
  let skipped = rawWidgets.length - candidates.length
  let chartIndex = 0
  let acceptedCharts = 0
  let acceptedKpis = 0
  const preset = PRESETS.includes(plan.layoutPreset as BentoPresetId) ? (plan.layoutPreset as BentoPresetId) : 'default'

  candidates.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') { skipped += 1; return }
    const record = raw as Record<string, unknown>
    if (record.kind !== 'kpi' && record.kind !== 'chart') { skipped += 1; return }
    const kind = record.kind
    if (kind === 'chart' && acceptedCharts >= MAX_PLAN_CHARTS) { skipped += 1; return }
    if (kind === 'kpi' && acceptedKpis >= MAX_PLAN_KPIS) { skipped += 1; return }
    // AI-generated count KPIs without a field represent row count; keep row count as metadata, not a visual.
    if (kind === 'kpi' && record.metric === 'count' && (typeof record.fieldId !== 'string' || !record.fieldId)) {
      skipped += 1
      return
    }
    const current = kind === 'kpi'
      ? createDefaultKpiWidget(columns, index)
      : createDefaultChartWidget(columns, index)
    const result = applyWidgetJson(JSON.stringify({ ...record, kind }), current, columns)
    if (!result.ok) { skipped += 1; return }
    const span = sanitizeBentoSpan(record.span) ?? presetSpanFor(kind, chartIndex, preset)
    if (kind === 'chart') {
      chartIndex += 1
      acceptedCharts += 1
    } else {
      acceptedKpis += 1
    }
    built.push({ ...result.widget, span })
  })

  if (built.length === 0) {
    throw new Error('AI tidak menghasilkan widget yang valid untuk data ini. Coba deskripsi lain atau periksa kolom dataset.')
  }

  const widgets = deriveFreeformFromBento(reindexWidgets(built), preset)

  const now = new Date().toISOString()
  const name = typeof plan.name === 'string' && plan.name.trim() ? plan.name.trim() : `Dashboard AI ${dataset.name}`
  const dashboard: Dashboard = {
    id: crypto.randomUUID(),
    name,
    datasetId: dataset.id,
    createdAt: now,
    updatedAt: now,
    widgets,
    filters: deriveFilterConfigs(columns),
    layout: { mode: 'freeform', preset },
  }
  const background = sanitizeBackground(plan.background)
  if (background) dashboard.background = background
  return { dashboard, skipped }
}