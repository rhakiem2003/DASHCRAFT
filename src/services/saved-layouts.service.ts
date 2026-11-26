import type { BentoSpan, FreeformPos, DashboardWidget } from '@/domain/dashboard.types'

export interface SavedCustomLayout {
  id: string
  name: string
  createdAt: string
  widgetPlacements: Array<{
    widgetId: string
    span?: BentoSpan
    freeformPos?: FreeformPos
  }>
}

const STORAGE_KEY = 'dashcraft_saved_custom_layouts'

function readStoredCustomLayouts(): SavedCustomLayout[] {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (!raw) return []
  const parsed: unknown = JSON.parse(raw)
  if (!Array.isArray(parsed)) throw new Error('Data preset tersimpan tidak valid. Tidak ada preset yang ditimpa.')
  return parsed as SavedCustomLayout[]
}

export function getSavedCustomLayouts(): SavedCustomLayout[] {
  try {
    return readStoredCustomLayouts()
  } catch {
    return []
  }
}

export function saveCustomLayout(name: string, placements: Array<{ widgetId: string; span?: BentoSpan; freeformPos?: FreeformPos }>): SavedCustomLayout {
  // Mutation paths use strict reads so an unreadable/corrupt store is never
  // silently replaced with an empty list.
  const layouts = readStoredCustomLayouts()
  const newLayout: SavedCustomLayout = {
    id: `custom-${Date.now()}`,
    name,
    createdAt: new Date().toISOString(),
    widgetPlacements: placements,
  }
  const updated = [newLayout, ...layouts]
  // Let the caller report failure instead of showing a false success state.
  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
  return newLayout
}

export function deleteCustomLayout(id: string): SavedCustomLayout[] {
  const layouts = readStoredCustomLayouts().filter((l) => l.id !== id)
  localStorage.setItem(STORAGE_KEY, JSON.stringify(layouts))
  return layouts
}

export function applySavedLayout(widgets: DashboardWidget[], layout: SavedCustomLayout): DashboardWidget[] {
  const placementMap = new Map<string, { span?: BentoSpan; freeformPos?: FreeformPos }>()
  layout.widgetPlacements.forEach((p) => {
    placementMap.set(p.widgetId, { span: p.span, freeformPos: p.freeformPos })
  })

  return widgets.map((widget) => {
    const placement = placementMap.get(widget.id)
    if (!placement) return widget
    return {
      ...widget,
      span: placement.span ?? widget.span,
      freeformPos: placement.freeformPos ?? widget.freeformPos,
    }
  })
}
