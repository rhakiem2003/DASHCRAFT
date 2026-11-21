import { Info, Rainbow } from 'lucide-react'
import type { DashboardWidget, WidgetCardStyle } from '@/domain/dashboard.types'
import { cn } from '@/lib/utils'
import { EditorField } from './EditorField'

const CARD_SWATCHES: Array<{ label: string; value?: string }> = [
  { label: 'Default tema' },
  { label: 'Putih', value: '#ffffff' },
  { label: 'Krem', value: '#faf6ee' },
  { label: 'Biru muda', value: '#eef2ff' },
  { label: 'Hijau muda', value: '#ecfdf5' },
  { label: 'Merah muda', value: '#fdf2f8' },
  { label: 'Gelap', value: '#1e293b' },
]

function RainbowPicker({ value, label, onChange }: { value: string; label: string; onChange: (value: string) => void }) {
  return (
    <label className="dashboard-rainbow-picker" title={label}>
      <input type="color" value={value} aria-label={label} onChange={(event) => onChange(event.target.value)} />
      <Rainbow className="size-4" aria-hidden="true" />
    </label>
  )
}

export function CardStyleFields({
  widget,
  onChange,
}: {
  widget: DashboardWidget
  onChange: (widget: DashboardWidget) => void
}) {
  const style = widget.cardStyle

  function patch(partial: Partial<Record<keyof WidgetCardStyle, string | undefined>>) {
    const next: WidgetCardStyle = {}
    const background = 'background' in partial ? partial.background : style?.background
    const accent = 'accent' in partial ? partial.accent : style?.accent
    if (background) next.background = background
    if (accent) next.accent = accent
    onChange({ ...widget, cardStyle: next.background || next.accent ? next : undefined })
  }

  return (
    <div className="space-y-3 rounded-lg border bg-secondary/30 p-3">
      <EditorField label="Warna kartu">
        <div className="flex flex-wrap items-center gap-2">
          {CARD_SWATCHES.map((swatch) => {
            const active = swatch.value ? style?.background === swatch.value : !style?.background
            return (
              <button key={swatch.label} type="button" title={swatch.label} aria-label={'Warna kartu: ' + swatch.label} aria-pressed={active} onClick={() => patch({ background: swatch.value })}
                className={cn('size-7 rounded-full border outline-none focus-visible:ring-2 focus-visible:ring-ring', active && 'ring-2 ring-brand ring-offset-1')}
                style={swatch.value ? { backgroundColor: swatch.value } : { background: 'linear-gradient(135deg, var(--card) 50%, var(--background) 50%)' }}
              />
            )
          })}
          <RainbowPicker value={style?.background ?? '#ffffff'} label="Warna kartu khusus" onChange={(color) => patch({ background: color })} />
        </div>
      </EditorField>

      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">Warna aksen</span>
          <span title="Aksen mewarnai grafik satu warna dan ikon KPI. Warna teks menyesuaikan agar tetap terbaca."><Info className="size-3.5 shrink-0 text-muted-foreground" /></span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <RainbowPicker value={style?.accent ?? '#1d4ed8'} label="Warna aksen kartu" onChange={(color) => patch({ accent: color })} />
          {style?.accent ? (
            <button type="button" onClick={() => patch({ accent: undefined })} className="rounded-md border px-2 py-1 text-[11px] text-muted-foreground hover:bg-secondary">
              Reset
            </button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
