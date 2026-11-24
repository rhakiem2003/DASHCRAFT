import type { BentoPresetId, BentoSpan, DashboardWidget } from '@/domain/dashboard.types'

export const BENTO_COLUMNS = 12
export const BENTO_CELL = 104
export const BENTO_GAP = 16
export const BENTO_MAX_H = 4
const BENTO_HEADER = 44
const BENTO_DESC = 34

export const BENTO_PRESET_OPTIONS: Array<{ id: BentoPresetId; label: string; hint: string }> = [
  { id: 'default', label: 'Default', hint: 'KPI rata di atas, grafik berpasangan seimbang di bawah' },
  { id: 'besar-kiri', label: 'Besar Kiri', hint: 'Grafik utama besar di kiri, grafik pendamping di kanan, tinggi sama' },
  { id: 'besar-kanan', label: 'Besar Kanan', hint: 'Grafik utama besar di kanan, grafik pendamping di kiri, tinggi sama' },
  { id: 'besar-atas', label: 'Besar Atas', hint: 'Grafik utama lebar penuh di atas, KPI dan grafik lain di bawah' },
  { id: 'kpi-fokus', label: 'KPI Fokus', hint: 'KPI utama lebih besar, KPI pendukung dan grafik mengikuti' },
]

export function defaultSpanFor(widget: DashboardWidget): BentoSpan {
  return widget.kind === 'kpi' ? { w: 3, h: 1 } : { w: 6, h: 3 }
}

/** Peran kartu dalam komposisi preset: hero, pendamping, atau berpasangan. */
export function presetSpanFor(kind: 'kpi' | 'chart', chartIndex: number, preset: BentoPresetId): BentoSpan {
  if (kind === 'kpi') return preset === 'kpi-fokus' ? { w: chartIndex === 0 ? 6 : 2, h: 1 } : { w: 3, h: 1 }
  if (preset === 'besar-atas' && chartIndex === 0) return { w: 12, h: 3 }
  if ((preset === 'besar-kiri' || preset === 'besar-kanan' || preset === 'kpi-fokus') && chartIndex === 0) return { w: 8, h: 3 }
  if ((preset === 'besar-kiri' || preset === 'besar-kanan' || preset === 'kpi-fokus') && chartIndex === 1) return { w: 4, h: 3 }
  return { w: 6, h: 3 }
}

export function clampSpan(span: BentoSpan): BentoSpan {
  const w = Math.min(BENTO_COLUMNS, Math.max(1, Math.round(span.w)))
  const h = Math.min(BENTO_MAX_H, Math.max(1, Math.round(span.h)))
  const next: BentoSpan = { w, h }
  if (span.colStart !== undefined) {
    const colStart = Math.min(BENTO_COLUMNS - w + 1, Math.max(1, Math.round(span.colStart)))
    next.colStart = colStart
  }
  if (span.rowStart !== undefined) next.rowStart = Math.max(1, Math.round(span.rowStart))
  return next
}

export function sanitizeBentoSpan(value: unknown): BentoSpan | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>
  if (typeof record.w !== 'number' || typeof record.h !== 'number') return undefined
  if (!Number.isFinite(record.w) || !Number.isFinite(record.h)) return undefined
  const span: BentoSpan = { w: record.w, h: record.h }
  if (typeof record.colStart === 'number' && Number.isFinite(record.colStart)) span.colStart = record.colStart
  if (typeof record.rowStart === 'number' && Number.isFinite(record.rowStart)) span.rowStart = record.rowStart
  return clampSpan(span)
}

/** Petunjuk ukuran dari pengguna/AI; posisi selalu dihitung ulang oleh composeBentoLayout. */
export function effectiveSpan(widget: DashboardWidget): BentoSpan {
  return sanitizeBentoSpan(widget.span) ?? defaultSpanFor(widget)
}

/** Tinggi piksel area grafik agar pas dengan span baris kartu bento. */
export function bentoChartHeight(span: BentoSpan, hasDescription: boolean): number {
  const total = span.h * BENTO_CELL + (span.h - 1) * BENTO_GAP
  return Math.max(120, total - BENTO_HEADER - (hasDescription ? BENTO_DESC : 0) - 8)
}

export interface BentoPlacement {
  w: number
  h: number
  colStart: number
  rowStart: number
}

/**
 * Menyusun widget menjadi baris-baris rapi ala template dashboard:
 * setiap baris terisi penuh 12 kolom (kartu terakhir melebar mengisi sisa),
 * semua kartu dalam satu baris sama tinggi, dan tidak ada celah antar baris.
 * KPI menjadi strip rata di atas; grafik dikemas berpasangan dengan hero +
 * pendamping sesuai preset. Tukar posisi/resize mengubah urutan/petunjuk ukuran,
 * lalu komposisi dihitung ulang sehingga grid tetap rapi.
 */
export function composeBentoLayout(widgets: DashboardWidget[], preset: BentoPresetId): Map<string, BentoPlacement> {
  const placements = new Map<string, BentoPlacement>()

  // Layout tersimpan dari BentoBuilder membawa posisi terpaku untuk semua widget;
  // hormati susunan itu apa adanya alih-alih menghitung ulang komposisi preset.
  const pinned = widgets.map((widget) => sanitizeBentoSpan(widget.span))
  if (widgets.length > 0 && pinned.every((span) => span?.colStart !== undefined && span?.rowStart !== undefined)) {
    widgets.forEach((widget, index) => {
      const span = pinned[index]!
      placements.set(widget.id, { w: span.w, h: span.h, colStart: span.colStart!, rowStart: span.rowStart! })
    })
    return placements
  }

  const kpis = widgets.filter((widget) => widget.kind === 'kpi')
  const charts = widgets.filter((widget) => widget.kind === 'chart')

  let rowCursor = 1

  function placeRow(items: Array<{ widget: DashboardWidget; w: number; h: number }>) {
    if (items.length === 0) return
    const h = Math.max(...items.map((item) => item.h))
    let col = 1
    items.forEach((item, index) => {
      const w = index === items.length - 1 ? BENTO_COLUMNS - col + 1 : item.w
      placements.set(item.widget.id, { w, h, colStart: col, rowStart: rowCursor })
      col += w
    })
    rowCursor += h
  }

  function placeKpiStrip() {
    for (let i = 0; i < kpis.length; i += 4) {
      const group = kpis.slice(i, i + 4)
      const spans = group.map((widget, index) => sanitizeBentoSpan(widget.span) ?? presetSpanFor('kpi', i + index, preset))
      // Default KPI rows should divide the full width evenly when fewer than
      // four KPI cards are present. Explicitly resized cards and KPI Fokus keep
      // their individual span hints.
      const useEvenDefaultWidths = preset !== 'kpi-fokus'
        && spans.every((span) => span.w === 3 && span.h === 1)
      const rowSpans = useEvenDefaultWidths
        ? spans.map((span) => ({ ...span, w: BENTO_COLUMNS / group.length }))
        : spans
      const h = Math.max(...rowSpans.map((span) => span.h))
      placeRow(group.map((widget, index) => ({ widget, w: rowSpans[index].w, h })))
    }
  }

  const hints = new Map<string, BentoSpan>()
  charts.forEach((widget, chartIndex) => {
    hints.set(widget.id, sanitizeBentoSpan(widget.span) ?? presetSpanFor('chart', chartIndex, preset))
  })

  function packCharts(list: DashboardWidget[]) {
    let current: Array<{ widget: DashboardWidget; w: number; h: number }> = []
    let sum = 0
    for (const widget of list) {
      const hint = hints.get(widget.id)!
      if (current.length > 0 && sum + hint.w > BENTO_COLUMNS) {
        placeRow(current)
        current = []
        sum = 0
      }
      current.push({ widget, w: hint.w, h: hint.h })
      sum += hint.w
    }
    placeRow(current)
  }

  if (preset === 'besar-atas') {
    if (charts.length > 0) packCharts([charts[0]!])
    placeKpiStrip()
    packCharts(charts.slice(1))
  } else if (preset === 'besar-kanan' && charts.length >= 2) {
    placeKpiStrip()
    packCharts([charts[1]!, charts[0]!, ...charts.slice(2)])
  } else {
    placeKpiStrip()
    packCharts(charts)
  }

  return placements
}

/** Menulis ulang petunjuk ukuran sesuai preset (dipakai saat preset dipilih/di-reset). */
export function applyBentoPreset(widgets: DashboardWidget[], preset: BentoPresetId): DashboardWidget[] {
  let kpiIndex = 0
  let chartIndex = 0
  return widgets.map((widget) => {
    if (widget.kind === 'kpi') {
      return { ...widget, span: presetSpanFor('kpi', kpiIndex++, preset) }
    }
    if (widget.kind === 'chart') {
      return { ...widget, span: presetSpanFor('chart', chartIndex++, preset) }
    }
    return widget
  })
}

/**
 * Menukar slot dua kartu: posisi array, urutan, dan (mode grid) span dipertukarkan
 * sehingga komposisi terpaku tetap bebas tumpang tindih. Posisi array ikut ditukar
 * karena store menomori ulang `order` berdasarkan index; mode stacked hanya menukar urutan.
 */
export function swapWidgetSlots(widgets: DashboardWidget[], aId: string, bId: string, stacked = false): DashboardWidget[] {
  const aIndex = widgets.findIndex((widget) => widget.id === aId)
  const bIndex = widgets.findIndex((widget) => widget.id === bId)
  if (aIndex === -1 || bIndex === -1 || aIndex === bIndex) return widgets
  const a = widgets[aIndex]
  const b = widgets[bIndex]
  const next = [...widgets]
  next[aIndex] = { ...b, order: aIndex, span: stacked ? b.span : a.span }
  next[bIndex] = { ...a, order: bIndex, span: stacked ? a.span : b.span }
  return next
}