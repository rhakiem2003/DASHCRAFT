import type { ChartType, DatasetColumn } from '@/domain/dataset.types'
import type {
  ChartWidgetConfig,
  KpiWidgetConfig,
} from '@/domain/dashboard.types'
import { requiresNumericColumn } from './aggregation.service'

const SERIES_CHART_TYPES: ChartType[] = ['column', 'bar', 'line', 'area', 'heatmap']
const STACKABLE_CHART_TYPES: ChartType[] = ['column', 'bar', 'area']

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

export function validateChartConfig(
  config: ChartWidgetConfig,
  columns: DatasetColumn[],
): string[] {
  const problems: string[] = []
  const category = findColumn(columns, config.categoryFieldId)
  const value = findColumn(columns, config.valueFieldId)

  if (!category) {
    problems.push('Pilih kolom kategori yang valid.')
  }

  if (requiresNumericColumn(config.aggregation)) {
    if (!value) {
      problems.push('Pilih kolom nilai untuk agregasi ini.')
    } else if (value.type !== 'number') {
      problems.push(`Kolom "${value.displayName}" bukan kolom angka.`)
    }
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
    if (!series) {
      problems.push('Kolom pemecah seri tidak ditemukan.')
    } else if (series.id === config.categoryFieldId) {
      problems.push('Kolom pemecah seri harus berbeda dari kolom kategori.')
    }
  }

  if (chartUsesSecondaryValue(config.chartType)) {
    const secondary = findColumn(columns, config.secondaryValueFieldId)
    if (!secondary) {
      problems.push('Pilih kolom angka kedua.')
    } else if (requiresNumericColumn(config.secondaryAggregation ?? 'sum') && secondary.type !== 'number') {
      problems.push(`Kolom "${secondary.displayName}" bukan kolom angka.`)
    }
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

  if (requiresNumericColumn(config.metric)) {
    if (!field) {
      problems.push('Pilih kolom angka untuk metrik ini.')
    } else if (field.type !== 'number') {
      problems.push(`Kolom "${field.displayName}" bukan kolom angka.`)
    }
  }

  if (config.metric === 'distinctCount' && !field) {
    problems.push('Pilih kolom untuk menghitung nilai unik.')
  }

  return problems
}

export function findDatasetColumn(
  columns: DatasetColumn[],
  id?: string,
): DatasetColumn | undefined {
  return findColumn(columns, id)
}
