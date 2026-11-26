import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BrainCircuit, ChevronDown, Lightbulb, LoaderCircle, Pencil, Save, Sparkles, X } from 'lucide-react'
import type { Dataset, DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import type { ChartWidgetConfig, Dashboard } from '@/domain/dashboard.types'
import type { ActiveFilterState, ChartFilterSelection } from '@/domain/filter.types'
import type { InsightPeriodAnalysis } from '@/services/period-analysis.service'
import { Button } from '@/components/ui/button'
import { ChartRenderer } from '@/features/dashboard/charts/ChartRenderer'
import { InsightStructuredText } from './InsightStructuredText'
import { buildAutoInsights } from '@/services/insight.service'
import { findInsightSourceChart, insightOverrideId } from '@/services/insight-deck.service'
import { GEMINI_KEY_STORAGE, requestAiDashboardAdvice } from '@/services/ai-advisor.service'
import { buildInsightEvidence } from '@/services/insight-evidence.service'

export function DashboardAdvicePanel({ dataset, dashboard, columns, rows, filterState, onFilterSelect, onSaveInsightEdit, periodAnalysis }: {
  dataset: Dataset
  dashboard: Dashboard
  columns: DatasetColumn[]
  rows: DatasetRow[]
  filterState: ActiveFilterState
  onFilterSelect: (selection: ChartFilterSelection[]) => void
  onSaveInsightEdit?: (insightId: string, content: string) => Promise<boolean>
  periodAnalysis?: InsightPeriodAnalysis | null
}) {
  const [mode, setMode] = useState<'auto' | 'ai'>('auto')
  const [showAllAutoInsights, setShowAllAutoInsights] = useState(false)
  const [aiAdvice, setAiAdvice] = useState(() => dashboard.insightEdits?.['ai-advice'] ?? '')
  const [aiAdviceBeforeEdit, setAiAdviceBeforeEdit] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [editingInsightId, setEditingInsightId] = useState<string | null>(null)
  const [insightDraft, setInsightDraft] = useState('')
  const [editingAiAdvice, setEditingAiAdvice] = useState(false)
  const [savingInsight, setSavingInsight] = useState(false)
  const autoInsights = useMemo(
    () => buildAutoInsights({ ...dataset, rows, rowCount: rows.length }),
    [dataset, rows],
  )
  const visibleAutoInsights = showAllAutoInsights ? autoInsights : autoInsights.slice(0, 4)
  const sourceCharts = dashboard.widgets.filter((widget): widget is ChartWidgetConfig => widget.kind === 'chart' && widget.visible)
  const hasApiKey = typeof window !== 'undefined' && Boolean(window.sessionStorage.getItem(GEMINI_KEY_STORAGE))
  const savedAiAdvice = dashboard.insightEdits?.['ai-advice'] ?? ''

  async function saveInsightEdit(id: string, value: string) {
    if (!onSaveInsightEdit || !value.trim()) return
    setSavingInsight(true)
    try {
      if (await onSaveInsightEdit(id, value)) {
        setEditingInsightId(null)
        setEditingAiAdvice(false)
      }
    } finally {
      setSavingInsight(false)
    }
  }

  async function generateAiAdvice() {
    const apiKey = window.sessionStorage.getItem(GEMINI_KEY_STORAGE)
    if (!apiKey || editingAiAdvice) return
    setBusy(true)
    setError('')
    // Keep the last successful advice visible until a replacement succeeds.
    // Let React paint the loading state before local aggregation starts.
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0))
    try {
      setAiAdvice(await requestAiDashboardAdvice(
        { ...dataset, rows, rowCount: rows.length },
        dashboard,
        apiKey,
        undefined,
        periodAnalysis ?? undefined,
      ))
      setEditingAiAdvice(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'AI gagal membuat saran. Coba lagi nanti.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="insight-advice-panel rounded-2xl border bg-card p-4 sm:p-5" aria-label="Insight dan rekomendasi dashboard">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold text-primary"><Lightbulb className="size-4 text-brand" /> Insight & saran</h2>
          <p className="mt-1 text-[11px] text-muted-foreground" data-export-exclude>Temuan berbasis data, konteks, batasan, dan langkah yang bisa ditindaklanjuti.</p>
        </div>
        <div className="flex rounded-lg border p-0.5" role="group" aria-label="Mode saran" data-export-exclude>
          <button type="button" aria-pressed={mode === 'auto'} onClick={() => setMode('auto')} className={`rounded-md px-2.5 py-1.5 text-xs font-medium ${mode === 'auto' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary'}`}>Auto</button>
          <button type="button" aria-pressed={mode === 'ai'} onClick={() => setMode('ai')} className={`rounded-md px-2.5 py-1.5 text-xs font-medium ${mode === 'ai' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary'}`}>AI</button>
        </div>
      </div>

      {mode === 'auto' ? (
        <>
        <div className="insight-auto-grid mt-4">
          {visibleAutoInsights.map((generatedInsight, index) => {
            const insightId = insightOverrideId(generatedInsight)
            const insight = dashboard.insightEdits?.[insightId] ?? generatedInsight
            const source = findInsightSourceChart(generatedInsight, columns, sourceCharts)
            const evidence = source ? null : buildInsightEvidence(generatedInsight, dataset, rows)
            const editing = editingInsightId === insightId
            return (
              <article key={insightId} className="rounded-lg border bg-background p-3">
                {editing ? (
                  <div className="space-y-2" data-export-exclude>
                    <label htmlFor={`auto-insight-${index}`} className="text-xs font-semibold text-primary">Edit insight</label>
                    <textarea
                      id={`auto-insight-${index}`}
                      value={insightDraft}
                      onChange={(event) => setInsightDraft(event.target.value)}
                      rows={8}
                      className="w-full resize-y rounded-lg border bg-card p-2.5 text-xs leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="ghost" onClick={() => setEditingInsightId(null)} disabled={savingInsight}><X className="size-3.5" />Batal</Button>
                      <Button size="sm" onClick={() => void saveInsightEdit(insightId, insightDraft)} disabled={savingInsight || !insightDraft.trim()}>
                        <Save className="size-3.5" />{savingInsight ? 'Menyimpan…' : 'Simpan'}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <InsightStructuredText text={insight} compact className="text-xs leading-normal" />
                    {onSaveInsightEdit ? (
                      <div className="mt-2 flex justify-end" data-export-exclude>
                        <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => { setInsightDraft(insight); setEditingInsightId(insightId) }}>
                          <Pencil className="size-3" />Edit insight
                        </Button>
                      </div>
                    ) : null}
                  </>
                )}
                {source ? (
                  <details className="insight-source-details mt-2">
                    <summary><span>Grafik pendukung</span><span className="insight-source-name">{source.title}</span></summary>
                    <div className="insight-source-chart mt-2 overflow-hidden">
                      <ChartRenderer config={source} columns={columns} rows={rows} filterState={filterState} onFilterSelect={onFilterSelect} />
                    </div>
                  </details>
                ) : evidence ? (
                  <details className="mt-2 rounded-lg border bg-card/50 p-2">
                    <summary className="cursor-pointer text-[11px] font-medium text-primary">
                      Bukti baris data · {evidence.samples.length} contoh dari {evidence.totalMatchingRows.toLocaleString('id-ID')} baris
                    </summary>
                    <p className="mt-2 text-[10px] text-muted-foreground">{evidence.summary} Sumber: {evidence.sourceName}</p>
                    <div className="mt-2 overflow-x-auto rounded-md border bg-background">
                      <table className="w-full min-w-max border-collapse text-[10px]">
                        <thead><tr className="border-b bg-muted/50 text-left">
                          {evidence.columns.map((column) => <th key={column} className="whitespace-nowrap px-2 py-1.5 font-semibold text-muted-foreground">{column}</th>)}
                        </tr></thead>
                        <tbody>{evidence.samples.map((sample) => (
                          <tr key={sample.key} className="border-b last:border-0">
                            {sample.values.map((value, cellIndex) => <td key={cellIndex} className="whitespace-nowrap px-2 py-1.5">{value}</td>)}
                          </tr>
                        ))}</tbody>
                      </table>
                    </div>
                    <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">{evidence.method}</p>
                  </details>
                ) : <p className="mt-2 text-[10px] text-muted-foreground">Sumber baris belum dapat dipetakan otomatis untuk temuan ini.</p>}
              </article>
            )
          })}
        </div>
        {autoInsights.length > 4 ? (
          <div className="mt-3 flex justify-center" data-export-exclude>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setShowAllAutoInsights((value) => !value)}
              aria-expanded={showAllAutoInsights}
              className="text-xs"
            >
              {showAllAutoInsights ? 'Tampilkan lebih sedikit' : `Lihat ${autoInsights.length - 4} temuan lainnya`}
              <ChevronDown className={showAllAutoInsights ? 'size-3.5 rotate-180 transition-transform' : 'size-3.5 transition-transform'} />
            </Button>
          </div>
        ) : null}
        </>
      ) : (
        <div className="mt-3 space-y-3" data-export-exclude>
          <p className="text-xs text-muted-foreground">AI mengirim ringkasan agregat ke Gemini saat Anda meminta analisis. Baris mentah tidak dikirim.</p>
          {!hasApiKey ? (
            <Button asChild variant="outline" size="sm"><Link to="/settings"><BrainCircuit className="size-4" /> Atur API key</Link></Button>
          ) : (
            <Button size="sm" onClick={() => void generateAiAdvice()} disabled={busy || editingAiAdvice}>
              {busy ? <LoaderCircle className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              {busy ? 'Menganalisis…' : 'Buat insight AI'}
            </Button>
          )}
          {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
          {aiAdvice || editingAiAdvice ? (
            <div className="space-y-2 rounded-lg border bg-secondary/40 p-3">
              {editingAiAdvice ? (
                <>
                  <label htmlFor="ai-insight-editor" className="text-xs font-semibold text-primary">Edit hasil Insight AI</label>
                  <textarea
                    id="ai-insight-editor"
                    value={aiAdvice}
                    onChange={(event) => setAiAdvice(event.target.value)}
                    rows={9}
                    className="w-full resize-y rounded-lg border bg-background p-3 font-sans text-xs leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  />
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="ghost" onClick={() => { setAiAdvice(aiAdviceBeforeEdit); setEditingAiAdvice(false) }} disabled={savingInsight}><X className="size-3.5" />Batal</Button>
                    <Button size="sm" onClick={() => void saveInsightEdit('ai-advice', aiAdvice)} disabled={savingInsight || !aiAdvice.trim()}>
                      <Save className="size-3.5" />{savingInsight ? 'Menyimpan…' : 'Simpan insight AI'}
                    </Button>
                  </div>
                </>
              ) : (
                <>
                  <pre className="max-h-72 overflow-auto whitespace-pre-wrap font-sans text-xs leading-normal">{aiAdvice}</pre>
                  {onSaveInsightEdit ? (
                    <div className="flex justify-end gap-2" data-export-exclude>
                      {aiAdvice !== savedAiAdvice ? (
                        <Button size="sm" onClick={() => void saveInsightEdit('ai-advice', aiAdvice)} disabled={savingInsight}>
                          <Save className="size-3.5" />Simpan insight AI
                        </Button>
                      ) : null}
                      <Button size="sm" variant="outline" onClick={() => { setAiAdviceBeforeEdit(aiAdvice); setEditingAiAdvice(true) }} disabled={busy}>
                        <Pencil className="size-3.5" />Edit insight
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          ) : null}
          {aiAdvice && sourceCharts.length > 0 ? (
            <details className="insight-source-details">
              <summary><span>Lihat grafik dashboard</span><span className="insight-source-name">{sourceCharts.length} grafik</span></summary>
              <div className="mt-2 grid gap-3">
                {sourceCharts.map((chart) => (
                  <div key={chart.id} className="rounded-md border bg-card p-2">
                    <p className="mb-1 text-[10px] font-medium text-muted-foreground">{chart.title}</p>
                    <div className="insight-source-chart overflow-hidden"><ChartRenderer config={chart} columns={columns} rows={rows} filterState={filterState} onFilterSelect={onFilterSelect} /></div>
                  </div>
                ))}
              </div>
            </details>
          ) : null}
        </div>
      )}
    </section>
  )
}
