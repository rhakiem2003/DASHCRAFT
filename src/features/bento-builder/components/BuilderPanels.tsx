import { useState } from 'react'
import { ChevronDown, Clock, Copy, FolderOpen, Minus, Plus, Trash2 } from 'lucide-react'
import type { BentoLayoutDoc, BuilderTile } from '@/domain/bento-builder.types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { BB_COLS, BB_MAX_H, BB_MAX_ROWS, BB_PALETTE } from '../bento-builder.service'

export function WidgetPalette({
  disabled,
  onAddClick,
}: {
  disabled: boolean
  onAddClick: (kind: BuilderTile['kind']) => void
}) {
  return (
    <aside className="bb-panel flex w-full shrink-0 flex-col border-border lg:w-60 lg:border-r" aria-label="Palet widget">
      <div className="px-4 pt-4">
        <h2 className="text-base font-semibold tracking-tight">Palet Widget</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">Klik untuk menambahkan ke kanvas</p>
      </div>
      <div className="bb-scroll flex gap-2 overflow-x-auto p-4 lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-y-auto lg:overflow-x-visible">
        {BB_PALETTE.map((entry) => (
          <button
            key={entry.kind}
            type="button"
            onClick={() => onAddClick(entry.kind)}
            disabled={disabled}
            title={entry.hint}
            className={cn(
              'flex shrink-0 items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 py-3 text-left shadow-sm transition',
              'hover:border-brand/50 hover:shadow-md focus-visible:ring-2 focus-visible:ring-brand/50 outline-none',
              disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
              'lg:w-full',
            )}
          >
            <Plus className="size-4 shrink-0 text-brand/70" aria-hidden="true" />
            <span className="min-w-0">
              <span className="block text-sm font-semibold tracking-wide">{entry.label}</span>
              <span className="hidden truncate text-[10px] text-muted-foreground lg:block">{entry.hint}</span>
            </span>
          </button>
        ))}
      </div>
    </aside>
  )
}

function Stepper({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (next: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="flex items-center gap-1">
        <Button variant="outline" size="icon" className="size-7" aria-label={`Kurangi ${label}`} disabled={value <= min} onClick={() => onChange(value - 1)}>
          <Minus className="size-3.5" />
        </Button>
        <span className="w-6 text-center text-sm font-semibold tabular-nums">{value}</span>
        <Button variant="outline" size="icon" className="size-7" aria-label={`Tambah ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}>
          <Plus className="size-3.5" />
        </Button>
      </span>
    </div>
  )
}

function Section({ title, children, defaultOpen = true }: { title: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="border-b border-border last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        className="flex w-full items-center justify-between px-4 py-3 text-sm font-semibold tracking-tight hover:bg-secondary/50"
      >
        {title}
        <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open ? <div className="px-4 pb-4">{children}</div> : null}
    </div>
  )
}

export function InspectorPanel({
  tile,
  onTitle,
  onTitleEnd,
  onSpan,
  onPos,
  onDuplicate,
  onDelete,
}: {
  tile: BuilderTile | null
  onTitle: (title: string) => void
  onTitleEnd: () => void
  onSpan: (w: number, h: number) => void
  onPos: (col: number, row: number) => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  return (
    <Section title="Inspektur">
      {tile ? (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">Nama tile</span>
            <Input value={tile.title} onChange={(event) => onTitle(event.target.value)} onBlur={onTitleEnd} className="h-8 text-sm" />
          </label>
          <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Jenis: {tile.kind}</p>
          <div className="space-y-2 rounded-lg border border-border bg-background/60 p-2.5">
            <Stepper label="Lebar" value={tile.w} min={1} max={BB_COLS} onChange={(w) => onSpan(w, tile.h)} />
            <Stepper label="Tinggi" value={tile.h} min={1} max={BB_MAX_H} onChange={(h) => onSpan(tile.w, h)} />
            <Stepper label="Kolom" value={tile.col} min={1} max={BB_COLS - tile.w + 1} onChange={(col) => onPos(col, tile.row)} />
            <Stepper label="Baris" value={tile.row} min={1} max={BB_MAX_ROWS - tile.h + 1} onChange={(row) => onPos(tile.col, row)} />
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="flex-1" onClick={onDuplicate}>
              <Copy className="size-3.5" />
              Duplikat
            </Button>
            <Button variant="outline" size="sm" className="flex-1 text-destructive hover:text-destructive" onClick={onDelete}>
              <Trash2 className="size-3.5" />
              Hapus
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-xs leading-relaxed text-muted-foreground">
          Pilih tile di kanvas untuk mengubah nama, ukuran, dan posisinya. Gunakan tombol Tukar Posisi untuk menukar dua tile, atau seret gagang di pojok kanan bawah tile untuk mengubah ukuran langsung.
        </p>
      )}
    </Section>
  )
}

export function RecommendationsPanel({ onApply }: { onApply: (id: 'metrics-row' | 'chart-kpi') => void }) {
  const items = [
    { id: 'metrics-row' as const, label: 'Baris Metrik', note: 'disarankan untuk ringkasan' },
    { id: 'chart-kpi' as const, label: 'Grafik + Kartu KPI', note: 'direkomendasikan' },
  ]
  return (
    <Section title="Rekomendasi">
      <ul className="space-y-2.5">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              onClick={() => onApply(item.id)}
              className="group w-full rounded-lg px-2 py-1.5 text-left hover:bg-secondary/60 focus-visible:ring-2 focus-visible:ring-brand/50 outline-none"
            >
              <span className="flex items-start gap-2">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand" aria-hidden="true" />
                <span>
                  <span className="block text-sm font-medium group-hover:text-brand">{item.label}</span>
                  <span className="block text-[11px] text-muted-foreground">({item.note})</span>
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  )
}

export function LayoutsPanel({
  layouts,
  selectedLayoutId,
  onSelect,
  onLoad,
  onDelete,
}: {
  layouts: BentoLayoutDoc[]
  selectedLayoutId: string | null
  onSelect: (id: string) => void
  onLoad: () => void
  onDelete: (id: string) => void
}) {
  return (
    <Section title="Layout Saya">
      {layouts.length === 0 ? (
        <p className="text-xs text-muted-foreground">Belum ada layout tersimpan. Susun kanvas lalu tekan Simpan Layout Saya.</p>
      ) : (
        <ul className="space-y-1">
          {layouts.map((layout) => (
            <li key={layout.id} className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onSelect(layout.id)}
                onDoubleClick={onLoad}
                aria-pressed={selectedLayoutId === layout.id}
                className={cn(
                  'flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-secondary/60 outline-none focus-visible:ring-2 focus-visible:ring-brand/50',
                  selectedLayoutId === layout.id && 'bg-brand-soft',
                )}
              >
                <Clock className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{layout.name}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    diedit {new Date(layout.updatedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}
                  </span>
                </span>
              </button>
              <Button
                variant="ghost"
                size="icon"
                className="size-7 shrink-0 text-muted-foreground hover:text-destructive"
                aria-label={`Hapus layout ${layout.name}`}
                onClick={() => onDelete(layout.id)}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="outline" className="mt-3 w-full" disabled={!selectedLayoutId} onClick={onLoad}>
        <FolderOpen className="size-4" />
        Muat Layout
      </Button>
    </Section>
  )
}