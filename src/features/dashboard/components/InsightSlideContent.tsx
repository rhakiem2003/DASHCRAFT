import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  BarChart3,
  Boxes,
  CheckCircle2,
  Database,
  Gauge,
  LayoutDashboard,
  Lightbulb,
  ListOrdered,
  MousePointerClick,
  Presentation,
  Pencil,
  Quote,
  Receipt,
  RotateCcw,
  Save,
  X,
  Sigma,
  Sparkles,
  TriangleAlert,
  Wallet,
  CalendarDays,
} from 'lucide-react'
import type { DatasetRow } from '@/domain/dataset.types'
import type { ComparisonType, KpiWidgetConfig } from '@/domain/dashboard.types'
import { Button } from '@/components/ui/button'
import { formatNumber } from '@/lib/formatters'
import { computeKpiMetric, getAggregationLabel } from '@/services/aggregation.service'
import { findDatasetColumn, validateKpiConfig } from '@/services/widget-validation'
import {
  CHART_TYPE_LABELS,
  type InsightDeckData,
  type InsightSlide,
} from '@/services/insight-deck.service'
import { ChartRenderer } from '../charts/ChartRenderer'
import { DashboardAdvicePanel } from './DashboardAdvicePanel'
import { InsightStructuredText } from './InsightStructuredText'
import { buildInsightEvidence, type InsightEvidence } from '@/services/insight-evidence.service'

const COMPARISON_LABELS: Record<Exclude<ComparisonType, 'none'>, string> = {
  period: 'Bandingkan periode',
  category: 'Kategori kedua',
  segment: 'Segmen A vs B',
  target: 'Target',
}

function KpiTile({ widget, rows, columns }: { widget: KpiWidgetConfig; rows: DatasetRow[]; columns: InsightDeckData['dataset']['columns'] }) {
  const field = findDatasetColumn(columns, widget.fieldId)
  const secondaryField = findDatasetColumn(columns, widget.secondaryFieldId)
  const problems = validateKpiConfig(widget, columns)
  const value = problems.length === 0 ? computeKpiMetric(rows, widget.metric, field, secondaryField) : 0
  const valueText = formatNumber(value, widget.numberFormat)
  const fieldName = field?.displayName ?? ''
  const Icon = widget.metric === 'count' ? ListOrdered
    : widget.metric === 'average' || widget.metric === 'rate' ? Gauge
      : widget.metric === 'margin' ? Wallet
        : /revenue|pendapatan|amount|sales|penjualan/i.test(fieldName) ? Wallet
          : /cost|biaya|expense/i.test(fieldName) ? Receipt
            : /quantity|qty|jumlah|unit/i.test(fieldName) ? Boxes
              : Sigma
  return (
    <article className="insight-kpi-tile">
      <p className="flex min-w-0 items-center gap-2 text-[11px] font-medium text-muted-foreground">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"><Icon className="size-3.5" /></span>
        <span className="truncate" title={widget.title}>{widget.title}</span>
      </p>
      {problems.length === 0 ? (
        <strong title={valueText}>{valueText}</strong>
      ) : (
        <span className="flex items-start gap-1.5 text-xs text-warning"><TriangleAlert className="mt-px size-3.5 shrink-0" />{problems[0]}</span>
      )}
    </article>
  )
}

function CoverSlide({ deck }: { deck: InsightDeckData }) {
  const { dashboard, dataset, rows, kpis, activeFilterCount, totalSlides, totalFindings, onStart } = deck
  const chartsCount = dashboard.widgets.filter((widget) => widget.kind === 'chart' && widget.visible).length
  return (
    <>
      <section className="insight-hero">
        <div className="relative z-10">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-white/75"><Presentation className="size-4" />Presentasi insight</p>
          <h1 className="mt-3 max-w-4xl text-3xl font-semibold tracking-tight sm:text-4xl">{dashboard.name}</h1>
          <p className="mt-2 max-w-2xl text-sm text-white/80">Cerita di balik angka — {totalSlides} slide dengan bukti visual yang bisa difilter langsung dan diputar otomatis.</p>
          <div className="mt-5 flex flex-wrap gap-2 text-xs text-white/90">
            <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5">{rows.length.toLocaleString('id-ID')} baris dianalisis</span>
            <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5">{totalFindings} temuan otomatis</span>
            {activeFilterCount > 0 ? <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1.5">{activeFilterCount} filter aktif</span> : null}
          </div>
          {totalSlides > 1 ? (
            <button type="button" className="insight-hero-cta" onClick={onStart}>Mulai presentasi<ArrowRight className="size-4" /></button>
          ) : null}
        </div>
        <Lightbulb className="insight-hero-art" aria-hidden="true" />
      </section>
      {kpis.length > 0 ? (
        <div className="insight-kpi-band" aria-label="KPI utama dashboard">
          {kpis.map((widget) => <KpiTile key={widget.id} widget={widget} rows={rows} columns={dataset.columns} />)}
        </div>
      ) : (
        <div className="insight-summary-grid">
          <article className="insight-summary-card"><Database className="size-4 text-brand" /><p>Baris data</p><strong>{rows.length.toLocaleString('id-ID')}</strong><span>tercakup dalam analisis ini</span></article>
          <article className="insight-summary-card"><Lightbulb className="size-4 text-brand" /><p>Temuan otomatis</p><strong>{totalFindings}</strong><span>diringkas dari profil data</span></article>
          <article className="insight-summary-card"><BarChart3 className="size-4 text-brand" /><p>Grafik sumber</p><strong>{chartsCount}</strong><span>menjadi bukti visual presentasi</span></article>
        </div>
      )}
    </>
  )
}

function FindingSlide({ slide, deck }: { slide: Extract<InsightSlide, { kind: 'finding' }>; deck: InsightDeckData }) {
  const { dataset, rows, filterState, onFilterSelect, totalFindings, onSaveInsightEdit } = deck
  const evidence = buildInsightEvidence(slide.evidenceText, dataset, rows)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(slide.text)
  const [saving, setSaving] = useState(false)

  async function saveEdit() {
    if (!onSaveInsightEdit || !draft.trim()) return
    setSaving(true)
    try {
      if (await onSaveInsightEdit(slide.id, draft)) setEditing(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="insight-slide-eyebrow"><Quote className="size-3.5" />Temuan {slide.number} dari {totalFindings}</p>
        {onSaveInsightEdit && !editing ? (
          <Button type="button" size="sm" variant="outline" onClick={() => { setDraft(slide.text); setEditing(true) }} data-export-exclude>
            <Pencil className="size-3.5" />Edit insight
          </Button>
        ) : null}
      </div>
      {editing ? (
        <div className="space-y-2 rounded-xl border border-brand/30 bg-brand/5 p-3" data-export-exclude>
          <label className="text-xs font-semibold text-primary" htmlFor={`edit-${slide.id}`}>Edit isi insight</label>
          <textarea
            id={`edit-${slide.id}`}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            rows={9}
            className="w-full resize-y rounded-lg border bg-background p-3 text-sm leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring"
            placeholder="Tulis temuan, konteks, arti, batasan, dan tindakan…"
          />
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => { setDraft(slide.text); setEditing(false) }} disabled={saving}>
              <X className="size-3.5" />Batal
            </Button>
            <Button type="button" size="sm" onClick={() => void saveEdit()} disabled={saving || !draft.trim()}>
              <Save className="size-3.5" />{saving ? 'Menyimpan…' : 'Simpan insight'}
            </Button>
          </div>
        </div>
      ) : (
        <InsightStructuredText text={slide.text} className="insight-finding-text" />
      )}
      {slide.chart ? (
        <figure className="insight-evidence">
          <figcaption className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-primary">Bukti visual · {slide.chart.title}</span>
            <span className="flex items-center gap-1 text-[10px] text-muted-foreground"><MousePointerClick className="size-3" />Klik grafik untuk memfilter seluruh presentasi</span>
          </figcaption>
          <div className="insight-slide-chart overflow-hidden">
            <ChartRenderer config={slide.chart} columns={dataset.columns} rows={rows} filterState={filterState} onFilterSelect={onFilterSelect} />
          </div>
        </figure>
      ) : (
        <FindingSourceEvidence evidence={evidence} />
      )}
    </>
  )
}

function FindingSourceEvidence({ evidence }: { evidence: InsightEvidence | null }) {
  if (!evidence) return null

  return (
    <section className="insight-evidence space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-primary">Bukti dari baris dataset</h3>
          <p className="mt-1 text-xs text-muted-foreground">{evidence.summary}</p>
          <p className="mt-1 text-[10px] text-muted-foreground">Sumber data: {evidence.sourceName}</p>
        </div>
        <span className="rounded-full border bg-background px-2.5 py-1 text-[10px] text-muted-foreground">
          {evidence.samples.length} contoh baris
        </span>
      </div>
      <div className="overflow-x-auto rounded-lg border bg-background">
        <table className="w-full min-w-max border-collapse text-xs">
          <thead>
            <tr className="border-b bg-muted/50 text-left">
              {evidence.columns.map((column) => (
                <th key={column} className="whitespace-nowrap px-3 py-2 font-semibold text-muted-foreground">{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {evidence.samples.map((sample) => (
              <tr key={sample.key} className="border-b last:border-0">
                {sample.values.map((value, index) => (
                  <td key={index} className={index === 0 ? 'max-w-56 whitespace-normal px-3 py-2 font-medium text-primary' : 'max-w-56 whitespace-nowrap px-3 py-2 text-foreground'}>
                    <span title={value}>{value}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[10px] leading-relaxed text-muted-foreground">{evidence.method}</p>
      <p className="text-[10px] text-muted-foreground">
        Ditampilkan {evidence.samples.length} contoh dari {evidence.totalMatchingRows.toLocaleString('id-ID')} baris yang sesuai; bukan seluruh isi dataset.
      </p>
    </section>
  )
}

function PeriodAnalysisSlide({ slide }: { slide: Extract<InsightSlide, { kind: 'period' }> }) {
  const analysis = slide.analysis
  const aggregationLabel = analysis.metricMode === 'average' ? 'Rata-rata' : 'Total'
  const metricLabel = aggregationLabel + ' ' + analysis.metricLabel
  const formatChange = (value: number | null, pct: number | null) => {
    if (value === null) return '—'
    const sign = value > 0 ? '+' : value < 0 ? '−' : ''
    return sign + formatNumber(Math.abs(value)) + (pct === null ? '' : ' (' + (pct > 0 ? '+' : pct < 0 ? '−' : '') + formatNumber(Math.abs(pct)) + '%)')
  }
  const formatValue = (value: number | null) => value === null ? '—' : formatNumber(value)
  const netChangeText = analysis.netChange === null
    ? 'Belum ada dua periode terukur untuk dibandingkan.'
    : formatChange(analysis.netChange, analysis.netChangePct) + ' dari periode awal ke akhir.'

  return (
    <>
      <p className="insight-slide-eyebrow"><CalendarDays className="size-3.5" />Analisis tiap periode · {analysis.mode === 'month' ? 'Bulanan' : 'Harian'}</p>
      <h2 className="text-xl font-semibold tracking-tight text-primary sm:text-2xl">{analysis.rangeLabel}</h2>
      <p className="text-xs text-muted-foreground">{metricLabel} berdasarkan kolom {analysis.dateLabel}. Nilai dihitung ulang dari baris yang sedang masuk cakupan filter. Rentang persis: {analysis.selectedRangeLabel}.</p>

      <div className="insight-closing-stats">
        <article className="insight-summary-card"><CalendarDays className="size-4 text-brand" /><p>Periode diperiksa</p><strong>{analysis.buckets.length.toLocaleString('id-ID')}</strong><span>{analysis.missingBucketCount} periode tanpa baris</span></article>
        <article className="insight-summary-card"><BarChart3 className="size-4 text-brand" /><p>Tren antarperiode</p><strong className="text-base sm:text-lg">{analysis.trendLabel}</strong><span>{analysis.increaseCount} naik · {analysis.decreaseCount} turun · {analysis.stableCount} stabil</span></article>
        <article className="insight-summary-card"><BarChart3 className="size-4 text-brand" /><p>Perubahan bersih</p><strong>{analysis.netChange === null ? '—' : formatChange(analysis.netChange, analysis.netChangePct)}</strong><span>{netChangeText}</span></article>
        <article className="insight-summary-card"><Database className="size-4 text-brand" /><p>Coverage metrik</p><strong>{formatNumber(analysis.coveragePct)}%</strong><span>{analysis.validRows.toLocaleString('id-ID')} nilai valid dari {analysis.datedRows.toLocaleString('id-ID')} baris bertanggal</span></article>
      </div>

      <div className="insight-evidence">
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg border bg-background p-3">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Periode tertinggi</span>
            <p className="mt-1 text-sm font-semibold text-primary">{analysis.highest?.label ?? 'Belum tersedia'}</p>
            <p className="text-xs text-muted-foreground">{formatValue(analysis.highest?.value ?? null)}</p>
          </div>
          <div className="rounded-lg border bg-background p-3">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Periode terendah</span>
            <p className="mt-1 text-sm font-semibold text-primary">{analysis.lowest?.label ?? 'Belum tersedia'}</p>
            <p className="text-xs text-muted-foreground">{formatValue(analysis.lowest?.value ?? null)}</p>
          </div>
          <div className="rounded-lg border bg-background p-3">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Kenaikan terbesar vs periode sebelumnya</span>
            <p className="mt-1 text-sm font-semibold text-primary">{analysis.largestIncrease?.label ?? 'Belum tersedia'}</p>
            <p className="text-xs text-muted-foreground">{formatChange(analysis.largestIncrease?.delta ?? null, analysis.largestIncrease?.changePct ?? null)}</p>
          </div>
          <div className="rounded-lg border bg-background p-3">
            <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Penurunan terbesar vs periode sebelumnya</span>
            <p className="mt-1 text-sm font-semibold text-primary">{analysis.largestDecrease?.label ?? 'Belum tersedia'}</p>
            <p className="text-xs text-muted-foreground">{formatChange(analysis.largestDecrease?.delta ?? null, analysis.largestDecrease?.changePct ?? null)}</p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-primary">Rincian seluruh periode</h3>
            <p className="text-[10px] text-muted-foreground">Perubahan dibandingkan dengan periode kalender tepat sebelumnya.</p>
          </div>
          <span className="rounded-full border bg-background px-2.5 py-1 text-[10px] text-muted-foreground">{analysis.buckets.length.toLocaleString('id-ID')} baris periode</span>
        </div>
        <div className="mt-2 max-h-[430px] overflow-auto rounded-lg border bg-background">
          <table className="w-full min-w-[650px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-secondary text-[10px] uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-semibold">Periode</th>
                <th className="px-3 py-2 text-right font-semibold">{metricLabel}</th>
                <th className="px-3 py-2 text-right font-semibold">Baris</th>
                <th className="px-3 py-2 text-right font-semibold">Coverage</th>
                <th className="px-3 py-2 text-right font-semibold">Perubahan</th>
              </tr>
            </thead>
            <tbody>
              {analysis.buckets.map((bucket) => (
                <tr key={bucket.key} className="border-t border-border/70 hover:bg-secondary/40">
                  <td className="whitespace-nowrap px-3 py-2 font-medium text-primary">{bucket.label}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatValue(bucket.value)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{bucket.rows.toLocaleString('id-ID')}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{bucket.rows > 0 ? formatNumber(bucket.coveragePct) + '%' : '—'}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatChange(bucket.delta, bucket.changePct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
          {analysis.missingBucketCount > 0 ? `${analysis.missingBucketCount} periode tidak memiliki baris sama sekali. Nilai “—” berarti tidak ada nilai metrik valid, bukan nol.` : 'Setiap periode dalam rentang memiliki baris bertanggal.'}
          {analysis.partialStartPeriod || analysis.partialEndPeriod ? ` Perhatian: ${analysis.partialStartPeriod && analysis.partialEndPeriod ? 'bulan pertama dan terakhir' : analysis.partialStartPeriod ? 'bulan pertama' : 'bulan terakhir'} adalah periode parsial sesuai tanggal rentang yang dipilih; angkanya bukan total sebulan penuh.` : ''}
          {analysis.truncated ? ' Tampilan harian dibatasi pada 1.500 periode; pilih Bulan untuk rentang yang lebih panjang.' : ''}
        </p>
      </div>
    </>
  )
}

function VisualSlide({ slide, deck }: { slide: Extract<InsightSlide, { kind: 'visual' }>; deck: InsightDeckData }) {
  const { dataset, rows, filterState, onFilterSelect } = deck
  const chart = slide.chart
  const category = findDatasetColumn(dataset.columns, chart.categoryFieldId)
  const value = findDatasetColumn(dataset.columns, chart.valueFieldId)
  const series = findDatasetColumn(dataset.columns, chart.seriesFieldId)
  const comparison = chart.comparisonType && chart.comparisonType !== 'none' ? COMPARISON_LABELS[chart.comparisonType] : null
  return (
    <>
      <p className="insight-slide-eyebrow"><BarChart3 className="size-3.5" />Lampiran visual · {CHART_TYPE_LABELS[chart.chartType]}</p>
      <h2 className="text-xl font-semibold tracking-tight text-primary sm:text-2xl">{chart.title}</h2>
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        {category ? <span className="rounded-full border bg-card px-2.5 py-1 text-muted-foreground">Dimensi: {category.displayName}</span> : null}
        {value ? <span className="rounded-full border bg-card px-2.5 py-1 text-muted-foreground">Nilai: {value.displayName}</span> : null}
        <span className="rounded-full border bg-card px-2.5 py-1 text-muted-foreground">Agregasi: {getAggregationLabel(chart.aggregation)}</span>
        {series ? <span className="rounded-full border bg-card px-2.5 py-1 text-muted-foreground">Seri: {series.displayName}</span> : null}
        {comparison ? <span className="rounded-full border border-brand/40 bg-brand-soft px-2.5 py-1 font-medium text-brand">{comparison}</span> : null}
      </div>
      <figure className="insight-evidence">
        <div className="insight-slide-chart overflow-hidden">
          <ChartRenderer config={chart} columns={dataset.columns} rows={rows} filterState={filterState} onFilterSelect={onFilterSelect} />
        </div>
        <figcaption className="mt-2 flex items-center gap-1 text-[10px] text-muted-foreground"><MousePointerClick className="size-3" />Klik batang, titik, atau irisan untuk memfilter seluruh presentasi. Klik lagi untuk melepas.</figcaption>
      </figure>
    </>
  )
}

function AdviceSlide({ deck }: { deck: InsightDeckData }) {
  return (
    <>
      <p className="insight-slide-eyebrow"><Sparkles className="size-3.5" />Saran & langkah berikutnya</p>
      <DashboardAdvicePanel
        dataset={deck.dataset}
        dashboard={deck.dashboard}
        onSaveInsightEdit={deck.onSaveInsightEdit}
        columns={deck.dataset.columns}
        rows={deck.rows}
        filterState={deck.filterState}
        onFilterSelect={deck.onFilterSelect}
        periodAnalysis={deck.periodAnalysis}
      />
    </>
  )
}

function ClosingSlide({ deck }: { deck: InsightDeckData }) {
  const { dashboard, dataset, rows, activeFilterCount, onResetFilters, totalFindings } = deck
  const emptyCells = dataset.columns.reduce((sum, column) => sum + column.nullCount, 0)
  const mismatches = dataset.columns.reduce((sum, column) => sum + column.typeMismatchCount, 0)
  const chartsCount = dashboard.widgets.filter((widget) => widget.kind === 'chart' && widget.visible).length
  const actions: Array<{ tone: 'warning' | 'info' | 'ok'; text: string }> = []
  if (emptyCells > 0) actions.push({ tone: 'warning', text: `${formatNumber(emptyCells)} sel kosong — bersihkan sebelum membandingkan total antar kategori.` })
  if (mismatches > 0) actions.push({ tone: 'warning', text: `${formatNumber(mismatches)} nilai tidak cocok dengan tipe kolomnya — tinjau badge peringatan di Data & preview.` })
  if (dataset.warnings.length > 0) actions.push({ tone: 'warning', text: `${dataset.warnings.length} peringatan impor tercatat pada dataset ini.` })
  if (activeFilterCount > 0) actions.push({ tone: 'info', text: `${activeFilterCount} filter aktif mempersempit analisis ini — reset untuk melihat gambaran penuh.` })
  if (actions.length === 0) actions.push({ tone: 'ok', text: 'Data bersih dan siap dipresentasikan. Buka dashboard untuk berbagi, atau ekspor laporannya.' })
  return (
    <>
      <p className="insight-slide-eyebrow"><CheckCircle2 className="size-3.5" />Penutup</p>
      <h2 className="text-xl font-semibold tracking-tight text-primary sm:text-2xl">Ringkasan & langkah berikutnya</h2>
      <div className="insight-closing-stats">
        <article className="insight-summary-card"><Database className="size-4 text-brand" /><p>Baris dianalisis</p><strong>{rows.length.toLocaleString('id-ID')}</strong><span>dari {dataset.rowCount.toLocaleString('id-ID')} baris dataset</span></article>
        <article className="insight-summary-card"><Lightbulb className="size-4 text-brand" /><p>Temuan</p><strong>{totalFindings}</strong><span>disampaikan dalam presentasi ini</span></article>
        <article className="insight-summary-card"><BarChart3 className="size-4 text-brand" /><p>Grafik sumber</p><strong>{chartsCount}</strong><span>siap ditelusuri ulang</span></article>
        <article className="insight-summary-card"><MousePointerClick className="size-4 text-brand" /><p>Filter aktif</p><strong>{activeFilterCount}</strong><span>{activeFilterCount > 0 ? 'mempersempit analisis' : 'semua data tercakup'}</span></article>
      </div>
      <ul className="insight-action-list">
        {actions.map((action) => (
          <li key={action.text} className={`insight-action-${action.tone}`}>
            {action.tone === 'warning' ? <TriangleAlert className="size-4" /> : action.tone === 'ok' ? <CheckCircle2 className="size-4" /> : <ArrowRight className="size-4" />}
            <span>{action.text}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2" data-export-exclude>
        <Button asChild><Link to={`/builder/${dashboard.id}`}><LayoutDashboard className="size-4" />Buka dashboard</Link></Button>
        <Button asChild variant="outline"><Link to={`/data-preview/${dataset.id}`}><Database className="size-4" />Data & preview</Link></Button>
        {activeFilterCount > 0 ? <Button variant="ghost" onClick={onResetFilters}><RotateCcw className="size-4" />Reset filter</Button> : null}
      </div>
    </>
  )
}

export function InsightSlideContent({ slide, deck }: { slide: InsightSlide; deck: InsightDeckData }) {
  switch (slide.kind) {
    case 'cover':
      return <CoverSlide deck={deck} />
    case 'finding':
      return <FindingSlide slide={slide} deck={deck} />
    case 'period':
      return <PeriodAnalysisSlide slide={slide} />
    case 'advice':
      return <AdviceSlide deck={deck} />
    case 'visual':
      return <VisualSlide slide={slide} deck={deck} />
    case 'closing':
      return <ClosingSlide deck={deck} />
  }
}