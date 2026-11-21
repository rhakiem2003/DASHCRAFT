import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowDownToLine, Check, Info, Loader2, Palette, Rainbow, Save, Upload, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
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

export function DashboardActionSidebar({
  dashboardId, isDirty, isSaving, onSave,
  exportBusy, canExportImage, canExportCsv, canExportXlsx, canExportPowerBi, onExport,
  theme, onThemeChange, themeColors, onThemeColorsChange, background, onBackgroundChange,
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
  const [themeOpen, setThemeOpen] = useState(false)
  const [harmony, setHarmony] = useState<ColorHarmony>('triadic')
  const backgroundInputRef = useRef<HTMLInputElement>(null)
  const gradientPresets = useMemo(() => makeCanvasGradientPresets(themeColors.accent), [themeColors.accent])
  const recommendedPalette = useMemo(() => makeHarmonyPalette(themeColors.accent, harmony), [themeColors.accent, harmony])

  function updateThemeColor(key: keyof DashboardThemeColors, color: string) {
    onThemeChange('custom')
    onThemeColorsChange({ ...themeColors, [key]: color })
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
    <>
      <aside className="dashboard-right-sidebar" aria-label="Aksi dashboard" data-export-exclude>
        <Button className="dashboard-right-action" variant={isDirty ? 'default' : 'outline'} size="sm" onClick={onSave} disabled={!isDirty || isSaving} title={isSaving ? 'Menyimpan dashboard' : 'Simpan dashboard'}>
          {isSaving ? <Loader2 className="size-4 animate-spin" /> : isDirty ? <Save className="size-4" /> : <Check className="size-4" />}
          <span>Simpan</span>
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="dashboard-right-action" variant="outline" size="sm" disabled={exportBusy !== null} title="Ekspor dashboard">
              {exportBusy ? <Loader2 className="size-4 animate-spin" /> : <ArrowDownToLine className="size-4" />}
              <span>Ekspor</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" side="left" className="w-56">
            <DropdownMenuItem disabled={!canExportImage} onSelect={() => onExport('png')}>Ekspor PNG</DropdownMenuItem>
            <DropdownMenuItem disabled={!canExportImage} onSelect={() => onExport('pdf', 'desktop')}>PDF A4 · Desktop</DropdownMenuItem>
            <DropdownMenuItem disabled={!canExportImage} onSelect={() => onExport('pdf', 'mobile')}>PDF A4 · Mobile</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={!canExportCsv} onSelect={() => onExport('csv')}>Unduh CSV</DropdownMenuItem>
            <DropdownMenuItem disabled={!canExportXlsx} onSelect={() => onExport('xlsm')}>Excel dashboard (.xlsm)</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem disabled={!canExportPowerBi} onSelect={() => onExport('pbip')}>Power BI Project</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button className="dashboard-right-action" variant="outline" size="sm" asChild title="Import dan preview data">
          <Link to="/"><Upload className="size-4" /><span>Import</span></Link>
        </Button>
        <Button className="dashboard-right-action" variant="outline" size="sm" asChild title="Buka insight dashboard">
          <Link to={'/insight/' + dashboardId}><Sparkles className="size-4" /><span>Insight</span></Link>
        </Button>
        <Button className="dashboard-right-action" variant="outline" size="sm" onClick={() => setThemeOpen(true)} title="Atur tema dashboard">
          <Palette className="size-4" /><span>Tema</span>
        </Button>
      </aside>

      <Dialog open={themeOpen} onOpenChange={setThemeOpen}>
        <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-[520px]">
          <DialogHeader><DialogTitle>Tema dashboard</DialogTitle></DialogHeader>
          <div className="space-y-4">
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-semibold">Preset</h3>
                <span title="Pilih warna dasar. Semua warna tetap dapat disesuaikan setelah preset dipilih."><Info className="size-3.5 text-muted-foreground" /></span>
              </div>
              <div className="flex items-center gap-3">
                {Object.entries(DASHBOARD_THEME_PRESETS).map(([id, preset]) => (
                  <button key={id} type="button" aria-label={'Preset ' + id} aria-pressed={theme === id} onClick={() => { onThemeChange(id); onThemeColorsChange(preset) }} className={cn('flex size-9 items-center justify-center rounded-full border', theme === id && 'ring-2 ring-brand ring-offset-2')}>
                    <span className="size-5 rounded-full border" style={{ backgroundColor: preset.accent }} />
                  </button>
                ))}
              </div>
            </section>

            <section className="border-t pt-3">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-xs font-semibold">Latar kanvas</h3>
                <span title="Atur permukaan di belakang kartu: warna polos, gradasi, atau gambar."><Info className="size-3.5 text-muted-foreground" /></span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" title="Ikuti tema" aria-label="Ikuti tema" aria-pressed={!background || background.kind === 'theme'} onClick={() => onBackgroundChange(undefined)} className={cn('h-8 w-9 rounded-md border', (!background || background.kind === 'theme') && 'ring-2 ring-brand ring-offset-1')} style={{ background: 'var(--background)' }} />
                {gradientPresets.map((preset) => (
                  <button key={preset.id} type="button" title={preset.label} aria-label={preset.label} aria-pressed={background?.kind === 'gradient' && background.from === preset.from && background.to === preset.to} onClick={() => onBackgroundChange({ kind: 'gradient', from: preset.from, to: preset.to, angle: preset.angle })} className={cn('h-8 w-9 rounded-md border', background?.kind === 'gradient' && background.from === preset.from && background.to === preset.to && 'ring-2 ring-brand ring-offset-1')} style={{ background: 'linear-gradient(' + preset.angle + 'deg,' + preset.from + ',' + preset.to + ')' }} />
                ))}
                <RainbowPicker value={background?.kind === 'solid' ? background.color : themeColors.background} label="Warna polos latar kanvas" onChange={(color) => onBackgroundChange({ kind: 'solid', color })} />
                <Button size="icon-sm" variant="outline" onClick={() => backgroundInputRef.current?.click()} title="Unggah gambar sebagai latar"><Upload className="size-3.5" /></Button>
                {background?.kind === 'image' ? <Button size="icon-sm" variant="ghost" onClick={() => onBackgroundChange(undefined)} title="Hapus latar gambar">×</Button> : null}
                <input ref={backgroundInputRef} type="file" accept="image/*" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void handleBackgroundImage(file) }} />
              </div>
            </section>

            <section className="border-t pt-3">
              <div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-semibold">Warna tema</h3><span title="Atur aksen, latar dashboard, latar kartu, dan warna teks."><Info className="size-3.5 text-muted-foreground" /></span></div>
              <div className="grid grid-cols-4 gap-2">
                {([
                  ['accent', 'Aksen'],
                  ['background', 'Latar'],
                  ['card', 'Kartu'],
                  ['text', 'Teks'],
                ] as const).map(([key, label]) => (
                  <div key={key} className="flex items-center justify-between gap-1 rounded-md border px-2 py-1.5">
                    <span className="text-[11px] text-muted-foreground">{label}</span>
                    <RainbowPicker value={themeColors[key]} label={'Warna ' + label.toLowerCase()} onChange={(color) => updateThemeColor(key, color)} />
                  </div>
                ))}
              </div>
            </section>

            <section className="border-t pt-3">
              <div className="mb-2 flex items-center justify-between"><h3 className="text-xs font-semibold">Warna grafik</h3><span title="Palet digunakan untuk membedakan kategori dan seri pada grafik."><Info className="size-3.5 text-muted-foreground" /></span></div>
              <div className="mb-2 flex items-center gap-2">
                <select aria-label="Harmoni warna" value={harmony} onChange={(event) => setHarmony(event.target.value as ColorHarmony)} className="h-8 min-w-0 flex-1 rounded-md border bg-card px-2 text-xs">
                  {Object.entries(HARMONY_META).map(([key, meta]) => <option key={key} value={key}>{meta.label}</option>)}
                </select>
                <Button size="sm" variant="outline" onClick={() => { onThemeChange('custom'); onThemeColorsChange({ ...themeColors, charts: recommendedPalette }) }}>Terapkan palet</Button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {themeColors.charts.map((color, index) => (
                  <label key={index} className="dashboard-theme-swatch" title={'Warna grafik ' + (index + 1)}>
                    <input type="color" aria-label={'Warna grafik ' + (index + 1)} value={color} onChange={(event) => { const charts = [...themeColors.charts]; charts[index] = event.target.value; onThemeChange('custom'); onThemeColorsChange({ ...themeColors, charts }) }} />
                    <span style={{ backgroundColor: color }} />
                  </label>
                ))}
              </div>
            </section>

            <p className="text-[10px] text-muted-foreground">Tema dan warna ikut digunakan pada ekspor dashboard.</p>
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
