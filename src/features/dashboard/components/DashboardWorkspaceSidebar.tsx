import { useMemo, useRef, useState } from 'react'
import { BarChart3, ImagePlus, LineChart, Palette, Pencil, Pin, PinOff, PanelLeftOpen, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import type { ChartRecommendation, ChartSpec, DashboardBackground } from '@/domain/dashboard.types'
import type { Dataset } from '@/domain/dataset.types'
import type { ActiveFilterState, DashboardFilterConfig } from '@/domain/filter.types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { AddVisualDialog } from './AddVisualDialog'
import { GlobalFilterBar } from './GlobalFilterBar'
import { getContrastRatio, makeHarmonyPalette, HARMONY_META, type ColorHarmony } from '@/services/color-harmony.service'
import {
  DASHBOARD_THEME_PRESETS,
  fileToBackgroundDataUrl,
  makeCanvasGradientPresets,
  type DashboardThemeColors,
} from '@/services/dashboard-theme.service'

type SidebarView = 'dashboard' | 'theme'

const VIEWS: Array<{ id: SidebarView; label: string; icon: typeof BarChart3 }> = [
  { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
  { id: 'theme', label: 'Tema', icon: Palette },
]

export function DashboardWorkspaceSidebar({
  dataset,
  dashboardName,
  rowCount,
  widgetCount,
  filteredRowCount,
  hasActiveFilters,
  onRename,
  filters,
  filterState,
  onFilterChange,
  onResetFilters,
  onAddFilter,
  theme,
  onThemeChange,
  themeColors,
  onThemeColorsChange,
  background,
  onBackgroundChange,
  kpiCount,
  chartCount,
  existingCharts,
  onAddKpi,
  onAddChart,
  onAddSuggestedChart,
}: {
  dataset: Dataset
  dashboardName: string
  rowCount: number
  widgetCount: number
  filteredRowCount: number
  hasActiveFilters: boolean
  onRename: (name: string) => void
  filters: DashboardFilterConfig[]
  filterState: ActiveFilterState
  onFilterChange: (state: ActiveFilterState) => void
  onResetFilters: () => void
  onAddFilter: (filter: DashboardFilterConfig) => void
  theme: string
  onThemeChange: (theme: string) => void
  themeColors: DashboardThemeColors
  onThemeColorsChange: (colors: DashboardThemeColors) => void
  background?: DashboardBackground
  onBackgroundChange: (background: DashboardBackground | undefined) => void
  kpiCount: number
  chartCount: number
  existingCharts: ChartSpec[]
  onAddKpi: () => void
  onAddChart: () => void
  onAddSuggestedChart: (recommendation: ChartRecommendation) => void
}) {
  const [view, setView] = useState<SidebarView>('dashboard')
  const [pinned, setPinned] = useState(false)
  const [galleryOpen, setGalleryOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [nameDraft, setNameDraft] = useState('')
  const [harmony, setHarmony] = useState<ColorHarmony>('triadic')
  const backgroundInputRef = useRef<HTMLInputElement>(null)
  const recommendedPalette = useMemo(() => makeHarmonyPalette(themeColors.accent, harmony), [themeColors.accent, harmony])
  const gradientPresets = useMemo(() => makeCanvasGradientPresets(themeColors.accent), [themeColors.accent])
  const textContrast = Math.min(getContrastRatio(themeColors.text, themeColors.background), getContrastRatio(themeColors.text, themeColors.card))

  async function handleBackgroundImage(file: File) {
    try {
      const dataUrl = await fileToBackgroundDataUrl(file)
      onBackgroundChange({ kind: 'image', dataUrl })
      toast.success('Latar gambar diterapkan', { description: 'Gambar dikecilkan agar dashboard tetap ringan saat disimpan dan diekspor.' })
    } catch (caught) {
      toast.error('Gambar tidak dapat dipakai', { description: caught instanceof Error ? caught.message : 'Coba file gambar lain.' })
    }
  }

  return (
    <aside className={cn('dashboard-workspace-sidebar', pinned && 'dashboard-workspace-sidebar-pinned')} aria-label="Panel kerja dashboard" data-export-exclude>
      <div className="dashboard-workspace-sidebar-surface">
        <div className="flex items-start justify-between gap-2 border-b px-3 py-2.5">
          <div className="min-w-0 flex-1">
            {view === 'dashboard' ? (
              renaming ? (
                <input
                  autoFocus
                  value={nameDraft}
                  aria-label="Nama dashboard"
                  onChange={(event) => setNameDraft(event.target.value)}
                  onBlur={() => { setRenaming(false); onRename(nameDraft) }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') { setRenaming(false); onRename(nameDraft) }
                    if (event.key === 'Escape') setRenaming(false)
                  }}
                  className="h-6 w-full rounded-md border border-brand/40 bg-card px-1.5 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                />
              ) : (
                <button
                  type="button"
                  title="Klik untuk ganti nama"
                  onClick={() => { setNameDraft(dashboardName); setRenaming(true) }}
                  className="group flex w-full min-w-0 items-center gap-1.5 text-left text-sm font-semibold outline-none hover:text-brand focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  <span className="truncate">{dashboardName}</span>
                  <Pencil className="size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-60" aria-hidden="true" />
                </button>
              )
            ) : (
              <h2 className="truncate text-sm font-semibold">{VIEWS.find((item) => item.id === view)?.label}</h2>
            )}
            <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
              {rowCount} baris · {hasActiveFilters ? `${filteredRowCount} setelah filter` : `${widgetCount} visual`}
            </p>
          </div>
          <Button size="icon-sm" variant="ghost" onClick={() => setPinned((current) => !current)} aria-label={pinned ? 'Lepas pin sidebar' : 'Pin sidebar terbuka'} title={pinned ? 'Lepas pin' : 'Pin sidebar'}>
            {pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
          </Button>
        </div>
        <nav className="grid grid-cols-2 gap-1 border-b p-2" aria-label="Panel dashboard">
          {VIEWS.map(({ id, label, icon: Icon }) => (
            <button key={id} type="button" aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)} className={cn('flex min-w-0 flex-col items-center gap-1 rounded-lg px-1 py-2 text-[10px] font-medium text-muted-foreground hover:bg-secondary', view === id && 'bg-brand-soft text-brand')}>
              <Icon className="size-4" />
              <span className="truncate">{label}</span>
            </button>
          ))}
        </nav>
        <div className="dashboard-workspace-sidebar-scroll">
          {view === 'dashboard' ? (
            <>
              <div className="space-y-2 border-b p-3">
                <div className="grid grid-cols-2 gap-2">
                  <Button size="sm" onClick={onAddKpi}>
                    <Plus className="size-4" />
                    Tambah KPI
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setGalleryOpen(true)}>
                    <LineChart className="size-4" />
                    Tambah visual
                  </Button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {kpiCount} KPI · {chartCount} grafik
                </p>
                <p className="truncate text-[10px] text-muted-foreground" title={dataset.sourceFileName}>
                  Sumber: {dataset.sourceFileName}
                </p>
              </div>
              <GlobalFilterBar filters={filters} columns={dataset.columns} rows={dataset.rows} state={filterState} onChange={onFilterChange} onReset={onResetFilters} onAddFilter={onAddFilter} />
              <AddVisualDialog
                open={galleryOpen}
                onOpenChange={setGalleryOpen}
                dataset={dataset}
                existing={existingCharts}
                onAdd={onAddSuggestedChart}
                onAddBlank={onAddChart}
              />
            </>
          ) : null}
          {view === 'theme' ? (
            <div className="space-y-3 p-4">
              <p className="text-xs text-muted-foreground">Pilih preset atau atur setiap warna. Tema mengikuti ekspor PNG, PDF, dan Excel VBA.</p>
              {[
                { id: 'blue', label: 'Biru' },
                { id: 'emerald', label: 'Emerald' },
                { id: 'slate', label: 'Slate' },
              ].map((item) => (
                <button key={item.id} type="button" aria-pressed={theme === item.id} onClick={() => {
                  onThemeChange(item.id)
                  onThemeColorsChange(DASHBOARD_THEME_PRESETS[item.id]!)
                }} className={cn('flex w-full items-center gap-3 rounded-lg border p-3 text-left text-sm', theme === item.id ? 'border-brand ring-2 ring-brand/20' : 'hover:bg-secondary')}>
                  <span className="size-6 rounded-full" style={{ backgroundColor: DASHBOARD_THEME_PRESETS[item.id]!.accent }} />{item.label}
                </button>
              ))}
              <div className="space-y-2 border-t pt-3">
                <div>
                  <p className="text-xs font-semibold">Latar kanvas</p>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground">
                    Latar di belakang kartu — warna polos, gradasi, atau gambar Anda. Tiap kartu tetap bisa diberi warna sendiri lewat editor widget.
                  </p>
                </div>
                <div className="grid grid-cols-5 gap-1" role="group" aria-label="Pilihan latar kanvas">
                  <button
                    type="button"
                    title="Default tema"
                    aria-pressed={!background || background.kind === 'theme'}
                    onClick={() => onBackgroundChange(undefined)}
                    className={cn('flex flex-col items-center gap-1 rounded-md border p-1 text-[9px]', !background || background.kind === 'theme' ? 'border-brand ring-2 ring-brand/20' : 'hover:bg-secondary')}
                  >
                    <span className="h-6 w-full rounded border" style={{ background: 'var(--background)' }} aria-hidden="true" />
                    Default
                  </button>
                  {gradientPresets.map((preset) => {
                    const active = background?.kind === 'gradient' && background.from === preset.from && background.to === preset.to
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        title={preset.label}
                        aria-pressed={active}
                        onClick={() => onBackgroundChange({ kind: 'gradient', from: preset.from, to: preset.to, angle: preset.angle })}
                        className={cn('flex flex-col items-center gap-1 rounded-md border p-1 text-[9px]', active ? 'border-brand ring-2 ring-brand/20' : 'hover:bg-secondary')}
                      >
                        <span className="h-6 w-full rounded border" style={{ background: `linear-gradient(${preset.angle}deg, ${preset.from}, ${preset.to})` }} aria-hidden="true" />
                        <span className="truncate">{preset.label}</span>
                      </button>
                    )
                  })}
                </div>
                <label className="flex items-center justify-between gap-3 text-xs">
                  Warna polos
                  <input
                    type="color"
                    aria-label="Warna polos latar kanvas"
                    value={background?.kind === 'solid' ? background.color : themeColors.background}
                    onChange={(event) => onBackgroundChange({ kind: 'solid', color: event.target.value })}
                    className="h-8 w-12 cursor-pointer rounded border bg-transparent p-0.5"
                  />
                </label>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" className="flex-1" onClick={() => backgroundInputRef.current?.click()}>
                    <ImagePlus className="size-4" />
                    {background?.kind === 'image' ? 'Ganti gambar' : 'Unggah gambar'}
                  </Button>
                  {background?.kind === 'image' ? (
                    <Button variant="ghost" size="icon-sm" aria-label="Hapus latar gambar" onClick={() => onBackgroundChange(undefined)}>
                      <X className="size-4" />
                    </Button>
                  ) : null}
                </div>
                {background?.kind === 'image' ? (
                  <img src={background.dataUrl} alt="Pratinjau latar dashboard" className="h-14 w-full rounded-md border object-cover" />
                ) : null}
                <input
                  ref={backgroundInputRef}
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0]
                    event.target.value = ''
                    if (file) void handleBackgroundImage(file)
                  }}
                />
              </div>
              <div className="space-y-3 border-t pt-3">
                <p className="text-xs font-semibold">Warna khusus</p>
                {([
                  ['accent', 'Warna utama'],
                  ['background', 'Latar dashboard'],
                  ['card', 'Latar kartu'],
                  ['text', 'Teks'],
                ] as const).map(([key, label]) => (
                  <label key={key} className="flex items-center justify-between gap-3 text-xs">
                    {label}
                    <input
                      type="color"
                      aria-label={label}
                      value={themeColors[key]}
                      onChange={(event) => { onThemeChange('custom'); onThemeColorsChange({ ...themeColors, [key]: event.target.value }) }}
                      className="h-8 w-12 cursor-pointer rounded border bg-transparent p-0.5"
                    />
                  </label>
                ))}
                <div className="space-y-2">
                  <div>
                    <p className="text-xs font-medium">Warna grafik · teori warna</p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">Pilih harmoni untuk membuat palet dari warna utama. Palet ini mewarnai tiap kategori pada grafik batang/kolom dan tiap seri pada grafik multi-seri.</p>
                  </div>
                  <div className="grid grid-cols-3 gap-1" role="group" aria-label="Rekomendasi harmoni warna">
                    {(Object.keys(HARMONY_META) as ColorHarmony[]).map((value) => (
                      <button key={value} type="button" aria-pressed={harmony === value} onClick={() => setHarmony(value)} className={cn('rounded-md border px-1 py-1.5 text-[10px]', harmony === value ? 'border-brand bg-brand-soft text-brand' : 'text-muted-foreground hover:bg-secondary')}>
                        {HARMONY_META[value].label}
                      </button>
                    ))}
                  </div>
                  <p className="rounded-md bg-secondary/60 p-2 text-[10px] leading-relaxed text-muted-foreground">{HARMONY_META[harmony].description}</p>
                  <div>
                    <p className="mb-1 text-[10px] font-medium text-muted-foreground">Pratinjau palet rekomendasi</p>
                    <div className="flex h-6 overflow-hidden rounded-md border" aria-hidden="true">
                      {recommendedPalette.map((color, index) => (
                        <span key={index} className="min-w-0 flex-1" style={{ backgroundColor: color }} />
                      ))}
                    </div>
                  </div>
                  <Button variant="outline" size="sm" className="w-full" onClick={() => {
                    onThemeChange('custom')
                    onThemeColorsChange({ ...themeColors, charts: recommendedPalette })
                  }}>Terapkan rekomendasi</Button>
                  <div className="grid grid-cols-5 gap-2">
                    {themeColors.charts.map((color, index) => (
                      <input
                        key={index}
                        type="color"
                        aria-label={`Warna grafik ${index + 1}`}
                        value={color}
                        onChange={(event) => {
                          const charts = [...themeColors.charts]
                          charts[index] = event.target.value
                          onThemeChange('custom')
                          onThemeColorsChange({ ...themeColors, charts })
                        }}
                        className="h-8 w-full cursor-pointer rounded border bg-transparent p-0.5"
                      />
                    ))}
                  </div>
                </div>
                {textContrast < 4.5 ? (
                  <p className="rounded-md bg-warning-soft p-2 text-[10px] text-warning">Kontras teks {textContrast.toFixed(1)}:1. Coba gelapkan teks atau terangkan latar agar lebih mudah dibaca.</p>
                ) : (
                  <p className="text-[10px] text-muted-foreground">Kontras teks {textContrast.toFixed(1)}:1 · baik untuk teks normal.</p>
                )}
                {theme === 'custom' ? <Button variant="ghost" size="sm" className="w-full" onClick={() => onThemeChange('blue')}>Kembali ke preset biru</Button> : null}
              </div>
            </div>
          ) : null}
        </div>
      </div>
      <Button className="dashboard-workspace-sidebar-grip" size="icon-sm" variant="outline" onClick={() => setPinned((current) => !current)} aria-label={pinned ? 'Sembunyikan sidebar otomatis' : 'Buka sidebar'} title={pinned ? 'Lepas pin sidebar' : 'Buka sidebar'}>
        <PanelLeftOpen className="size-4" />
      </Button>
    </aside>
  )
}
