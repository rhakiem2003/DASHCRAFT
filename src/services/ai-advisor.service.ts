import type { Dataset } from '@/domain/dataset.types'
import type { Dashboard } from '@/domain/dashboard.types'
import { buildAiSafeDatasetSummary } from './insight.service'
import DASHCRAFT_CONTEXT from './dashcraft-agent-context.json'

export const GEMINI_KEY_STORAGE = 'dashcraft:gemini-api-key'

export async function requestAiDashboardAdvice(dataset: Dataset, dashboard: Dashboard, apiKey: string): Promise<string> {
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: `Use this application context when giving advice:\n${JSON.stringify(DASHCRAFT_CONTEXT)}` }] },
      contents: [{
        role: 'user',
        parts: [{ text: `Review this dataset profile and current dashboard state. Return Indonesian text with up to 3 actionable insights, then up to 3 dashboard suggestions. Each insight must cite supplied numbers/fields. Prefer suggestions that fill gaps in the current dashboard. Do not claim causation. Keep the advice short.\n\nCurrent dashboard:\n${JSON.stringify({ name: dashboard.name, widgets: dashboard.widgets.filter((widget) => widget.visible).map((widget) => widget.kind === 'kpi'
          ? { kind: widget.kind, title: widget.title, metric: widget.metric, fieldId: widget.fieldId }
          : { kind: widget.kind, title: widget.title, chartType: widget.chartType, categoryFieldId: widget.categoryFieldId, valueFieldId: widget.valueFieldId }) })}\n\nDataset summary:\n${JSON.stringify(buildAiSafeDatasetSummary(dataset))}` }],
      }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 2000, thinkingConfig: { thinkingLevel: 'low' } },
    }),
  })
  if (!response.ok) {
    const details = await response.json().catch(() => null) as { error?: { message?: string } } | null
    throw new Error(details?.error?.message ?? `Gemini API returned HTTP ${response.status}. Check the key and API access.`)
  }
  const payload = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> }
  const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('').trim()
  if (!text) throw new Error('AI did not return advice. Try again or use Auto mode.')
  return text
}
