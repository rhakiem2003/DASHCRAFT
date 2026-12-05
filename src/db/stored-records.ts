import type { Dashboard, DashboardWidget } from '@/domain/dashboard.types'
import type { StoredDashboard } from './database'

function isNonEmptyRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export const STORED_DASHBOARD_SCHEMA_VERSION = 1

// Jika DashboardWidget mendapat jenis baru, TypeScript menolak objek ini sampai jenis itu ditambahkan.
const WIDGET_KINDS = {
  kpi: true,
  chart: true,
  textbox: true,
  container: true,
} satisfies Record<DashboardWidget['kind'], true>

/** Membuang widget yang bentuknya rusak supaya satu entri buruk tidak merusak seluruh dashboard. */
export function dropMalformedWidgets(widgets: unknown[]): DashboardWidget[] {
  return widgets.filter(
    (widget): widget is DashboardWidget =>
      isNonEmptyRecord(widget) &&
      typeof widget.id === 'string' &&
      typeof widget.kind === 'string' &&
      Object.hasOwn(WIDGET_KINDS, widget.kind),
  )
}
/**
 * Guard bentuk record dashboard yang dibaca dari IndexedDB.
 * Record rusak diperlakukan seperti dashboard yang tidak ada, bukan crash render.
 */
export function isStoredDashboardShape(value: unknown): value is StoredDashboard {
  if (!isNonEmptyRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.datasetId === 'string' &&
    typeof value.createdAt === 'string' &&
    typeof value.updatedAt === 'string' &&
    typeof value.datasetFileName === 'string' &&
    typeof value.rowCount === 'number' &&
    Array.isArray(value.widgets) &&
    Array.isArray(value.filters) &&
    isNonEmptyRecord(value.filterState)
  )
}

export function toDomainDashboard(stored: StoredDashboard): Dashboard {
  return {
    id: stored.id,
    name: stored.name,
    datasetId: stored.datasetId,
    createdAt: stored.createdAt,
    updatedAt: stored.updatedAt,
    widgets: dropMalformedWidgets(stored.widgets),
    filters: stored.filters,
    background: stored.background,
    layout: stored.layout,
    insightEdits: stored.insightEdits,
  }
}
