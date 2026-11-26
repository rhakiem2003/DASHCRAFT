import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowDownToLine, ArrowLeft, Check, ImagePlus, Info, Loader2, Palette, Pin, PinOff,
  Rainbow, Save, Upload, Sparkles, PanelRightOpen,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import type { DashboardBackground } from '@/domain/dashboard.types'
import type { ExportFormat, PdfLayout } from '@/services/export.service'
import {
  DASHBOARD_THEME_PRESETS,
  fileToBackgroundDataUrl,
  makeCanvasGradientPresets,
  type DashboardThemeColors,
} from '@/services/dashboard-theme.service'
import { HARMONY_META, makeHarmonyPalette, type ColorHarmony } from '@/services/color-harmony.service'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'

function RainbowPicker({ value, label, onChange }: { value: string; label: string; onChange: (value: string) => void }) {
  return (
    <label className="dashboard-rainbow-picker" title={label}>
      <input type="color" value={value} aria-label={label} onChange={(event) => onChange(event.target.value)} />
      <Rainbow className="size-4" aria-hidden="true" />
    </label>
  )
}

function InfoButton({
  id,
  activeId,
  onToggle,
  children,
}: {
  id: string
  activeId: string | null
  onToggle: (id: string) => void
  children: string
}) {
  const open = activeId === id
  return (
    <span className="dashboard-info-wrap">
      <button
        type="button"
        className="dashboard-info-button"
        aria-label={open ? 'Tutup informasi' : 'Lihat informasi'}
        aria-expanded={open}
        onClick={() => onToggle(id)}
      >
        <Info className="size-3.5" />
      </button>
      {open ? <span role="status" className="dashboard-info-popover">{children}</span> : null}
    </span>
  )
}

export function DashboardActionSidebar({
  dashboardId,
  isDirty,
  isSaving,
  onSave,
  exportBusy,
  canExportImage,
  canExportCsv,
  canExportXlsx,
  canExportPowerBi,
  onExport,
  theme,
  onThemeChange,
  themeColors,
  onThemeColorsChange,
  background,
  onBackgroundChange,
}: {
  dashboardId: string
  isDirty: boolean
  isSaving: boolean
  onSave: () => void
  exportBusy: ExportFormat | null
  canExportImage: boolean
  canExportCsv: boolean
  canExportXlsx: boolean
  canExportPowerBi: boolean
  onExport: (format: ExportFormat, pdfLayout?: PdfLayout) => void
  theme: string
  onThemeChange: (theme: string) => void
  themeColors: DashboardThemeColors
  onThemeColorsChange: (colors: DashboardThemeColors) => void
  background?: DashboardBackground
  onBackgroundChange: (background: DashboardBackground | undefined) => void
}) {
  const [pinned, setPinned] = useState(false)
  const [view, setView] = useState<'actions' | 'theme'>('actions')
  const [harmony, setHarmony] = useState<ColorHarmony>('triadic')
  const [openInfo, setOpenInfo] = useState<string | null>(null)
  const backgroundInputRef = useRef<HTMLInputElement>(null)
  const gradientPresets = useMemo(() => makeCanvasGradientPresets(themeColors.accent), [themeColors.accent])
  const recommendedPalette = useMemo(() => makeHarmonyPalette(themeColors.accent, harmony), [themeColors.accent, harmony])

  function updateThemeColor(key: keyof DashboardThemeColors, color: string) {
    onThemeChange('custom')
    onThemeColorsChange({ ...themeColors, [key]: color })
  }

  function toggleInfo(id: string) {
    setOpenInfo((current) => current === id ? null : id)
  }

  async function handleBackgroundImage(file: File) {
    try {
      onBackgroundChange({ kind: 'image', dataUrl: await fileToBackgroundDataUrl(file) })
      toast.success('Latar gambar diterapkan')
    } catch (caught) {
      toast.error('Gambar tidak dapat dipakai', { description: caught instanceof Error ? caught.message : 'Pilih gambar lain.' })
    }
  }

  return (
    <aside className={cn('dashboard-workspace-sidebar dashboard-workspace-sidebar-right', pinned && 'dashboard-workspace-sidebar-pinned')} aria-label="Panel aksi dashboard" data-export-exclude>
      <div className="dashboard-workspace-sidebar-surface">
        <div className="flex items-center justify-between gap-2 border-b px-3 py-3">
          <div className="flex min-w-0 items-center gap-2">
            {view === 'theme' ? (
              <Button size="icon-sm" variant="ghost" aria-label="Kembali ke aksi dashboard" onClick={() => { setView('actions'); setOpenInfo(null) }}>
                <ArrowLeft className="size-4" />
              </Button>
            ) : (
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                <Sparkles className="size-4" />
              </span>
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold">{view === 'theme' ? 'Tema dashboard' : 'Aksi dashboard'}</p>
              <p className="text-[10px] text-muted-foreground">{view === 'theme' ? 'Pratinjau langsung di kanvas' : 'Simpan, ekspor, dan insight'}</p>
            </div>
          </div>
          <Button size="icon-sm" variant="ghost" aria-pressed={pinned} onClick={() => setPinned((current) => !current)} aria-label={pinned ? 'Lepas pin sidebar' : 'Pin sidebar terbuka'} title={pinned ? 'Lepas pin sidebar' : 'Pin sidebar'}>
            {pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
          </Button>
        </div>

        <div className="dashboard-workspace-sidebar-scroll">
          {view === 'actions' ? (
            <div className="space-y-2 p-3">
              <Button className="w-full justify-start" variant={isDirty ? 'default' : 'outline'} size="sm" onClick={onSave} disabled={!isDirty || isSaving}>
                {isSaving ? <Loader2 className="size-4 animate-spin" /> : isDirty ? <Save className="size-4" /> : <Check className="size-4" />}
                <span className="flex-1 text-left">{isSaving ? 'Menyimpan…' : isDirty ? 'Simpan dashboard' : 'Dashboard tersimpan'}</span>
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button className="w-full justify-start" variant="outline" size="sm" disabled={exportBusy !== null}>
                    {exportBusy ? <Loader2 className="size-4 animate-spin" /> : <ArrowDownToLine className="size-4" />}
                    <span className="flex-1 text-left">{exportBusy ? 'Mengekspor…' : 'Ekspor dashboard'}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" side="left" className="w-56">
                  <DropdownMenuItem disabled={!canExportImage} onSelect={() => onExport('png')}>Ekspor PNG</DropdownMenuItem>
                  <DropdownMenuItem disabled={!canExportImage} onSelect={() => onExport('pdf', 'desktop')}>PDF A4 · Desktop</DropdownMenuItem>
                  <DropdownMenuItem disabled={!canExportImage} onSelect={() => onExport('pdf', 'mobile')}>PDF A4 · Mobile</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={!canExportCsv} onSelect={() => onExport('csv')}>Unduh CSV</DropdownMenuItem>
                  <DropdownMenuItem disabled={!canExportXlsx || exportBusy !== null} onSelect={() => onExport('xlsx')}>Workbook Excel (.xlsx)</DropdownMenuItem>
                  <DropdownMenuItem disabled={!canExportXlsx || exportBusy !== null} onSelect={() => onExport('xlsm')}>Excel dashboard starter (.xlsm + .bas)</DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem disabled={!canExportPowerBi} onSelect={() => onExport('pbip')}>Power BI Project</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button className="w-full justify-start" variant="outline" size="sm" asChild>
                <Link to="/"><Upload className="size-4" /><span>Import data</span></Link>
              </Button>
              <Button className="w-full justify-start shadow-sm" variant="default" size="sm" asChild>
                <Link to={'/insight/' + dashboardId}><Sparkles className="size-4" /><span className="flex-1 text-left">Insight & Analisis</span><span aria-hidden="true" className="text-xs opacity-80">Buka →</span></Link>
              </Button>
              <div className="pt-2">
                <Button className="w-full justify-start" variant="outline" size="sm" onClick={() => { setView('theme'); setOpenInfo(null) }}>
                  <Palette className="size-4" /><span className="flex-1 text-left">Tema dashboard</span>
                  <span className="text-[10px] text-muted-foreground">Atur</span>
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 p-3">
              <section>
                <div className="flex items-center justify-end">
                  <InfoButton id="preset" activeId={openInfo} onToggle={toggleInfo}>Preset mengatur kombinasi warna awal. Semua warna tetap bisa diubah satu per satu di bawah.</InfoButton>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  {Object.entries(DASHBOARD_THEME_PRESETS).map(([id, preset]) => (
                    <button key={id} type="button" aria-label={'Preset ' + id} aria-pressed={theme === id} onClick={() => { onThemeChange(id); onThemeColorsChange(preset) }} className={cn('flex h-10 min-w-0 flex-1 items-center justify-center rounded-lg border', theme === id && 'border-brand ring-2 ring-brand/25')}>
                      <span className="size-5 rounded-full border border-black/10" style={{ backgroundColor: preset.accent }} />
                    </button>
                  ))}
                </div>
              </section>

              <section className="border-t pt-3">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-semibold">Latar kanvas</h3>
                  <InfoButton id="background" activeId={openInfo} onToggle={toggleInfo}>Latar berada di belakang kartu dashboard. Pilih warna, gradasi, atau gambar; perubahan langsung terlihat pada kanvas.</InfoButton>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" title="Ikuti tema" aria-label="Ikuti tema" aria-pressed={!background || background.kind === 'theme'} onClick={() => onBackgroundChange(undefined)} className={cn('h-8 w-9 rounded-md border', (!background || background.kind === 'theme') && 'ring-2 ring-brand ring-offset-1')} style={{ background: 'var(--background)' }} />
                  {gradientPresets.map((preset) => (
                    <button key={preset.id} type="button" title={preset.label} aria-label={preset.label} aria-pressed={background?.kind === 'gradient' && background.from === preset.from && background.to === preset.to} onClick={() => onBackgroundChange({ kind: 'gradient', from: preset.from, to: preset.to, angle: preset.angle })} className={cn('h-8 w-9 rounded-md border', background?.kind === 'gradient' && background.from === preset.from && background.to === preset.to && 'ring-2 ring-brand ring-offset-1')} style={{ background: 'linear-gradient(' + preset.angle + 'deg,' + preset.from + ',' + preset.to + ')' }} />
                  ))}
                  <RainbowPicker value={background?.kind === 'solid' ? background.color : themeColors.background} label="Warna polos latar kanvas" onChange={(color) => onBackgroundChange({ kind: 'solid', color })} />
                  <Button size="icon-sm" variant="outline" onClick={() => backgroundInputRef.current?.click()} title="Unggah gambar sebagai latar"><ImagePlus className="size-3.5" /></Button>
                  {background?.kind === 'image' ? <Button size="icon-sm" variant="ghost" onClick={() => onBackgroundChange(undefined)} title="Hapus latar gambar">×</Button> : null}
                  <input ref={backgroundInputRef} type="file" accept="image/*" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void handleBackgroundImage(file) }} />
                </div>
              </section>

              <section className="border-t pt-3">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-semibold">Warna tema</h3>
                  <InfoButton id="colors" activeId={openInfo} onToggle={toggleInfo}>Aksen digunakan untuk penekanan, latar untuk permukaan dashboard, kartu untuk panel visual, dan teks untuk isi kartu.</InfoButton>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    ['accent', 'Aksen'],
                    ['background', 'Latar'],
                    ['card', 'Kartu'],
                    ['text', 'Teks'],
                  ] as const).map(([key, label]) => (
                    <div key={key} className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5">
                      <span className="text-[11px] text-muted-foreground">{label}</span>
                      <RainbowPicker value={themeColors[key]} label={'Warna ' + label.toLowerCase()} onChange={(color) => updateThemeColor(key, color)} />
                    </div>
                  ))}
                </div>
              </section>

              <section className="border-t pt-3">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="text-xs font-semibold">Warna grafik</h3>
                  <InfoButton id="charts" activeId={openInfo} onToggle={toggleInfo}>Palet ini membedakan kategori dan seri pada grafik. Gunakan harmoni warna untuk membentuk palet dari warna aksen.</InfoButton>
                </div>
                <div className="mb-2 flex items-center gap-2">
                  <select aria-label="Harmoni warna" value={harmony} onChange={(event) => setHarmony(event.target.value as ColorHarmony)} className="h-8 min-w-0 flex-1 rounded-md border bg-card px-2 text-xs">
                    {Object.entries(HARMONY_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
                  </select>
                  <Button size="sm" variant="outline" onClick={() => { onThemeChange('custom'); onThemeColorsChange({ ...themeColors, charts: recommendedPalette }) }}>Terapkan</Button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {themeColors.charts.map((color, index) => (
                    <label key={index} className="dashboard-theme-swatch" title={'Warna grafik ' + (index + 1)}>
                      <input type="color" aria-label={'Warna grafik ' + (index + 1)} value={color} onChange={(event) => { const charts = [...themeColors.charts]; charts[index] = event.target.value; onThemeChange('custom'); onThemeColorsChange({ ...themeColors, charts }) }} />
                      <span style={{ backgroundColor: color }} />
                    </label>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>

      <Button className="dashboard-workspace-sidebar-grip dashboard-workspace-sidebar-grip-right" size="icon-sm" variant="outline" onClick={() => setPinned((current) => !current)} aria-label={pinned ? 'Sembunyikan sidebar otomatis' : 'Buka sidebar'} title={pinned ? 'Lepas pin sidebar' : 'Buka sidebar'}>
        <PanelRightOpen className="size-4" />
      </Button>
    </aside>
  )
}
