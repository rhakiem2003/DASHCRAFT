import type { ChartType, ColumnType, DatasetColumn } from '@/domain/dataset.types'
import type {
  ChartColorMode,
  ChartWidgetConfig,
  KpiWidgetConfig,
} from '@/domain/dashboard.types'
import { requiresNumericColumn } from './aggregation.service'

const SERIES_CHART_TYPES: ChartType[] = ['column', 'bar', 'line', 'area', 'heatmap']
const STACKABLE_CHART_TYPES: ChartType[] = ['column', 'bar', 'area']

export function chartCanColorCategories(chartType: ChartType): boolean {
  return chartType === 'column' || chartType === 'bar'
}

/**
 * Warna per kategori hanya disarankan untuk kategori diskret (teks/boolean):
 * kategori tanggal/angka adalah deret kontinu, satu warna menjaga fokus pada tren.
 */
export function defaultColorMode(chartType: ChartType, categoryType?: ColumnType): ChartColorMode {
  if (!chartCanColorCategories(chartType)) return 'single'
  return categoryType === 'text' || categoryType === 'boolean' ? 'category' : 'single'
}

export function chartUsesSeries(chartType: ChartType): boolean {
  return SERIES_CHART_TYPES.includes(chartType)
}

export function chartCanStack(chartType: ChartType): boolean {
  return STACKABLE_CHART_TYPES.includes(chartType)
}

export function chartUsesSecondaryValue(chartType: ChartType): boolean {
  return chartType === 'combo' || chartType === 'scatter'
}

function findColumn(columns: DatasetColumn[], id?: string): DatasetColumn | undefined {
  if (!id) return undefined
  return columns.find((column) => column.id === id)
}

function validateSegmentComparison(
  field: DatasetColumn | undefined,
  valueA: string | undefined,
  valueB: string | undefined,
  problems: string[],
): void {
  if (!field || field.type === 'number' || field.type === 'date') {
    problems.push('Pilih kolom kategori yang valid untuk perbandingan segmen.')
  }
  if (!valueA || !valueB) {
    problems.push('Pilih nilai untuk Segmen A dan Segmen B.')
  } else if (valueA === valueB) {
    problems.push('Segmen A dan Segmen B harus berbeda.')
  }
}

export function validateChartConfig(
  config: ChartWidgetConfig,
  columns: DatasetColumn[],
): string[] {
  const problems: string[] = []
  const category = findColumn(columns, config.categoryFieldId)
  const value = findColumn(columns, config.valueFieldId)

  if (!category) problems.push('Pilih kolom kategori yang valid.')

  if (requiresNumericColumn(config.aggregation)) {
    if (!value) problems.push('Pilih kolom nilai untuk agregasi ini.')
    else if (value.type !== 'number') problems.push(`Kolom "${value.displayName}" bukan kolom angka.`)
  }
  if (config.aggregation === 'distinctCount' && !value) {
    problems.push('Pilih kolom untuk menghitung nilai unik.')
  }
  if (category?.type === 'date' && !config.dateGroup) {
    problems.push('Pilih pengelompokan tanggal.')
  }
  if (config.chartType === 'histogram' && category && category.type !== 'number') {
    problems.push('Histogram membutuhkan kolom angka sebagai sumbu.')
  }
  if (config.chartType === 'heatmap' && !config.seriesFieldId) {
    problems.push('Pilih kolom kategori kedua untuk kolom matriks.')
  }

  if (config.seriesFieldId && chartUsesSeries(config.chartType)) {
    const series = findColumn(columns, config.seriesFieldId)
    if (!series) problems.push('Kolom pemecah seri tidak ditemukan.')
    else if (series.id === config.categoryFieldId) problems.push('Kolom pemecah seri harus berbeda dari kolom kategori.')
  }
  if (chartUsesSecondaryValue(config.chartType)) {
    const secondary = findColumn(columns, config.secondaryValueFieldId)
    if (!secondary) problems.push('Pilih kolom angka kedua.')
    else if (requiresNumericColumn(config.secondaryAggregation ?? 'sum') && secondary.type !== 'number') {
      problems.push(`Kolom "${secondary.displayName}" bukan kolom angka.`)
    }
  }

  if (config.comparisonType === 'period') {
    if (category?.type !== 'date') problems.push('Perbandingan periode membutuhkan kolom kategori bertipe tanggal.')
    if (config.seriesFieldId) problems.push('Hapus pemecah seri agar perbandingan periode dapat dihitung.')
  }
  if (config.comparisonType === 'category') {
    if (!chartUsesSeries(config.chartType)) problems.push('Pilih grafik kolom, batang, garis, atau area untuk membandingkan kategori kedua.')
    if (!config.seriesFieldId) problems.push('Pilih kolom kedua pada bagian "Pecah per".')
  }
  if (config.comparisonType === 'segment') {
    if (config.seriesFieldId) problems.push('Hapus pemecah seri untuk membandingkan dua segmen.')
    validateSegmentComparison(
      findColumn(columns, config.comparisonFieldId),
      config.comparisonValueA,
      config.comparisonValueB,
      problems,
    )
  }
  if (config.comparisonType === 'target') {
    if (!Number.isFinite(config.comparisonValue)) problems.push('Masukkan nilai target yang valid.')
    if (config.seriesFieldId) problems.push('Hapus pemecah seri untuk menampilkan perbandingan target.')
  }

  if (!Number.isFinite(config.limit) || config.limit < 1 || config.limit > 200) {
    problems.push('Batas kategori harus antara 1 dan 200.')
  }
  return problems
}

export function validateKpiConfig(
  config: KpiWidgetConfig,
  columns: DatasetColumn[],
): string[] {
  const problems: string[] = []
  const field = findColumn(columns, config.fieldId)
  const secondaryField = findColumn(columns, config.secondaryFieldId)

  if (config.metric === 'margin' || config.metric === 'rate') {
    if (!field || field.type !== 'number') problems.push('Pilih kolom angka pertama untuk metrik ini.')
    if (!secondaryField || secondaryField.type !== 'number') problems.push('Pilih kolom angka kedua untuk metrik ini.')
    if (field && secondaryField && field.id === secondaryField.id) {
      problems.push('Pilih dua kolom angka yang berbeda.')
    }
  } else if (config.metric !== 'count') {
    if (requiresNumericColumn(config.metric)) {
      if (!field) problems.push('Pilih kolom angka untuk metrik ini.')
      else if (field.type !== 'number') problems.push(`Kolom "${field.displayName}" bukan kolom angka.`)
    }
    if (config.metric === 'distinctCount' && !field) {
      problems.push('Pilih kolom untuk menghitung nilai unik.')
    }
  }

  if (config.comparisonType === 'period') {
    const dateField = findColumn(columns, config.comparisonFieldId)
    if (!dateField || dateField.type !== 'date') problems.push('Pilih kolom tanggal untuk perbandingan periode.')
  }
  if (config.comparisonType === 'segment') {
    validateSegmentComparison(
      findColumn(columns, config.comparisonFieldId),
      config.comparisonValueA,
      config.comparisonValueB,
      problems,
    )
  }
  if (config.comparisonType === 'target' && !Number.isFinite(config.comparisonValue)) {
    problems.push('Masukkan nilai target yang valid.')
  }
  return problems
}

export function findDatasetColumn(
  columns: DatasetColumn[],
  id?: string,
): DatasetColumn | undefined {
  return findColumn(columns, id)
}
