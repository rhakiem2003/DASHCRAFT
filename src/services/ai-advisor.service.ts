import type { Dataset } from '@/domain/dataset.types'
import type { Dashboard } from '@/domain/dashboard.types'
import type { InsightPeriodAnalysis } from './period-analysis.service'
import { buildAiSafeDatasetSummary } from './insight.service'
import DASHCRAFT_CONTEXT from './dashcraft-agent-context.json'
import {
  explainGeminiHttpError,
  geminiEndpoint,
  GEMINI_MODELS,
  isRetryableGeminiStatus,
  waitForRetry,
} from './gemini-api.service'

export const GEMINI_KEY_STORAGE = 'dashcraft:gemini-api-key'

const ADVICE_TIMEOUT_MS = 120_000
const MAX_TRANSIENT_RETRIES = 1

interface GeminiAdviceResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> }
    finishReason?: string
  }>
  promptFeedback?: { blockReason?: string }
  error?: { message?: string }
}

type SafePeriodBucket = InsightPeriodAnalysis['buckets'][number] & {
  delta: number | null
  changePct: number | null
}

const MIN_AI_PERIOD_ROWS = 3

/**
 * Build the period payload sent to Gemini without exposing small-cell values.
 * A value is included only when at least three rows and three valid metric
 * values contribute to that period. Deltas require two adjacent eligible periods.
 */
export function buildAiSafePeriodSummary(periodAnalysis?: InsightPeriodAnalysis): object | null {
  if (!periodAnalysis) return null

  const isEligible = (bucket: InsightPeriodAnalysis['buckets'][number]) =>
    bucket.value !== null
      && bucket.rows >= MIN_AI_PERIOD_ROWS
      && bucket.validRows >= MIN_AI_PERIOD_ROWS

  const safeBuckets: SafePeriodBucket[] = []
  periodAnalysis.buckets.forEach((bucket, index) => {
    if (!isEligible(bucket)) return
    const previous = index > 0 ? periodAnalysis.buckets[index - 1] : undefined
    const previousIsEligible = previous ? isEligible(previous) : false
    const delta = previousIsEligible ? bucket.value! - previous!.value! : null
    const changePct = delta !== null && previous?.value !== null && previous?.value !== undefined && previous.value !== 0
      ? (delta / Math.abs(previous.value)) * 100
      : null
    safeBuckets.push({ ...bucket, delta, changePct })
  })

  const changes = safeBuckets.filter((bucket) => bucket.delta !== null)
  const increases = changes.filter((bucket) => bucket.delta! > 0)
  const decreases = changes.filter((bucket) => bucket.delta! < 0)
  const first = safeBuckets[0]
  const last = safeBuckets.at(-1)
  const netChange = first && last && safeBuckets.length > 1 ? last.value! - first.value! : null
  const netChangePct = netChange !== null && first && first.value !== 0
    ? (netChange / Math.abs(first.value!)) * 100
    : null
  const trend = safeBuckets.length < 2
    ? 'Belum cukup periode dengan minimal 3 nilai valid untuk membandingkan.'
    : netChange !== null && netChange > 0 && increases.length >= decreases.length
      ? 'Cenderung meningkat'
      : netChange !== null && netChange < 0 && decreases.length >= increases.length
        ? 'Cenderung menurun'
        : netChange === 0
          ? 'Relatif stabil'
          : 'Berfluktuasi'

  const highest = [...safeBuckets].sort((a, b) => b.value! - a.value!)[0]
  const lowest = [...safeBuckets].sort((a, b) => a.value! - b.value!)[0]
  const largestIncrease = [...increases].sort((a, b) => b.delta! - a.delta!)[0]
  const largestDecrease = [...decreases].sort((a, b) => a.delta! - b.delta!)[0]
  const selected = safeBuckets.length <= 400
    ? safeBuckets
    : Array.from(new Map([
        ...safeBuckets.slice(0, 6),
        ...safeBuckets.slice(-6),
        ...(highest ? [highest] : []),
        ...(lowest ? [lowest] : []),
        ...(largestIncrease ? [largestIncrease] : []),
        ...(largestDecrease ? [largestDecrease] : []),
      ].map((bucket) => [bucket.key, bucket])).values()).sort((a, b) => a.key.localeCompare(b.key))

  const totalRows = safeBuckets.reduce((total, bucket) => total + bucket.rows, 0)
  const totalValidRows = safeBuckets.reduce((total, bucket) => total + bucket.validRows, 0)
  const suppressedPeriodCount = periodAnalysis.buckets.length - safeBuckets.length

  return {
    grain: periodAnalysis.mode === 'month' ? 'per bulan' : 'per tanggal',
    range: first && last ? first.key === last.key ? first.label : first.label + ' – ' + last.label : undefined,
    dateField: periodAnalysis.dateLabel,
    metric: periodAnalysis.metricLabel,
    aggregation: periodAnalysis.metricMode === 'average' ? 'rata-rata' : 'total',
    trend,
    netChange,
    netChangePct,
    highest: highest && { period: highest.label, value: highest.value },
    lowest: lowest && { period: lowest.label, value: lowest.value },
    largestIncrease: largestIncrease && { period: largestIncrease.label, delta: largestIncrease.delta },
    largestDecrease: largestDecrease && { period: largestDecrease.label, delta: largestDecrease.delta },
    increaseCount: increases.length,
    decreaseCount: decreases.length,
    stableCount: changes.length - increases.length - decreases.length,
    missingPeriodCount: periodAnalysis.missingBucketCount,
    validValueCoveragePct: totalRows > 0 ? (totalValidRows / totalRows) * 100 : 0,
    periodsEvaluated: safeBuckets.length,
    suppressedPeriodCount,
    periodRowsIncluded: selected.map((bucket) => ({
      period: bucket.label,
      value: bucket.value,
      rows: bucket.rows,
      validRows: bucket.validRows,
      coveragePct: bucket.coveragePct,
      changeFromPrevious: bucket.delta,
      changePct: bucket.changePct,
    })),
    periodRowsNote: suppressedPeriodCount > 0
      ? suppressedPeriodCount + ' periode dengan kurang dari 3 baris atau kurang dari 3 nilai valid disembunyikan. Jangan menebak nilai periode tersebut.'
      : selected.length === safeBuckets.length
        ? 'Semua periode yang memenuhi ambang minimum disertakan.'
        : 'Semua ' + safeBuckets.length + ' periode yang memenuhi ambang minimum dihitung secara lokal; hanya ' + selected.length + ' periode representatif disertakan untuk membatasi ukuran prompt.',
  }
}

export async function requestAiDashboardAdvice(
  dataset: Dataset,
  dashboard: Dashboard,
  apiKey: string,
  externalSignal?: AbortSignal,
  periodAnalysis?: InsightPeriodAnalysis,
): Promise<string> {
  const controller = new AbortController()
  let timedOut = false
  let timeout: ReturnType<typeof setTimeout> | undefined
  const forwardAbort = () => controller.abort()

  if (externalSignal?.aborted) controller.abort()
  else externalSignal?.addEventListener('abort', forwardAbort, { once: true })

  try {
    // This aggregation yields between chunks. The loading state can paint and
    // large/high-cardinality datasets cannot allocate an unbounded category map.
    const datasetSummary = await buildAiSafeDatasetSummary(dataset, controller.signal)
    const dashboardSummary = {
      name: dashboard.name,
      widgets: dashboard.widgets.filter((widget) => widget.visible).map((widget) =>
        widget.kind === 'kpi'
          ? { kind: widget.kind, title: widget.title, metric: widget.metric, fieldId: widget.fieldId }
          : widget.kind === 'chart'
            ? {
                kind: widget.kind,
                title: widget.title,
                chartType: widget.chartType,
                categoryFieldId: widget.categoryFieldId,
                valueFieldId: widget.valueFieldId,
              }
            : widget.kind === 'textbox'
              ? { kind: widget.kind, title: widget.title, hasUserNotes: widget.content.trim().length > 0 }
              : { kind: widget.kind, title: widget.title, hasLabel: Boolean(widget.label?.trim()) },
      ),
    }
    const periodSummary = buildAiSafePeriodSummary(periodAnalysis ?? undefined)
    const body = JSON.stringify({
      systemInstruction: {
        parts: [{
          text: 'Use this application context when giving advice:\n' + JSON.stringify(DASHCRAFT_CONTEXT),
        }],
      },
      contents: [{
        role: 'user',
        parts: [{
          text: [
            'Review this dataset profile and current dashboard state.',
            'Return Indonesian text with up to 3 actionable insights, then up to 3 dashboard suggestions.',
            'Each insight must cite supplied numbers/fields. Prefer suggestions that fill gaps in the current dashboard.',
            'Analyse the supplied month/day series: identify meaningful movements, consecutive changes, missing periods, unusual peaks/drops, and whether growth is broad or concentrated when segment data supports it.',
            'Separate measured facts from hypotheses. Do not claim causation. Mention coverage or missing-period limitations before making recommendations.',
            'Do not treat a missing period as a zero-value period. Keep the advice concise and specific to the selected date range.',
            'Small-cell protection is applied: metric and period aggregates with fewer than 3 valid records are omitted. Do not infer, estimate, or reconstruct suppressed values.',
            '\n\nCurrent dashboard:\n' + JSON.stringify(dashboardSummary),
            '\n\nDataset summary:\n' + JSON.stringify(datasetSummary),
            '\n\nSelected period analysis (aggregated only; no raw transaction rows):\n' + JSON.stringify(periodSummary),
          ].join('\n'),
        }],
      }],
      // Flash-Lite is sufficient for short grounded advice; no reasoning
      // budget is needed for this task.
      generationConfig: { temperature: 0.1, maxOutputTokens: 900 },
    })

    // Local aggregation can take time on large datasets; only bound the Gemini request.
    timeout = setTimeout(() => {
      timedOut = true
      controller.abort()
    }, ADVICE_TIMEOUT_MS)

    let response: Response | null = null
    for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt += 1) {
      try {
        response = await fetch(
          geminiEndpoint(GEMINI_MODELS.dashboardAdvice, 'generateContent'),
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body,
            signal: controller.signal,
          },
        )
      } catch (cause) {
        if (controller.signal.aborted) throw cause
        if (attempt < MAX_TRANSIENT_RETRIES && cause instanceof TypeError) {
          await waitForRetry(650, controller.signal)
          continue
        }
        throw new Error('Tidak dapat terhubung ke Gemini. Periksa internet, DNS, dan pembatasan jaringan browser.')
      }

      if (response.ok) break

      const details = await response.json().catch(() => null) as GeminiAdviceResponse | null
      const detail = details?.error?.message ?? ''
      if (attempt < MAX_TRANSIENT_RETRIES && isRetryableGeminiStatus(response.status, detail)) {
        await waitForRetry(response.status === 429 ? 1200 * (attempt + 1) : 650 * (attempt + 1), controller.signal)
        continue
      }
      throw new Error(explainGeminiHttpError(response.status, detail))
    }

    if (!response?.ok) throw new Error('Gemini tidak memberikan respons yang dapat digunakan.')
    const payload = await response.json() as GeminiAdviceResponse
    if (payload.candidates?.[0]?.finishReason === 'MAX_TOKENS') {
      throw new Error('Saran AI terpotong. Coba lagi dengan permintaan yang lebih ringkas.')
    }
    if (payload.promptFeedback?.blockReason) {
      throw new Error('Permintaan AI diblokir oleh filter keamanan Gemini. Ubah deskripsi atau ringkasan data.')
    }
    const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('').trim()
    if (!text) throw new Error('AI tidak mengembalikan saran. Coba lagi atau gunakan mode Auto.')
    return text
  } catch (cause) {
    if (controller.signal.aborted) {
      if (externalSignal?.aborted) throw new Error('Permintaan AI dibatalkan.')
      if (timedOut) throw new Error('Gemini belum menyelesaikan insight dalam 120 detik. Coba lagi atau gunakan mode Auto.')
    }
    if (cause instanceof TypeError) {
      throw new Error('Tidak dapat terhubung ke Gemini. Periksa internet, DNS, dan pembatasan jaringan browser.')
    }
    throw cause
  } finally {
    if (timeout !== undefined) clearTimeout(timeout)
    externalSignal?.removeEventListener('abort', forwardAbort)
  }
}
