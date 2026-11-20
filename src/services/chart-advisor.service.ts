import type { Aggregation, ChartType, Dataset, DatasetColumn } from '@/domain/dataset.types'
import type { ChartRecommendation, ChartSpec } from '@/domain/dashboard.types'
import { chooseDateGroup, dimensionScore, numericScore } from './recommendation-scoring'

export type ColumnRole =
  | 'measure'
  | 'dimension'
  | 'highCardinality'
  | 'date'
  | 'binary'
  | 'identifier'

export const COLUMN_ROLE_LABELS: Record<ColumnRole, string> = {
  measure: 'Angka',
  dimension: 'Kategori',
  highCardinality: 'Kategori dengan banyak nilai',
  date: 'Tanggal',
  binary: 'Dua nilai (Ya/Tidak)',
  identifier: 'ID unik',
}

export const CHART_TYPE_LABELS: Record<ChartType, string> = {
  column: 'Batang tegak',
  bar: 'Batang mendatar',
  line: 'Garis',
  area: 'Area',
  pie: 'Donut',
  combo: 'Kombinasi batang + garis',
  scatter: 'Scatter',
  heatmap: 'Matriks (heatmap)',
  histogram: 'Histogram',
  table: 'Tabel',
}

const IDENTIFIER_PATTERN = /(^|[\s_-])(id|no\.?|nomor|kode|code|nik|sku|invoice)([\s_-]|$)/i
const DIMENSION_MAX_VALUES = 12
const PIE_MAX_SLICES = 6
const ADDITIVE_AGGREGATIONS: Aggregation[] = ['sum', 'count']

export function classifyColumn(column: DatasetColumn, rowCount: number): ColumnRole {
  if (column.type === 'date') return 'date'
  if (column.type === 'number') {
    return IDENTIFIER_PATTERN.test(column.displayName) ? 'identifier' : 'measure'
  }
  if (
    IDENTIFIER_PATTERN.test(column.displayName) ||
    (column.distinctCount > 20 && column.distinctCount >= rowCount * 0.9)
  ) {
    return 'identifier'
  }
  if (column.distinctCount === 2) return 'binary'
  if (column.distinctCount <= DIMENSION_MAX_VALUES) return 'dimension'
  return 'highCardinality'
}

export function describeColumnRole(column: DatasetColumn, rowCount: number): string {
  const role = classifyColumn(column, rowCount)
  const label = COLUMN_ROLE_LABELS[role]
  if (role === 'dimension' || role === 'binary' || role === 'highCardinality') {
    return `${label}, ${column.distinctCount} nilai`
  }
  return label
}

function isGroupingRole(role: ColumnRole): boolean {
  return role === 'dimension' || role === 'binary'
}

export function rankMeasures(columns: DatasetColumn[], rowCount: number): DatasetColumn[] {
  return columns
    .filter((column) => classifyColumn(column, rowCount) === 'measure')
    .sort((a, b) => numericScore(a) - numericScore(b))
}

export function rankDimensions(columns: DatasetColumn[], rowCount: number): DatasetColumn[] {
  return columns
    .filter((column) => isGroupingRole(classifyColumn(column, rowCount)))
    .sort((a, b) => dimensionScore(b) - dimensionScore(a))
}

export interface ChartAdvice {
  id: string
  chartType: ChartType
  label: string
  score: number
  suitable: boolean
  reason: string
  patch: Partial<ChartSpec>
}

export function adviceIdForSpec(spec: ChartSpec): string {
  if (spec.chartType === 'column' && spec.seriesFieldId && spec.stackMode === 'stacked') {
    return 'column-stacked'
  }
  return spec.chartType
}

// Series settings are reset unless the advice sets them, so the result matches the advice reason.
export function applyAdvice<T extends ChartSpec>(spec: T, advice: ChartAdvice): T {
  return {
    ...spec,
    seriesFieldId: undefined,
    stackMode: undefined,
    ...advice.patch,
    chartType: advice.chartType,
  }
}

interface AdviceContext {
  category: DatasetColumn
  role: ColumnRole
  value?: DatasetColumn
  secondMeasure?: DatasetColumn
  seriesCandidate?: DatasetColumn
  additive: boolean
}

function suitable(
  id: string,
  chartType: ChartType,
  score: number,
  reason: string,
  patch: Partial<ChartSpec> = {},
  label = CHART_TYPE_LABELS[chartType],
): ChartAdvice {
  return { id, chartType, label, score, suitable: true, reason, patch }
}

function unsuitable(
  id: string,
  chartType: ChartType,
  reason: string,
  label = CHART_TYPE_LABELS[chartType],
): ChartAdvice {
  return { id, chartType, label, score: 0, suitable: false, reason, patch: {} }
}

function valueName(ctx: AdviceContext): string {
  return ctx.value?.displayName ?? 'jumlah data'
}

function secondMeasureAdvice(
  ctx: AdviceContext,
  chartType: 'combo' | 'scatter',
  score: number,
  reason: (second: DatasetColumn) => string,
  extraPatch: Partial<ChartSpec> = {},
): ChartAdvice {
  if (!ctx.secondMeasure) {
    return unsuitable(chartType, chartType, 'Butuh dua kolom angka yang berbeda.')
  }
  return suitable(chartType, chartType, score, reason(ctx.secondMeasure), {
    secondaryValueFieldId: ctx.secondMeasure.id,
    secondaryAggregation: 'sum',
    ...extraPatch,
  })
}

function seriesAdvice(
  ctx: AdviceContext,
  id: string,
  chartType: ChartType,
  score: number,
  reason: (series: DatasetColumn) => string,
  extraPatch: Partial<ChartSpec> = {},
  label?: string,
): ChartAdvice {
  if (!ctx.seriesCandidate) {
    return unsuitable(id, chartType, 'Butuh kolom kategori kedua untuk dipecah.', label)
  }
  return suitable(
    id,
    chartType,
    score,
    reason(ctx.seriesCandidate),
    { seriesFieldId: ctx.seriesCandidate.id, ...extraPatch },
    label,
  )
}

function adviseForDate(ctx: AdviceContext): ChartAdvice[] {
  const v = valueName(ctx)
  return [
    suitable('line', 'line', 95, `Tanggal berurutan: garis paling jelas untuk melihat naik-turun ${v}.`, {
      sort: 'ascending',
    }),
    suitable('area', 'area', 80, `Seperti garis, sekaligus menonjolkan besarnya ${v} per periode.`, {
      sort: 'ascending',
    }),
    suitable('column', 'column', 70, 'Batang tegak cocok bila jumlah periodenya sedikit (≤ 12).', {
      sort: 'ascending',
      stackMode: 'clustered',
    }),
    secondMeasureAdvice(ctx, 'combo', 72, (second) =>
      `Bandingkan ${v} (batang) dan ${second.displayName} (garis) di periode yang sama.`,
    ),
    seriesAdvice(ctx, 'heatmap', 'heatmap', 60, (series) =>
      `Matriks periode × ${series.displayName} memperlihatkan pola musiman.`,
    ),
    suitable('table', 'table', 40, 'Menampilkan angka persis per periode.'),
    unsuitable('bar', 'bar', 'Waktu dibaca dari kiri ke kanan; batang mendatar menyulitkan.'),
    unsuitable('pie', 'pie', 'Donut tidak menunjukkan urutan waktu.'),
    unsuitable('scatter', 'scatter', 'Scatter butuh kategori, bukan tanggal.'),
    unsuitable('histogram', 'histogram', 'Histogram butuh kolom angka sebagai sumbu.'),
  ]
}

function pieAdvice(ctx: AdviceContext, score: number): ChartAdvice {
  const n = ctx.category.distinctCount
  const name = ctx.category.displayName
  if (!ctx.additive) {
    return unsuitable('pie', 'pie', 'Rata-rata, minimum, atau maksimum tidak bisa dijadikan porsi dari total.')
  }
  if (n > PIE_MAX_SLICES) {
    return unsuitable('pie', 'pie', `${name} punya ${n} nilai; terlalu banyak irisan untuk dibandingkan.`)
  }
  return suitable('pie', 'pie', score, `Hanya ${n} nilai: donut menunjukkan porsi tiap ${name} dari total.`, {
    sort: 'descending',
  })
}

function stackedAdvice(ctx: AdviceContext, score: number): ChartAdvice {
  if (!ctx.additive) {
    return unsuitable(
      'column-stacked',
      'column',
      'Tumpukan hanya bermakna untuk total atau jumlah data.',
      'Batang bertumpuk',
    )
  }
  return seriesAdvice(
    ctx,
    'column-stacked',
    'column',
    score,
    (series) => `Total per ${ctx.category.displayName} sekaligus komposisi per ${series.displayName}.`,
    { stackMode: 'stacked', sort: 'descending' },
    'Batang bertumpuk',
  )
}

function adviseForDimension(ctx: AdviceContext): ChartAdvice[] {
  const n = ctx.category.distinctCount
  const name = ctx.category.displayName
  const v = valueName(ctx)
  const notOrdered = `Garis menyiratkan urutan, sedangkan ${name} tidak berurutan.`
  return [
    suitable('column', 'column', n <= 8 ? 90 : 75, `Membandingkan ${n} ${name} berdampingan, diurutkan dari ${v} tertinggi.`, {
      sort: 'descending',
      stackMode: 'clustered',
    }),
    suitable('bar', 'bar', n > 8 ? 90 : 80, 'Batang mendatar: label panjang tetap terbaca dan cocok untuk ranking.', {
      sort: 'descending',
    }),
    pieAdvice(ctx, 78),
    seriesAdvice(ctx, 'heatmap', 'heatmap', 82, (series) =>
      `Matriks ${name} × ${series.displayName}: kombinasi terkuat langsung terlihat.`,
    ),
    stackedAdvice(ctx, 74),
    secondMeasureAdvice(ctx, 'combo', 68, (second) =>
      `${v} (batang) dan ${second.displayName} (garis) per ${name} dalam satu grafik.`,
    ),
    secondMeasureAdvice(ctx, 'scatter', n >= 5 ? 60 : 40, (second) =>
      `Hubungan ${second.displayName} dan ${v}: tiap titik satu ${name}.`,
    ),
    suitable('table', 'table', 50, `Menampilkan angka persis per ${name}.`),
    unsuitable('line', 'line', notOrdered),
    unsuitable('area', 'area', notOrdered),
    unsuitable('histogram', 'histogram', 'Histogram butuh kolom angka sebagai sumbu.'),
  ]
}

function adviseForBinary(ctx: AdviceContext): ChartAdvice[] {
  const name = ctx.category.displayName
  const pie = pieAdvice(ctx, 90)
  return [
    pie.suitable
      ? { ...pie, reason: `Hanya 2 nilai: donut langsung memperlihatkan perbandingan porsi ${name}.` }
      : pie,
    suitable('column', 'column', 80, `Membandingkan dua nilai ${name} berdampingan.`, {
      sort: 'descending',
      stackMode: 'clustered',
    }),
    suitable('bar', 'bar', 70, 'Batang mendatar untuk dua nilai.', { sort: 'descending' }),
    stackedAdvice(ctx, 70),
    seriesAdvice(ctx, 'heatmap', 'heatmap', 65, (series) =>
      `Matriks ${name} × ${series.displayName}.`,
    ),
    suitable('table', 'table', 45, `Menampilkan angka persis per ${name}.`),
    unsuitable('line', 'line', `Garis menyiratkan urutan, sedangkan ${name} tidak berurutan.`),
    unsuitable('area', 'area', `Area menyiratkan urutan, sedangkan ${name} tidak berurutan.`),
    unsuitable('combo', 'combo', 'Kombinasi kurang bermakna untuk dua nilai saja.'),
    unsuitable('scatter', 'scatter', 'Dua titik saja tidak memperlihatkan pola.'),
    unsuitable('histogram', 'histogram', 'Histogram butuh kolom angka sebagai sumbu.'),
  ]
}

function adviseForHighCardinality(ctx: AdviceContext): ChartAdvice[] {
  const n = ctx.category.distinctCount
  const name = ctx.category.displayName
  const v = valueName(ctx)
  return [
    suitable('bar', 'bar', 92, `${name} punya ${n} nilai: tampilkan Top 10 sebagai batang mendatar.`, {
      sort: 'descending',
      limit: 10,
    }),
    suitable('table', 'table', 70, `Daftar ${name} dengan angka persis.`, { limit: 50 }),
    secondMeasureAdvice(ctx, 'scatter', 70, (second) =>
      `Banyak titik: scatter memperlihatkan pola ${second.displayName} vs ${v} per ${name}.`,
      { limit: 200 },
    ),
    suitable('column', 'column', 55, 'Bisa, tetapi label akan berdesakan; dibatasi Top 10.', {
      sort: 'descending',
      limit: 10,
      stackMode: 'clustered',
    }),
    seriesAdvice(ctx, 'heatmap', 'heatmap', 50, (series) =>
      `Matriks Top 10 ${name} × ${series.displayName}.`,
      { sort: 'descending', limit: 10 },
    ),
    secondMeasureAdvice(ctx, 'combo', 45, (second) =>
      `${v} dan ${second.displayName} untuk Top 10 ${name}.`,
      { sort: 'descending', limit: 10 },
    ),
    unsuitable('pie', 'pie', `${name} punya ${n} nilai; terlalu banyak irisan.`),
    unsuitable('line', 'line', `Garis menyiratkan urutan, sedangkan ${name} tidak berurutan.`),
    unsuitable('area', 'area', `Area menyiratkan urutan, sedangkan ${name} tidak berurutan.`),
    unsuitable('histogram', 'histogram', 'Histogram butuh kolom angka sebagai sumbu.'),
  ]
}

function adviseForIdentifier(ctx: AdviceContext): ChartAdvice[] {
  const name = ctx.category.displayName
  const notGroupable = `${name} adalah ID unik; tiap kelompok hanya berisi 1 baris.`
  return [
    suitable('table', 'table', 85, `${name} adalah ID unik; tampilkan sebagai tabel.`, {
      sort: 'none',
      limit: 50,
    }),
    secondMeasureAdvice(ctx, 'scatter', 75, (second) =>
      `Tiap titik satu ${name}: lihat hubungan ${second.displayName} dan ${valueName(ctx)}.`,
      { limit: 200 },
    ),
    ...(['column', 'bar', 'line', 'area', 'pie', 'combo', 'heatmap', 'histogram'] as const).map(
      (type) => unsuitable(type, type, notGroupable),
    ),
  ]
}

function adviseForMeasure(ctx: AdviceContext): ChartAdvice[] {
  const name = ctx.category.displayName
  const exact = `Mengelompokkan per nilai ${name} yang persis jarang bermakna; pakai histogram.`
  return [
    suitable('histogram', 'histogram', 92, `${name} adalah angka: histogram menunjukkan sebaran nilainya.`, {
      aggregation: 'count',
      valueFieldId: undefined,
      limit: 10,
      sort: 'none',
    }),
    suitable('table', 'table', 40, `Menampilkan angka per nilai ${name}.`),
    ...(['column', 'bar', 'line', 'area', 'pie', 'combo', 'scatter', 'heatmap'] as const).map(
      (type) => unsuitable(type, type, exact),
    ),
  ]
}

export function adviseChartTypes(
  spec: ChartSpec,
  columns: DatasetColumn[],
  rowCount: number,
): ChartAdvice[] {
  const category = columns.find((column) => column.id === spec.categoryFieldId)
  if (!category) return []

  const value = columns.find((column) => column.id === spec.valueFieldId)
  const measures = rankMeasures(columns, rowCount)
  const secondMeasure =
    columns.find((column) => column.id === spec.secondaryValueFieldId) ??
    measures.find((column) => column.id !== value?.id && column.id !== category.id)
  const seriesCandidate =
    columns.find((column) => column.id === spec.seriesFieldId && column.id !== category.id) ??
    rankDimensions(columns, rowCount).find((column) => column.id !== category.id)

  const ctx: AdviceContext = {
    category,
    role: classifyColumn(category, rowCount),
    value,
    secondMeasure,
    seriesCandidate,
    additive: ADDITIVE_AGGREGATIONS.includes(spec.aggregation),
  }

  const advice = (() => {
    switch (ctx.role) {
      case 'date':
        return adviseForDate(ctx)
      case 'dimension':
        return adviseForDimension(ctx)
      case 'binary':
        return adviseForBinary(ctx)
      case 'highCardinality':
        return adviseForHighCardinality(ctx)
      case 'identifier':
        return adviseForIdentifier(ctx)
      case 'measure':
        return adviseForMeasure(ctx)
    }
  })()

  return advice.sort((a, b) => Number(b.suitable) - Number(a.suitable) || b.score - a.score)
}

function specKey(spec: ChartSpec): string {
  return [
    spec.chartType,
    spec.categoryFieldId ?? '',
    spec.valueFieldId ?? '',
    spec.aggregation,
    spec.seriesFieldId ?? '',
    spec.secondaryValueFieldId ?? '',
  ].join('|')
}

function dateGroupLabel(group: ChartSpec['dateGroup']): string {
  return group === 'day' ? 'Hari' : group === 'month' ? 'Bulan' : 'Tahun'
}

export function suggestVisuals(dataset: Dataset, existing: ChartSpec[]): ChartRecommendation[] {
  const { columns, rows } = dataset
  const rowCount = rows.length
  const measures = rankMeasures(columns, rowCount)
  const dimensions = rankDimensions(columns, rowCount)
  const wideDimensions = columns.filter(
    (column) => classifyColumn(column, rowCount) === 'highCardinality',
  )
  const identifiers = columns.filter((column) => classifyColumn(column, rowCount) === 'identifier')
  const dateColumn = columns.find((column) => column.type === 'date')
  const [m1, m2] = measures
  const base = { aggregation: 'sum' as Aggregation, dateGroup: 'month' as const, sort: 'descending' as const, limit: 10 }
  const ideas: ChartRecommendation[] = []

  if (dateColumn && m1) {
    const dateGroup = chooseDateGroup(rows, dateColumn)
    const per = dateGroupLabel(dateGroup)
    ideas.push({
      ...base,
      title: `Tren ${m1.displayName} per ${per}`,
      reason: 'Tanggal + angka: garis memperlihatkan naik-turun dari waktu ke waktu.',
      chartType: 'line',
      categoryFieldId: dateColumn.id,
      valueFieldId: m1.id,
      dateGroup,
      sort: 'ascending',
      limit: 24,
    })
    if (m2) {
      ideas.push({
        ...base,
        title: `${m1.displayName} vs ${m2.displayName} per ${per}`,
        reason: 'Dua angka di periode yang sama: batang untuk yang satu, garis untuk yang lain.',
        chartType: 'combo',
        categoryFieldId: dateColumn.id,
        valueFieldId: m1.id,
        secondaryValueFieldId: m2.id,
        secondaryAggregation: 'sum',
        dateGroup,
        sort: 'ascending',
        limit: 24,
      })
    }
    if (dimensions[0]) {
      ideas.push({
        ...base,
        title: `${m1.displayName} per ${per} × ${dimensions[0].displayName}`,
        reason: 'Matriks periode × kategori memperlihatkan pola musiman per kategori.',
        chartType: 'heatmap',
        categoryFieldId: dateColumn.id,
        valueFieldId: m1.id,
        seriesFieldId: dimensions[0].id,
        dateGroup,
        sort: 'ascending',
        limit: 24,
      })
    }
  }

  for (const dimension of dimensions.slice(0, 4)) {
    if (m1) {
      ideas.push({
        ...base,
        title: `${m1.displayName} per ${dimension.displayName}`,
        reason: `Membandingkan ${m1.displayName} antar ${dimension.displayName}, dari yang tertinggi.`,
        chartType: dimension.distinctCount <= 8 ? 'column' : 'bar',
        categoryFieldId: dimension.id,
        valueFieldId: m1.id,
        stackMode: 'clustered',
      })
    }
    if (dimension.distinctCount <= PIE_MAX_SLICES) {
      ideas.push({
        ...base,
        title: `Porsi ${m1?.displayName ?? 'data'} per ${dimension.displayName}`,
        reason: `Hanya ${dimension.distinctCount} nilai: donut menunjukkan porsi dari total.`,
        chartType: 'pie',
        categoryFieldId: dimension.id,
        valueFieldId: m1?.id,
        aggregation: m1 ? 'sum' : 'count',
      })
    }
  }

  const [d1, d2] = dimensions
  if (d1 && d2) {
    ideas.push({
      ...base,
      title: `${m1?.displayName ?? 'Jumlah data'}: ${d1.displayName} × ${d2.displayName}`,
      reason: 'Matriks dua kategori: kombinasi terkuat langsung terlihat dari warnanya.',
      chartType: 'heatmap',
      categoryFieldId: d1.id,
      valueFieldId: m1?.id,
      aggregation: m1 ? 'sum' : 'count',
      seriesFieldId: d2.id,
    })
    ideas.push({
      ...base,
      title: `${m1?.displayName ?? 'Jumlah data'} per ${d1.displayName} menurut ${d2.displayName}`,
      reason: `Total per ${d1.displayName} sekaligus komposisi per ${d2.displayName}.`,
      chartType: 'column',
      categoryFieldId: d1.id,
      valueFieldId: m1?.id,
      aggregation: m1 ? 'sum' : 'count',
      seriesFieldId: d2.id,
      stackMode: 'stacked',
    })
  }

  const topCandidate =
    wideDimensions[0] ?? [...dimensions].sort((a, b) => b.distinctCount - a.distinctCount)[0]
  if (topCandidate && m1 && topCandidate.distinctCount >= 5) {
    const top = Math.min(10, topCandidate.distinctCount - 1)
    ideas.push({
      ...base,
      title: `Top ${top} ${topCandidate.displayName} berdasarkan ${m1.displayName}`,
      reason: `Ranking ${topCandidate.displayName} teratas dalam batang mendatar.`,
      chartType: 'bar',
      categoryFieldId: topCandidate.id,
      valueFieldId: m1.id,
      limit: top,
    })
  }

  if (m1 && m2) {
    const pointColumn = identifiers[0] ?? topCandidate ?? d1
    if (pointColumn) {
      ideas.push({
        ...base,
        title: `${m2.displayName} vs ${m1.displayName} per ${pointColumn.displayName}`,
        reason: `Tiap titik satu ${pointColumn.displayName}: lihat apakah kedua angka bergerak bersama.`,
        chartType: 'scatter',
        categoryFieldId: pointColumn.id,
        valueFieldId: m1.id,
        secondaryValueFieldId: m2.id,
        secondaryAggregation: 'sum',
        limit: 200,
      })
    }
  }

  if (m1) {
    ideas.push({
      ...base,
      title: `Sebaran ${m1.displayName}`,
      reason: `Histogram: berapa banyak data di tiap rentang ${m1.displayName}.`,
      chartType: 'histogram',
      categoryFieldId: m1.id,
      aggregation: 'count',
      sort: 'none',
    })
  }

  const seen = new Set(existing.map(specKey))
  return ideas.filter((idea) => {
    const key = specKey(idea)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
