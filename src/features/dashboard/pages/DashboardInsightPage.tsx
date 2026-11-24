import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Info,
  LoaderCircle,
  Keyboard,
  LayoutDashboard,
  LayoutGrid,
  Pause,
  Play,
  Presentation,
  RotateCcw,
  Sparkles,
} from 'lucide-react'
import { PageContainer } from '@/components/layout/PageContainer'
import { EmptyState } from '@/components/common/EmptyState'
import { LoadingState } from '@/components/common/LoadingState'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import { exportInsightDeckToPptx } from '@/services/insight-pptx-export.service'
import { useDashboardWorkspace } from '../hooks/useDashboardWorkspace'
import { makeDashboardThemeStyle, readDashboardThemeColors } from '@/services/dashboard-theme.service'
import {
  buildInsightSlides,
  insightSlideSnippet,
  INSIGHT_SLIDE_ICONS,
  INSIGHT_SLIDE_KIND_LABELS,
  type InsightDeckData,
} from '@/services/insight-deck.service'
import { InsightSlideContent } from '../components/InsightSlideContent'
import type { InsightPeriodMode } from '@/services/period-analysis.service'

const AUTOPLAY_MS = 8000

export function DashboardInsightPage() {
  const workspace = useDashboardWorkspace()
  const { dashboardId = '' } = useParams<{ dashboardId: string }>()
  const [theme] = useState(() => typeof window === 'undefined' ? 'blue' : window.localStorage.getItem(`dashcraft:theme:${dashboardId}`) ?? 'blue')
  const [themeColors] = useState(() => readDashboardThemeColors(dashboardId, theme))
  const [slideIndex, setSlideIndex] = useState(0)
  const [overview, setOverview] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [exportingPptx, setExportingPptx] = useState(false)
  const [periodMode, setPeriodMode] = useState<InsightPeriodMode>('auto')

  const { dashboard, dataset } = workspace
  const slides = useMemo(
    () => (dashboard && dataset
      ? buildInsightSlides(dashboard, dataset, workspace.filteredRows, periodMode, workspace.filterState)
      : []),
    [dashboard, dataset, workspace.filteredRows, workspace.filterState, periodMode],
  )
  const index = slides.length > 0 ? Math.min(slideIndex, slides.length - 1) : 0
  const current = slides[index]

  useEffect(() => {
    if (!playing || overview || slides.length < 2 || index >= slides.length - 1) return
    const timer = setTimeout(() => {
      setSlideIndex(index + 1)
      if (index + 1 >= slides.length - 1) setPlaying(false)
    }, AUTOPLAY_MS)
    return () => clearTimeout(timer)
  }, [playing, overview, index, slides.length])

  useEffect(() => {
    if (slides.length === 0) return
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const clamp = (next: number) => Math.max(0, Math.min(next, slides.length - 1))
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        setOverview(false)
        setPlaying(false)
        setSlideIndex((value) => clamp(value + 1))
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        setOverview(false)
        setPlaying(false)
        setSlideIndex((value) => clamp(value - 1))
      } else if (event.key === 'Home') {
        event.preventDefault()
        setOverview(false)
        setSlideIndex(0)
      } else if (event.key === 'End') {
        event.preventDefault()
        setOverview(false)
        setSlideIndex(slides.length - 1)
      } else if (event.key === 'Escape') {
        setOverview(false)
        setPlaying(false)
      } else if (event.key === 'g' || event.key === 'G') {
        setOverview((value) => !value)
        setPlaying(false)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [slides.length])

  if (workspace.hydrationStatus === 'loading') {
    return <PageContainer><LoadingState label="Memuat insight…" /></PageContainer>
  }

  if (!dashboard && workspace.hydrationStatus !== 'missing-dataset') {
    return <PageContainer><EmptyState icon={LayoutDashboard} title="Dashboard tidak ditemukan" description="Dashboard ini tidak ada di penyimpanan browser." action={<Button asChild><Link to="/dashboards">Dashboard Saya</Link></Button>} /></PageContainer>
  }

  if (!dashboard || !dataset || !current) {
    return <PageContainer><EmptyState icon={Info} title="Dataset tidak ditemukan" description="Insight membutuhkan dataset sumber dashboard. Unggah ulang data untuk melanjutkan." action={<Button asChild><Link to="/">Unggah file</Link></Button>} /></PageContainer>
  }

  function goTo(next: number) {
    setPlaying(false)
    setOverview(false)
    setSlideIndex(Math.max(0, Math.min(next, slides.length - 1)))
  }

  const deck: InsightDeckData = {
    dashboard,
    dataset,
    rows: workspace.filteredRows,
    filterState: workspace.filterState,
    onFilterSelect: workspace.selectChartFilters,
    kpis: workspace.kpiWidgets.filter((widget) => widget.visible),
    activeFilterCount: workspace.activeFilterCount,
    totalSlides: slides.length,
    totalFindings: slides.filter((slide) => slide.kind === 'finding').length,
    onStart: () => goTo(1),
    onResetFilters: workspace.resetFilters,
    onSaveInsightEdit: workspace.saveInsightEdit,
    periodMode,
    periodAnalysis: slides.find((slide) => slide.kind === 'period')?.analysis ?? null,
  }

  async function handleExportPptx() {
    setExportingPptx(true)
    try {
      await exportInsightDeckToPptx(deck, themeColors)
      toast.success('PowerPoint editable berhasil diunduh')
    } catch (cause) {
      toast.error('Ekspor PowerPoint gagal', {
        description: cause instanceof Error ? cause.message : 'Terjadi kesalahan saat menyusun file PPTX.',
      })
    } finally {
      setExportingPptx(false)
    }
  }

  return (
    <PageContainer wide>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <Button variant="ghost" size="sm" asChild className="-ml-2">
            <Link to={`/builder/${dashboard.id}`}><ArrowLeft className="size-4" />Dashboard</Link>
          </Button>
          <div className="mt-2">
            <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-brand"><Sparkles className="size-3.5" />Analisis dashboard</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-primary sm:text-3xl">Insight & Analisis</h1>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Temuan berbasis data, bukti visual, batasan analisis, dan tindakan yang bisa Anda tinjau serta edit.</p>
            <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
              <span className="rounded-full border bg-card px-2.5 py-1">{slides.filter((slide) => slide.kind === 'finding').length} temuan</span>
              <span className="rounded-full border bg-card px-2.5 py-1">{dashboard.widgets.filter((widget) => widget.kind === 'chart' && widget.visible).length} grafik sumber</span>
              {workspace.activeFilterCount > 0 ? <span className="rounded-full border border-brand/30 bg-brand-soft px-2.5 py-1 text-brand">{workspace.activeFilterCount} filter aktif</span> : null}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 rounded-lg border bg-card p-1" role="group" aria-label="Granularitas analisis periode">
            <span className="px-1.5 text-[10px] text-muted-foreground">Analisis per</span>
            {([
              { value: 'auto', label: 'Auto' },
              { value: 'month', label: 'Bulan' },
              { value: 'day', label: 'Tanggal' },
            ] as const).map((option) => (
              <button
                key={option.value}
                type="button"
                aria-pressed={periodMode === option.value}
                onClick={() => { setPeriodMode(option.value); setSlideIndex(0); setOverview(false); setPlaying(false) }}
                className={cn('rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors', periodMode === option.value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary')}
                title={option.value === 'auto' ? 'Pilih harian untuk rentang pendek dan bulanan untuk rentang panjang' : option.value === 'month' ? 'Bandingkan setiap bulan dalam rentang terpilih' : 'Bandingkan setiap tanggal dalam rentang terpilih'}
              >{option.label}</button>
            ))}
          </div>
          <Button variant="default" size="sm" onClick={() => void handleExportPptx()} disabled={exportingPptx}>
            {exportingPptx ? <LoaderCircle className="size-4 animate-spin" /> : <Download className="size-4" />}
            {exportingPptx ? 'Menyusun PPTX…' : 'Unduh PPTX editable'}
          </Button>
          <Button variant="ghost" size="sm" asChild className="-mr-2">
            <Link to={`/data-preview/${dataset.id}`}>Data & preview<ArrowRight className="size-4" /></Link>
          </Button>
        </div>
      </div>
      <div
        className="dashboard-workspace insight-deck mt-4"
        data-theme={theme}
        style={theme === 'custom' ? makeDashboardThemeStyle(themeColors) : undefined}
      >
        <div className="insight-deck-toolbar" data-export-exclude>
          <p className="mr-auto flex min-w-0 items-center gap-2 text-sm font-semibold text-white">
            <Presentation className="size-4 shrink-0 text-white/80" />
            <span className="truncate">Presentasi insight</span>
            <span className="insight-deck-counter">{overview ? `${slides.length} slide` : `Slide ${index + 1} / ${slides.length}`}</span>
            <span className="hidden min-w-0 truncate text-xs font-normal text-white/60 md:inline" title={dataset.sourceFileName}>{dataset.sourceFileName}</span>
          </p>
          {workspace.activeFilterCount > 0 ? (
            <button type="button" className="insight-deck-btn insight-deck-btn-wide" onClick={workspace.resetFilters} title="Reset semua filter" aria-label={`Reset ${workspace.activeFilterCount} filter aktif`}>
              <RotateCcw className="size-3.5" />{workspace.activeFilterCount} filter
            </button>
          ) : null}
          <button
            type="button"
            className={cn('insight-deck-btn', overview && 'insight-deck-btn-active')}
            aria-pressed={overview}
            aria-label="Ringkasan semua slide"
            title="Ringkasan semua slide (G)"
            onClick={() => { setOverview(!overview); setPlaying(false) }}
          ><LayoutGrid className="size-4" /></button>
          <button
            type="button"
            className={cn('insight-deck-btn', playing && 'insight-deck-btn-active')}
            aria-pressed={playing}
            aria-label={playing ? 'Jeda putar otomatis' : 'Putar otomatis'}
            title={playing ? 'Jeda putar otomatis' : 'Putar otomatis (8 detik per slide)'}
            disabled={slides.length < 2 || overview}
            onClick={() => {
              if (!playing && index >= slides.length - 1) setSlideIndex(0)
              setPlaying(!playing)
            }}
          >{playing ? <Pause className="size-4" /> : <Play className="size-4" />}</button>
          <button type="button" className="insight-deck-btn" aria-label="Slide sebelumnya" title="Slide sebelumnya (←)" disabled={overview || index === 0} onClick={() => goTo(index - 1)}><ChevronLeft className="size-4" /></button>
          <button type="button" className="insight-deck-btn" aria-label="Slide berikutnya" title="Slide berikutnya (→)" disabled={overview || index === slides.length - 1} onClick={() => goTo(index + 1)}><ChevronRight className="size-4" /></button>
        </div>

        <div className="insight-stage">
          {overview ? (
            <div className="insight-overview-grid">
              {slides.map((slide, position) => {
                const Icon = INSIGHT_SLIDE_ICONS[slide.kind]
                return (
                  <button key={slide.id} type="button" className="insight-overview-card" onClick={() => goTo(position)} aria-label={`Buka slide ${position + 1}: ${slide.label}`}>
                    <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-brand"><Icon className="size-3.5" />{String(position + 1).padStart(2, '0')} · {INSIGHT_SLIDE_KIND_LABELS[slide.kind]}</span>
                    <strong className="line-clamp-1 text-sm text-primary">{slide.label}</strong>
                    <span className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">{insightSlideSnippet(slide)}</span>
                  </button>
                )
              })}
            </div>
          ) : (
            <article key={current.id} className="insight-slide" role="group" aria-label={`Slide ${index + 1}: ${current.label}`}>
              <InsightSlideContent slide={current} deck={deck} />
              {playing ? <div className="insight-autoplay-bar" aria-hidden="true"><span key={index} /></div> : null}
            </article>
          )}
        </div>

        <div className="insight-deck-rail" role="group" aria-label="Daftar slide" data-export-exclude>
          {slides.map((slide, position) => (
            <button
              key={slide.id}
              type="button"
              onClick={() => goTo(position)}
              aria-current={!overview && position === index ? 'step' : undefined}
              className={cn('insight-rail-item', !overview && position === index && 'insight-rail-item-active')}
              title={`${position + 1}. ${slide.label}`}
            >
              <span className="insight-rail-number">{position + 1}</span>
              <span className="insight-rail-label">{slide.label}</span>
            </button>
          ))}
        </div>
        <p className="insight-deck-hint" data-export-exclude><Keyboard className="size-3.5" />← → berpindah slide · G ringkasan · Home/End awal/akhir · Esc keluar</p>
      </div>
    </PageContainer>
  )
}
