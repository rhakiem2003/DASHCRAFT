export type ColumnType = 'text' | 'number' | 'date' | 'boolean' | 'unknown'

export type Aggregation =
  | 'count'
  | 'sum'
  | 'average'
  | 'min'
  | 'max'
  | 'distinctCount'

export type ChartType =
  | 'column'
  | 'bar'
  | 'line'
  | 'area'
  | 'pie'
  | 'combo'
  | 'scatter'
  | 'heatmap'
  | 'histogram'
  | 'table'

export type DateGroup = 'day' | 'month' | 'year'

export type SourceFileType = 'xlsx' | 'xls' | 'csv' | 'json' | 'pdf' | 'image'

export interface DatasetColumn {
  id: string
  originalName: string
  displayName: string
  type: ColumnType
  nullCount: number
  distinctCount: number
  sampleValues: unknown[]
  inferenceConfidence: number
  /** Values that do not match the currently selected type. Never removed from the dataset. */
  typeMismatchCount: number
}

export type DatasetRow = Record<string, unknown>

/**
 * Structural subset of the File System Access API handle. Declared locally
 * because lib.dom does not ship showOpenFilePicker types; handles survive
 * structured clone into IndexedDB on Chromium browsers.
 */
export interface LinkedFileHandle {
  kind: 'file'
  name: string
  getFile(): Promise<File>
  queryPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>
  requestPermission?(descriptor?: { mode?: 'read' | 'readwrite' }): Promise<PermissionState>
}

export interface DatasetWarning {
  code: string
  message: string
  affectedCount?: number
  severity: 'info' | 'warning' | 'error'
}

export interface DatasetPrepAuditEntry {
  id: string
  appliedAt: string
  problemCode: string
  columnId?: string
  actionLabel: string
  affectedCount: number
  description: string
}

export interface Dataset {
  id: string
  name: string
  sourceFileName: string
  sourceFileType: SourceFileType
  sourceSheetName?: string
  sourceHandle?: LinkedFileHandle
  createdAt: string
  updatedAt: string
  rowCount: number
  columns: DatasetColumn[]
  rows: DatasetRow[]
  warnings: DatasetWarning[]
  /** Recent, user-approved data preparation actions for traceability. */
  prepAudit?: DatasetPrepAuditEntry[]
}
