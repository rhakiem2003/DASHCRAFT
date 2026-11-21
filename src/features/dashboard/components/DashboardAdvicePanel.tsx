import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BrainCircuit, Lightbulb, LoaderCircle, Sparkles } from 'lucide-react'
import type { Dataset, DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { ChartWidgetConfig, Dashboard } from '@/domain/dashboard.types'
import type { ActiveFilterState, ChartFilterSelection } from '@/domain/filter.types'
import { Button } from '@/components/ui/button'
import { ChartRenderer } from '@/features/dashboard/charts/ChartRenderer'
import { buildAutoInsights } from '@/services/insight.service'
import { GEMINI_KEY_STORAGE, requestAiDashboardAdvice } from '@/services/ai-advisor.service'

export function DashboardAdvicePanel({ dataset, dashboard, columns, rows, filterState, onFilterSelect }: {
  dataset: Dataset
  dashboard: Dashboard
  columns: DatasetColumn[]
  rows: DatasetRow[]
  filterState: ActiveFilterState
  onFilterSelect: (selection: ChartFilterSelection[]) => void
}) {
  const [mode, setMode] = useState<'auto' | 'ai'>('auto')
  const [aiAdvice, setAiAdvice] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const autoInsights = useMemo(() => buildAutoInsights(dataset), [dataset])
  const sourceCharts = dashboard.widgets.filter((widget): widget is ChartWidgetConfig => widget.kind === 'chart' && widget.visible)
  const hasApiKey = typeof window !== 'undefined' && Boolean(window.sessionStorage.getItem(GEMINI_KEY_STORAGE))

  function sourceForInsight(insight: string) {
    const normalized = insight.toLocaleLowerCase('id-ID')
    return sourceCharts.find((chart) => [chart.title, chart.categoryFieldId, chart.valueFieldId]
      .some((fieldId) => {
        const field = columns.find((column) => column.id === fieldId)
        return field && (normalized.includes(field.displayName.toLocaleLowerCase('id-ID')) || normalized.includes(field.originalName.toLocaleLowerCase('id-ID')))
      }))
  }

  async function generateAiAdvice() {
    const apiKey = window.sessionStorage.getItem(GEMINI_KEY_STORAGE)
    if (!apiKey) return
    setBusy(true)
    setError('')
    setAiAdvice('')
    // Let React paint the loading state before local aggregation starts.
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0))
    try {
      setAiAdvice(await requestAiDashboardAdvice(dataset, dashboard, apiKey))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'AI gagal membuat saran. Coba lagi nanti.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="insight-advice-panel rounded-2xl border bg-card p-4 sm:p-5" aria-label="Insight dan rekomendasi dashboard">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-primary"><Lightbulb className="size-4 text-brand" /> Insight & saran</h2>
        <div className="flex rounded-lg border p-0.5" role="group" aria-label="Mode saran" data-export-exclude>
          <button type="button" aria-pressed={mode === 'auto'} onClick={() => setMode('auto')} className={`rounded-md px-2.5 py-1.5 text-xs font-medium ${mode === 'auto' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary'}`}>Auto</button>
          <button type="button" aria-pressed={mode === 'ai'} onClick={() => setMode('ai')} className={`rounded-md px-2.5 py-1.5 text-xs font-medium ${mode === 'ai' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary'}`}>AI</button>
        </div>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground" data-export-exclude>Auto memakai perhitungan lokal. Insight mencantumkan grafik sumber.</p>

      {mode === 'auto' ? (
        <div className="insight-auto-grid mt-4">
          {autoInsights.map((insight) => {
            const source = sourceForInsight(insight)
            return (
              <article key={insight} className="rounded-lg border bg-background p-3">
                <p className="text-xs leading-normal">{insight}</p>
                {source ? (
                  <div className="mt-2 rounded-md border bg-card p-2">
                    <p className="mb-1 text-[10px] font-medium text-muted-foreground">Grafik sumber · {source.title}</p>
                    <div className="insight-source-chart overflow-hidden">
                      <ChartRenderer config={source} columns={columns} rows={rows} filterState={filterState} onFilterSelect={onFilterSelect} />
                    </div>
                  </div>
                ) : <p className="mt-2 text-[10px] text-muted-foreground">Sumber: profil kualitas data dan ringkasan kolom.</p>}
              </article>
            )
          })}
        </div>
      ) : (
        <div className="mt-3 space-y-3" data-export-exclude>
          <p className="text-xs text-muted-foreground">AI mengirim ringkasan agregat ke Gemini saat Anda meminta analisis. Baris mentah tidak dikirim.</p>
          {!hasApiKey ? (
            <Button asChild variant="outline" size="sm"><Link to="/settings"><BrainCircuit className="size-4" /> Atur API key</Link></Button>
          ) : (
            <Button size="sm" onClick={() => void generateAiAdvice()} disabled={busy}>
              {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              {busy ? 'Menganalisis…' : 'Buat insight AI'}
            </Button>
          )}
          {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
          {aiAdvice ? <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-secondary/60 p-3 font-sans text-xs leading-normal">{aiAdvice}</pre> : null}
          {aiAdvice ? sourceCharts.map((chart) => (
            <div key={chart.id} className="rounded-md border bg-card p-2">
              <p className="mb-1 text-[10px] font-medium text-muted-foreground">Grafik konteks · {chart.title}</p>
              <div className="insight-source-chart overflow-hidden"><ChartRenderer config={chart} columns={columns} rows={rows} filterState={filterState} onFilterSelect={onFilterSelect} /></div>
            </div>
          )) : null}
        </div>
      )}
    </section>
  )
}
