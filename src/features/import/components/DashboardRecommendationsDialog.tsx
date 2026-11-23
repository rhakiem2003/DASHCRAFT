import { useMemo, useState } from 'react'
import { Check, ChevronRight, Layers3, Sparkles } from 'lucide-react'
import type { BentoPresetId } from '@/domain/dashboard.types'
import type { Dataset } from '@/domain/dataset.types'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { buildRecommendation } from '@/services/recommendation.service'
import { recommendBentoLayouts } from '@/services/dashboard-layout-recommendation.service'
import type { LayoutRecommendation } from '@/services/dashboard-layout-recommendation.service'
import { cn } from '@/lib/utils'

function MiniKpiCard({ label, value, change, isHero }: { label: string; value: string; change?: string; isHero?: boolean }) {
  return (
    <div className={cn(
      'flex flex-col justify-between rounded-md border p-1.5 transition-all shadow-2xs',
      isHero
        ? 'border-brand/40 bg-brand-soft/70 dark:bg-brand-soft/30'
        : 'border-border/60 bg-card'
    )}>
      <div className="flex items-center justify-between gap-1">
        <span className="truncate text-[8px] font-medium text-muted-foreground">{label}</span>
        {change ? (
          <span className="rounded bg-emerald-500/15 px-1 py-0.2 text-[7px] font-bold text-emerald-600 dark:text-emerald-400">
            {change}
          </span>
        ) : null}
      </div>
      <div className="mt-0.5 flex items-baseline justify-between">
        <span className={cn('font-bold tracking-tight text-foreground', isHero ? 'text-xs text-brand' : 'text-[11px]')}>
          {value}
        </span>
      </div>
      <svg className="mt-0.5 h-2.5 w-full text-brand opacity-70" viewBox="0 0 80 18" fill="none">
        <path d="M0 14 Q 15 4, 30 10 T 60 4 T 80 2" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
        <path d="M0 14 Q 15 4, 30 10 T 60 4 T 80 2 L 80 18 L 0 18 Z" fill="currentColor" fillOpacity="0.12" />
      </svg>
    </div>
  )
}

function MiniAreaChart({ title }: { title: string }) {
  return (
    <div className="flex h-full flex-col justify-between rounded-md border border-border/60 bg-card p-1.5 shadow-2xs">
      <div className="flex items-center justify-between text-[8px] font-semibold text-foreground">
        <span className="truncate">{title}</span>
        <span className="size-1 rounded-full bg-brand" />
      </div>
      <div className="relative mt-1 flex-1 min-h-[30px] w-full">
        <svg className="h-full w-full text-brand" viewBox="0 0 120 40" fill="none" preserveAspectRatio="none">
          <path d="M0 32 Q 25 12, 50 24 T 90 8 T 120 18" stroke="currentColor" strokeWidth="2" fill="none" />
          <path d="M0 32 Q 25 12, 50 24 T 90 8 T 120 18 L 120 40 L 0 40 Z" fill="currentColor" fillOpacity="0.18" />
          <line x1="0" y1="12" x2="120" y2="12" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="2 2" />
          <line x1="0" y1="26" x2="120" y2="26" stroke="currentColor" strokeOpacity="0.1" strokeDasharray="2 2" />
        </svg>
      </div>
    </div>
  )
}

function MiniBarChart({ title }: { title: string }) {
  return (
    <div className="flex h-full flex-col justify-between rounded-md border border-border/60 bg-card p-1.5 shadow-2xs">
      <span className="truncate text-[8px] font-semibold text-foreground">{title}</span>
      <div className="mt-1 flex h-[32px] items-end justify-between gap-1 px-1">
        <div className="w-1/5 rounded-t bg-brand/40 h-[45%]" />
        <div className="w-1/5 rounded-t bg-brand/70 h-[80%]" />
        <div className="w-1/5 rounded-t bg-brand h-[100%]" />
        <div className="w-1/5 rounded-t bg-brand/60 h-[60%]" />
        <div className="w-1/5 rounded-t bg-brand/85 h-[90%]" />
      </div>
    </div>
  )
}

function MiniDonutChart({ title }: { title: string }) {
  return (
    <div className="flex h-full flex-col justify-between rounded-md border border-border/60 bg-card p-1.5 shadow-2xs">
      <span className="truncate text-[8px] font-semibold text-foreground">{title}</span>
      <div className="mt-1 flex h-[32px] items-center justify-center">
        <svg className="size-8 -rotate-90 transform" viewBox="0 0 36 36">
          <circle cx="18" cy="18" r="14" fill="none" stroke="currentColor" className="text-muted/20" strokeWidth="5" />
          <circle cx="18" cy="18" r="14" fill="none" stroke="currentColor" className="text-brand" strokeWidth="5" strokeDasharray="55 100" />
          <circle cx="18" cy="18" r="14" fill="none" stroke="currentColor" className="text-emerald-500" strokeWidth="5" strokeDasharray="25 100" strokeDashoffset="-55" />
        </svg>
      </div>
    </div>
  )
}

function LayoutPreview({ preset }: { preset: BentoPresetId }) {
  if (preset === 'kpi-fokus') {
    return (
      <div className="mt-2.5 grid h-[115px] grid-cols-3 gap-1.5 rounded-lg border border-border/80 bg-secondary/30 p-1.5" aria-hidden="true">
        <div className="col-span-3 grid grid-cols-3 gap-1.5 h-[44px]">
          <MiniKpiCard label="Metrik Utama" value="Rp 128M" change="+14%" isHero />
          <MiniKpiCard label="Target" value="94.2%" change="+2%" />
          <MiniKpiCard label="Total Vol" value="1,420" />
        </div>
        <div className="col-span-2 h-[58px]">
          <MiniAreaChart title="Tren Evaluasi Utama" />
        </div>
        <div className="col-span-1 h-[58px]">
          <MiniDonutChart title="Komposisi" />
        </div>
      </div>
    )
  }

  if (preset === 'besar-atas') {
    return (
      <div className="mt-2.5 flex h-[115px] flex-col gap-1.5 rounded-lg border border-border/80 bg-secondary/30 p-1.5" aria-hidden="true">
        <div className="h-[58px] w-full">
          <MiniAreaChart title="Grafik Utama Tren & Arus Data" />
        </div>
        <div className="grid h-[44px] grid-cols-4 gap-1">
          <MiniKpiCard label="Pendapatan" value="Rp 84M" change="+8%" isHero />
          <MiniKpiCard label="Rata-rata" value="Rp 1.2M" />
          <MiniKpiCard label="Volume" value="842" />
          <MiniKpiCard label="Rasio" value="99.1%" />
        </div>
      </div>
    )
  }

  if (preset === 'besar-kiri') {
    return (
      <div className="mt-2.5 flex h-[115px] flex-col gap-1.5 rounded-lg border border-border/80 bg-secondary/30 p-1.5" aria-hidden="true">
        <div className="grid h-[44px] grid-cols-3 gap-1">
          <MiniKpiCard label="Kategori Utama" value="Rp 92M" change="+12%" isHero />
          <MiniKpiCard label="Volume" value="3,210" />
          <MiniKpiCard label="Pangsa" value="62.4%" />
        </div>
        <div className="grid h-[58px] grid-cols-3 gap-1.5">
          <div className="col-span-2 h-full">
            <MiniBarChart title="Distribusi Kategori Utama (Fokus Kiri)" />
          </div>
          <div className="col-span-1 h-full">
            <MiniDonutChart title="Proporsi" />
          </div>
        </div>
      </div>
    )
  }

  if (preset === 'besar-kanan') {
    return (
      <div className="mt-2.5 flex h-[115px] flex-col gap-1.5 rounded-lg border border-border/80 bg-secondary/30 p-1.5" aria-hidden="true">
        <div className="grid h-[44px] grid-cols-3 gap-1">
          <MiniKpiCard label="Total Vol" value="48.2k" isHero />
          <MiniKpiCard label="Efisiensi" value="98.1%" change="+4%" />
          <MiniKpiCard label="Indeks" value="1.42" />
        </div>
        <div className="grid h-[58px] grid-cols-3 gap-1.5">
          <div className="col-span-1 h-full">
            <MiniDonutChart title="Segmen" />
          </div>
          <div className="col-span-2 h-full">
            <MiniAreaChart title="Tren Pembanding (Fokus Kanan)" />
          </div>
        </div>
      </div>
    )
  }

  // default / balanced
  return (
    <div className="mt-2.5 flex h-[115px] flex-col gap-1.5 rounded-lg border border-border/80 bg-secondary/30 p-1.5" aria-hidden="true">
      <div className="grid h-[44px] grid-cols-3 gap-1">
        <MiniKpiCard label="Summary" value="Rp 45M" isHero />
        <MiniKpiCard label="Growth" value="+18.4%" change="+5%" />
        <MiniKpiCard label="Active" value="1,120" />
      </div>
      <div className="grid h-[58px] grid-cols-2 gap-1.5">
        <MiniAreaChart title="Tren Waktu" />
        <MiniBarChart title="Perbandingan Kategori" />
      </div>
    </div>
  )
}

function LayoutCard({
  recommendation,
  index,
  selected,
  onSelect,
}: {
  recommendation: LayoutRecommendation
  index: number
  selected: boolean
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={[
        'group relative flex min-h-[255px] min-w-0 flex-col rounded-xl border p-3.5 text-left outline-none transition-all shadow-2xs',
        'focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2',
        selected
          ? 'border-brand bg-brand-soft/50 ring-1 ring-brand/30 shadow-xs'
          : 'border-border bg-card hover:border-foreground/25 hover:bg-secondary/40',
      ].join(' ')}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Layout {index + 1}</span>
          <p className="mt-1 text-sm font-semibold leading-snug text-foreground">{recommendation.title}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">{recommendation.subtitle}</p>
        </div>
        <span className={selected
          ? 'flex size-5 shrink-0 items-center justify-center rounded-full bg-brand text-white'
          : 'flex size-5 shrink-0 items-center justify-center rounded-full border border-border text-transparent'
        }>
          <Check className="size-3" />
        </span>
      </div>
      <LayoutPreview preset={recommendation.preset} />
      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{recommendation.description}</p>
      <div className="mt-auto flex flex-wrap gap-1 pt-2">
        {recommendation.focus.slice(0, 4).map((item) => (
          <span key={item} className="rounded bg-secondary px-1.5 py-1 text-[9px] font-medium text-muted-foreground">{item}</span>
        ))}
      </div>
    </button>
  )
}

export function DashboardRecommendationsDialog({
  open,
  onOpenChange,
  dataset,
  onCreate,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  dataset: Dataset
  onCreate: (preset: BentoPresetId) => void
}) {
  const classified = useMemo(() => recommendBentoLayouts(dataset), [dataset])
  const content = useMemo(() => buildRecommendation(dataset), [dataset])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const selected = classified.recommendations.find((item) => item.id === selectedId) ?? classified.recommendations[0]

  function changeOpen(next: boolean) {
    if (!next) setSelectedId(null)
    onOpenChange(next)
  }

  function create() {
    if (!selected) return
    onCreate(selected.preset)
    changeOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-h-[min(90vh,900px)] overflow-y-auto sm:max-w-4xl">
        <DialogHeader className="pr-8">
          <div className="mb-1 flex items-center gap-2 text-brand">
            <Layers3 className="size-4" aria-hidden="true" />
            <span className="text-xs font-semibold">Rekomendasi layout Bento</span>
          </div>
          <DialogTitle className="text-xl tracking-tight">Pilih susunan dashboard untuk data Anda</DialogTitle>
          <DialogDescription className="max-w-2xl">
            Jenis data dikenali dari nama file dan nama kolom. Lima pola di bawah mengikuti susunan dashboard bisnis yang umum: KPI utama, tren, perbandingan kategori, dan detail transaksi atau operasional.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-y py-3 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{dataset.name}</span>
          <span className="rounded-md bg-brand-soft px-2 py-1 font-semibold text-brand">{classified.label}</span>
          <span>{dataset.rowCount.toLocaleString('id-ID')} baris</span>
          <span>{dataset.columns.length} kolom</span>
          <span>{content.kpis.length} KPI · {content.charts.length} visual</span>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {classified.recommendations.map((item, index) => (
            <LayoutCard
              key={item.id}
              recommendation={item}
              index={index}
              selected={selected?.id === item.id}
              onSelect={() => setSelectedId(item.id)}
            />
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-secondary/60 px-3 py-2.5">
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <Sparkles className="size-3.5 text-brand" />
            {content.kpis.length > 0
              ? `${content.kpis.length} KPI dan hingga ${content.charts.length} visual berbasis data disiapkan otomatis.`
              : 'Visual dipilih dari kolom yang tersedia; tidak ada KPI numerik yang cocok.'}
          </span>
          <span className="text-xs font-semibold text-foreground">
            {selected?.title ?? 'Pilih layout'}
          </span>
        </div>

        <div className="text-[10px] leading-relaxed text-muted-foreground">
          Dasar pola: <a className="underline underline-offset-2 hover:text-foreground" href="https://www.fanruan.com/id/dashboard/financial-dashboard" target="_blank" rel="noreferrer">financial dashboard</a>
          {' · '}<a className="underline underline-offset-2 hover:text-foreground" href="https://instacharts.io/dashboard-templates/sales-dashboard-template" target="_blank" rel="noreferrer">sales dashboard</a>
          {' · '}<a className="underline underline-offset-2 hover:text-foreground" href="https://www.smartsheet.com/content/how-to-create-inventory-dashboard" target="_blank" rel="noreferrer">inventory dashboard</a>
          {' · '}<a className="underline underline-offset-2 hover:text-foreground" href="https://www.zoho.com/analytics/insightshq/dashboard-design-best-practices.html" target="_blank" rel="noreferrer">dashboard design practices</a>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" onClick={() => changeOpen(false)}>Batal</Button>
          <Button onClick={create} disabled={!selected}>
            Gunakan layout ini
            <ChevronRight className="size-4" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
