import type { Dataset } from '@/domain/dataset.types'
import type { Dashboard } from '@/domain/dashboard.types'
import type { InsightPeriodAnalysis } from './period-analysis.service'
import { buildAiSafeDatasetSummary } from './insight.service'
import DASHCRAFT_CONTEXT from './dashcraft-agent-context.json'
import {
  explainGeminiHttpError,
  GEMINI_MODELS,
  isRetryableGeminiStatus,
  waitForRetry,
} from './gemini-api.service'

export const GEMINI_KEY_STORAGE = 'dashcraft:gemini-api-key'

const ADVICE_TIMEOUT_MS = 45_000
const MAX_TRANSIENT_RETRIES = 1

interface GeminiAdviceResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> }
    finishReason?: string
  }>
  promptFeedback?: { blockReason?: string }
  error?: { message?: string }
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
  const timeout = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, ADVICE_TIMEOUT_MS)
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
    const periodSummary = periodAnalysis ? (() => {
      const buckets = periodAnalysis.buckets
      const selected = buckets.length <= 400
        ? buckets
        : Array.from(new Map([
            ...buckets.slice(0, 6),
            ...buckets.slice(-6),
            ...(periodAnalysis.highest ? [periodAnalysis.highest] : []),
            ...(periodAnalysis.lowest ? [periodAnalysis.lowest] : []),
            ...(periodAnalysis.largestIncrease ? [periodAnalysis.largestIncrease] : []),
            ...(periodAnalysis.largestDecrease ? [periodAnalysis.largestDecrease] : []),
          ].map((bucket) => [bucket.key, bucket])).values()).sort((a, b) => a.key.localeCompare(b.key))
      return {
        grain: periodAnalysis.mode === 'month' ? 'per bulan' : 'per tanggal',
        range: periodAnalysis.rangeLabel,
        dateField: periodAnalysis.dateLabel,
        metric: periodAnalysis.metricLabel,
        aggregation: periodAnalysis.metricMode === 'average' ? 'rata-rata' : 'total',
        trend: periodAnalysis.trendLabel,
        netChange: periodAnalysis.netChange,
        netChangePct: periodAnalysis.netChangePct,
        highest: periodAnalysis.highest && { period: periodAnalysis.highest.label, value: periodAnalysis.highest.value },
        lowest: periodAnalysis.lowest && { period: periodAnalysis.lowest.label, value: periodAnalysis.lowest.value },
        largestIncrease: periodAnalysis.largestIncrease && { period: periodAnalysis.largestIncrease.label, delta: periodAnalysis.largestIncrease.delta },
        largestDecrease: periodAnalysis.largestDecrease && { period: periodAnalysis.largestDecrease.label, delta: periodAnalysis.largestDecrease.delta },
        increaseCount: periodAnalysis.increaseCount,
        decreaseCount: periodAnalysis.decreaseCount,
        missingPeriodCount: periodAnalysis.missingBucketCount,
        validValueCoveragePct: periodAnalysis.coveragePct,
        periodsEvaluated: buckets.length,
        periodRowsIncluded: selected.map((bucket) => ({
          period: bucket.label,
          value: bucket.value,
          rows: bucket.rows,
          validRows: bucket.validRows,
          coveragePct: bucket.coveragePct,
          changeFromPrevious: bucket.delta,
          changePct: bucket.changePct,
        })),
        periodRowsNote: selected.length === buckets.length
          ? 'Semua periode disertakan.'
          : `Semua ${buckets.length} periode dihitung secara lokal; hanya ${selected.length} periode representatif disertakan ke AI untuk membatasi ukuran prompt.`,
      }
    })() : null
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

    let response: Response | null = null
    for (let attempt = 0; attempt <= MAX_TRANSIENT_RETRIES; attempt += 1) {
      try {
        response = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/models/' + GEMINI_MODELS.dashboardAdvice + ':generateContent',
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
      if (timedOut) throw new Error('AI Advisor melewati batas 45 detik. Coba lagi atau gunakan mode Auto.')
    }
    if (cause instanceof TypeError) {
      throw new Error('Tidak dapat terhubung ke Gemini. Periksa internet, DNS, dan pembatasan jaringan browser.')
    }
    throw cause
  } finally {
    clearTimeout(timeout)
    externalSignal?.removeEventListener('abort', forwardAbort)
  }
}
