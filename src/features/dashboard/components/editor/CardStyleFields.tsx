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
    <div className="space-y-4 rounded-lg border bg-secondary/30 p-3">
      <EditorField label="Warna kartu">
        <div className="flex flex-wrap items-center gap-1.5">
          {CARD_SWATCHES.map((swatch) => {
            const active = swatch.value ? style?.background === swatch.value : !style?.background
            return (
              <button
                key={swatch.label}
                type="button"
                title={swatch.label}
                aria-label={`Warna kartu: ${swatch.label}`}
                aria-pressed={active}
                onClick={() => patch({ background: swatch.value })}
                className={cn(
                  'size-7 rounded-full border outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  active && 'ring-2 ring-brand ring-offset-1',
                )}
                style={swatch.value
                  ? { backgroundColor: swatch.value }
                  : { background: 'linear-gradient(135deg, var(--card) 50%, var(--background) 50%)' }}
              />
            )
          })}
          <input
            type="color"
            aria-label="Warna kartu khusus"
            title="Warna khusus"
            value={style?.background ?? '#ffffff'}
            onChange={(event) => patch({ background: event.target.value })}
            className="h-7 w-9 cursor-pointer rounded border bg-transparent p-0.5"
          />
        </div>
      </EditorField>
      <EditorField
        label="Warna aksen"
        hint="Aksen mewarnai grafik satu warna dan ikon KPI di kartu ini. Warna teks menyesuaikan otomatis agar tetap terbaca di atas warna kartu."
      >
        <div className="flex items-center gap-2">
          <input
            type="color"
            aria-label="Warna aksen kartu"
            value={style?.accent ?? '#1d4ed8'}
            onChange={(event) => patch({ accent: event.target.value })}
            className="h-8 w-12 cursor-pointer rounded border bg-transparent p-0.5"
          />
          {style?.accent ? (
            <button
              type="button"
              onClick={() => patch({ accent: undefined })}
              className="rounded-md border px-2 py-1 text-[11px] text-muted-foreground hover:bg-secondary"
            >
              Reset ke tema
            </button>
          ) : null}
        </div>
      </EditorField>
    </div>
  )
}