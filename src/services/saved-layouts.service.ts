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

export function getSavedCustomLayouts(): SavedCustomLayout[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    return JSON.parse(raw) as SavedCustomLayout[]
  } catch {
    return []
  }
}

export function saveCustomLayout(name: string, placements: Array<{ widgetId: string; span?: BentoSpan; freeformPos?: FreeformPos }>): SavedCustomLayout {
  const layouts = getSavedCustomLayouts()
  const newLayout: SavedCustomLayout = {
    id: `custom-${Date.now()}`,
    name,
    createdAt: new Date().toISOString(),
    widgetPlacements: placements,
  }
  const updated = [newLayout, ...layouts]
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
  } catch (err) {
    console.error('Failed to save layout preset:', err)
  }
  return newLayout
}

export function deleteCustomLayout(id: string): SavedCustomLayout[] {
  const layouts = getSavedCustomLayouts().filter((l) => l.id !== id)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(layouts))
  } catch (err) {
    console.error('Failed to delete custom layout:', err)
  }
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
