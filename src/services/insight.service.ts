import type { Dataset, DatasetColumn } from '@/domain/dataset.types'
import { getCategoryLabel, matchesType, toDate, toNumber } from '@/lib/value-utils'

function formatNumber(value: number): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(value)
}

function normalizeFieldName(value: string): string {
  return value.toLocaleLowerCase('id-ID').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim()
}

function findNamedColumn(columns: DatasetColumn[], aliases: string[]): DatasetColumn | undefined {
  const normalizedAliases = aliases.map(normalizeFieldName)
  const exact = columns.find((column) =>
    normalizedAliases.includes(normalizeFieldName(column.originalName))
    || normalizedAliases.includes(normalizeFieldName(column.displayName)),
  )
  if (exact) return exact
  return columns.find((column) => {
    const name = normalizeFieldName(column.originalName + ' ' + column.displayName)
    return normalizedAliases.some((alias) => name.includes(alias))
  })
}

function findMeasurableNamedColumn(columns: DatasetColumn[], aliases: string[]): DatasetColumn | undefined {
  const normalizedAliases = aliases.map(normalizeFieldName)
  const exact = columns.find((column) => canMeasure(column) && (
    normalizedAliases.includes(normalizeFieldName(column.originalName))
    || normalizedAliases.includes(normalizeFieldName(column.displayName))
  ))
  if (exact) return exact
  return columns.find((column) => {
    if (!canMeasure(column)) return false
    const name = normalizeFieldName(column.originalName + ' ' + column.displayName)
    return normalizedAliases.some((alias) => name.includes(alias))
  })
}

function canMeasure(column: DatasetColumn | undefined): column is DatasetColumn {
  return Boolean(column && (column.type === 'number' ||
    column.sampleValues.some((value) => toNumber(value) !== null)))
}

function formatInsight(
  finding: string,
  context: string,
  meaning: string,
  limitation: string,
  action: string,
): string {
  return [
    'Temuan: ' + finding,
    'Konteks: ' + context,
    'Arti: ' + meaning,
    'Batasan: ' + limitation,
    'Tindakan: ' + action,
  ].join('\n')
}

/**
 * Create evidence-led insights. Every metric uses its own valid-value
 * denominator; category comparisons additionally report coverage within
 * each category so incomplete segments are not presented as comparable.
 */
interface DriverSegmentStats {
  sales: number
  rows: number
  orders: Set<string>
}

interface DriverPeriodStats {
  sales: number
  rows: number
  orders: Set<string>
  quantity: number
  quantityRows: number
  dimensionLabeledRows: Map<string, number>
  segments: Map<string, Map<string, DriverSegmentStats>>
}

function buildPeriodDriverInsights(
  dataset: Dataset,
  dateColumn: DatasetColumn | undefined,
  metricColumn: DatasetColumn | undefined,
  quantityColumn: DatasetColumn | undefined,
): string[] {
  if (!dateColumn || !metricColumn || dataset.rows.length < 12) return []

  const datedRows = dataset.rows.map((row, index) => ({ row, index, date: toDate(row[dateColumn.id]) }))
    .filter((entry): entry is { row: Dataset['rows'][number]; index: number; date: Date } => entry.date !== null)
  if (datedRows.length < 12) return []

  const firstDate = datedRows.reduce((min, entry) => entry.date < min ? entry.date : min, datedRows[0]!.date)
  const lastDate = datedRows.reduce((max, entry) => entry.date > max ? entry.date : max, datedRows[0]!.date)
  const monthKeys: string[] = []
  const cursor = new Date(firstDate.getFullYear(), firstDate.getMonth(), 1)
  const finalMonth = new Date(lastDate.getFullYear(), lastDate.getMonth(), 1)
  while (cursor <= finalMonth && monthKeys.length < 120) {
    monthKeys.push(cursor.getFullYear() + '-' + String(cursor.getMonth() + 1).padStart(2, '0'))
    cursor.setMonth(cursor.getMonth() + 1)
  }

  // Compare equal-length windows at the beginning and end of the observed
  // range. If the range has an odd month count, leave the middle month out.
  const windowMonths = Math.floor(monthKeys.length / 2)
  if (windowMonths < 3) return []
  const firstMonths = monthKeys.slice(0, windowMonths)
  const secondMonths = monthKeys.slice(-windowMonths)
  const firstMonthSet = new Set(firstMonths)
  const secondMonthSet = new Set(secondMonths)

  const dimensions = [
    findNamedColumn(dataset.columns, ['category', 'product category', 'kategori']),
    findNamedColumn(dataset.columns, ['product', 'produk', 'item', 'barang']),
    findNamedColumn(dataset.columns, ['city', 'kota', 'region', 'wilayah', 'province', 'provinsi']),
  ].filter((column, index, all): column is DatasetColumn =>
    Boolean(column && (column.type === 'text' || column.type === 'boolean') &&
      column.distinctCount >= 2 && column.distinctCount <= 40 &&
      all.findIndex((candidate) => candidate?.id === column.id) === index),
  )

  const makePeriod = (): DriverPeriodStats => ({
    sales: 0,
    rows: 0,
    orders: new Set<string>(),
    quantity: 0,
    quantityRows: 0,
    dimensionLabeledRows: new Map(dimensions.map((column) => [column.id, 0])),
    segments: new Map(dimensions.map((column) => [column.id, new Map<string, DriverSegmentStats>()])),
  })
  const first = makePeriod()
  const second = makePeriod()
  const candidateOrderColumn = findNamedColumn(dataset.columns, [
    'order id', 'transaction id', 'invoice id', 'receipt id', 'nomor order', 'nomor transaksi',
  ])
  // Only call the distinct-key count an order count when every dated row has
  // a usable identifier. Partial identifiers would mix orders and row fallbacks.
  const orderColumn = candidateOrderColumn && datedRows.every((entry) => {
    const value = entry.row[candidateOrderColumn.id]
    return value !== null && value !== undefined && String(value).trim().length > 0
  }) ? candidateOrderColumn : undefined

  for (const entry of datedRows) {
    const monthKey = entry.date.getFullYear() + '-' + String(entry.date.getMonth() + 1).padStart(2, '0')
    const period = firstMonthSet.has(monthKey) ? first : secondMonthSet.has(monthKey) ? second : null
    if (!period) continue
    const sales = toNumber(entry.row[metricColumn.id])
    if (sales === null) continue

    const orderValue = orderColumn ? getCategoryLabel(entry.row[orderColumn.id]) : null
    const orderKey = orderValue || 'row-' + String(entry.index)
    period.sales += sales
    period.rows += 1
    period.orders.add(orderKey)

    const quantity = quantityColumn ? toNumber(entry.row[quantityColumn.id]) : null
    if (quantity !== null) {
      period.quantity += quantity
      period.quantityRows += 1
    }

    for (const dimension of dimensions) {
      const label = getCategoryLabel(entry.row[dimension.id])
      if (!label || label.length > 80) continue
      const groups = period.segments.get(dimension.id)
      if (!groups) continue
      period.dimensionLabeledRows.set(
        dimension.id,
        (period.dimensionLabeledRows.get(dimension.id) ?? 0) + 1,
      )
      const stats = groups.get(label) ?? { sales: 0, rows: 0, orders: new Set<string>() }
      stats.sales += sales
      stats.rows += 1
      stats.orders.add(orderKey)
      groups.set(label, stats)
    }
  }

  const firstOrders = first.orders.size
  const secondOrders = second.orders.size
  const countLabel = orderColumn ? 'order' : 'baris'
  const periodCountContext = orderColumn
    ? formatNumber(firstOrders) + ' order / ' + formatNumber(first.rows) + ' baris menjadi ' +
      formatNumber(secondOrders) + ' order / ' + formatNumber(second.rows) + ' baris. '
    : formatNumber(first.rows) + ' baris dengan nilai ' + metricColumn.displayName + ' valid menjadi ' +
      formatNumber(second.rows) + ' baris. '
  if (first.rows < 6 || second.rows < 6 || firstOrders < 3 || secondOrders < 3 || first.sales === 0) return []

  const formatPeriod = (keys: string[]) => {
    const monthLabel = (key: string) => {
      const [year, month] = key.split('-').map(Number)
      return new Date(year!, month! - 1, 15).toLocaleDateString('id-ID', { month: 'short', year: 'numeric' })
    }
    return monthLabel(keys[0]!) + ' – ' + monthLabel(keys[keys.length - 1]!)
  }
  const firstLabel = formatPeriod(firstMonths)
  const secondLabel = formatPeriod(secondMonths)
  const delta = second.sales - first.sales
  const changePct = (delta / Math.abs(first.sales)) * 100
  const firstAov = first.sales / firstOrders
  const secondAov = second.sales / secondOrders
  const orderEffect = (secondOrders - firstOrders) * firstAov
  const basketEffect = secondOrders * (secondAov - firstAov)
  const aovChangePct = firstAov === 0 ? 0 : ((secondAov - firstAov) / Math.abs(firstAov)) * 100
  const quantityCoverage = Math.min(
    first.rows > 0 ? first.quantityRows / first.rows : 0,
    second.rows > 0 ? second.quantityRows / second.rows : 0,
  )
  const quantityContext = quantityColumn && quantityCoverage >= 0.9
    ? ' Unit per ' + countLabel + ': ' + formatNumber(first.quantity / firstOrders) + ' menjadi ' +
      formatNumber(second.quantity / secondOrders) + '; nilai sales per unit: ' +
      formatNumber(first.quantity > 0 ? first.sales / first.quantity : 0) + ' menjadi ' +
      formatNumber(second.quantity > 0 ? second.sales / second.quantity : 0) + '.'
    : ''

  const insights: string[] = [formatInsight(
    'Penjualan ' + metricColumn.displayName + ' ' + (delta >= 0 ? 'naik ' : 'turun ') +
      formatNumber(Math.abs(changePct)) + '% dari ' + firstLabel + ' ke ' + secondLabel +
      ' (' + (delta >= 0 ? '+' : '−') + formatNumber(Math.abs(delta)) + ').',
    periodCountContext + 'Nilai rata-rata per ' + countLabel + ' ' +
      formatNumber(firstAov) + ' menjadi ' + formatNumber(secondAov) + ' (' +
      (aovChangePct >= 0 ? '+' : '−') + formatNumber(Math.abs(aovChangePct)) + '%).' + quantityContext,
    'Dekomposisi perubahan menunjukkan efek jumlah ' + countLabel + ' sebesar ' + (orderEffect >= 0 ? '+' : '−') +
      formatNumber(Math.abs(orderEffect)) + ' dan efek nilai rata-rata per ' + countLabel + ' sebesar ' +
      (basketEffect >= 0 ? '+' : '−') + formatNumber(Math.abs(basketEffect)) +
      '. Ini memisahkan perubahan volume transaksi dari perubahan nilai rata-rata keranjang.',
    'Jendela perbandingan memiliki durasi bulan yang sama dan memakai baris dengan tanggal serta nilai ' +
      metricColumn.displayName + ' valid. Dekomposisi volume dan nilai rata-rata bersifat aritmetis, bukan bukti sebab-akibat.' +
      (quantityCoverage < 0.9 ? ' Coverage Quantity belum cukup merata untuk menyimpulkan perubahan unit per ' + countLabel + '.' :
        ' Nilai rata-rata per ' + countLabel + ' dapat berubah karena harga, diskon, dan komposisi produk; dataset ini tidak memuat biaya pokok atau margin.'),
    'Telusuri perubahan kontribusi kategori, produk, dan kota berikutnya. Periksa harga, diskon, serta margin sebelum mengaitkan kenaikan sales dengan peningkatan profit.',
  )]

  for (const dimension of dimensions) {
    const firstGroups = first.segments.get(dimension.id)
    const secondGroups = second.segments.get(dimension.id)
    if (!firstGroups || !secondGroups) continue
    const labels = new Set([...firstGroups.keys(), ...secondGroups.keys()])
    const ranked = [...labels].map((label) => {
      const a = firstGroups.get(label) ?? { sales: 0, rows: 0, orders: new Set<string>() }
      const b = secondGroups.get(label) ?? { sales: 0, rows: 0, orders: new Set<string>() }
      return { label, first: a, second: b, delta: b.sales - a.sales }
    }).filter((item) => item.first.rows + item.second.rows >= 3)
      .sort((a, b) => b.delta - a.delta)
    if (ranked.length < 2) continue

    const positiveSegments = ranked.filter((item) => item.delta > 0)
      .sort((a, b) => b.delta - a.delta)
    const negativeSegments = ranked.filter((item) => item.delta < 0)
      .sort((a, b) => a.delta - b.delta)

    // Attribute the net movement to a segment moving in the same direction.
    // A growing segment must not be described as the driver of an overall decline.
    const primary = delta > 0
      ? positiveSegments[0]
      : delta < 0
        ? negativeSegments[0]
        : undefined
    if (!primary) continue
    const offset = delta > 0 ? negativeSegments[0] : positiveSegments[0]
    const contribution = primary.delta / delta * 100
    const segmentChange = primary.first.sales === 0
      ? null
      : (primary.delta / Math.abs(primary.first.sales)) * 100
    const primaryText = delta > 0
      ? primary.label + ' menjadi pendorong kenaikan terbesar dengan tambahan ' + formatNumber(primary.delta) +
        ' (' + formatNumber(contribution) + '% dari perubahan bersih)'
      : primary.label + ' mengalami penurunan terbesar sebesar ' + formatNumber(Math.abs(primary.delta)) +
        ' (' + formatNumber(contribution) + '% dari penurunan bersih)'
    const offsetText = offset
      ? delta > 0
        ? ' Penahan kenaikan terbesar: ' + offset.label + ' turun ' + formatNumber(Math.abs(offset.delta)) + '.'
        : ' Penahan penurunan terbesar: ' + offset.label + ' naik ' + formatNumber(offset.delta) + '.'
      : ''
    const firstLabeledRows = first.dimensionLabeledRows.get(dimension.id) ?? 0
    const secondLabeledRows = second.dimensionLabeledRows.get(dimension.id) ?? 0
    const firstLabelCoverage = first.rows > 0 ? firstLabeledRows / first.rows : 0
    const secondLabelCoverage = second.rows > 0 ? secondLabeledRows / second.rows : 0
    const labelCoverageText = 'Label ' + dimension.displayName + ' tersedia pada ' +
      formatNumber(firstLabeledRows) + '/' + formatNumber(first.rows) + ' baris metrik valid menjadi ' +
      formatNumber(secondLabeledRows) + '/' + formatNumber(second.rows) + ' baris metrik valid (' +
      formatNumber(firstLabelCoverage * 100) + '% → ' + formatNumber(secondLabelCoverage * 100) + '%). '
    insights.push(formatInsight(
      dimension.displayName + ': ' + primaryText + '.' + offsetText,
      labelCoverageText + primary.label + ': ' + formatNumber(primary.first.sales) + ' (' + formatNumber(primary.first.orders.size) +
        ' ' + countLabel + ') pada ' + firstLabel + ' menjadi ' + formatNumber(primary.second.sales) + ' (' +
        formatNumber(primary.second.orders.size) + ' ' + countLabel + ') pada ' + secondLabel +
        (segmentChange === null ? '.' : '; perubahan segmen ' + (segmentChange >= 0 ? '+' : '−') +
          formatNumber(Math.abs(segmentChange)) + '%.'),
      delta > 0
        ? 'Kenaikan bersih terutama terkonsentrasi pada segmen yang memiliki pertumbuhan sales terbesar di antara kategori berlabel.'
        : 'Penurunan bersih terutama terkonsentrasi pada segmen yang memiliki penurunan sales terbesar di antara kategori berlabel.',
      'Kontribusi dihitung dari perubahan sales segmen dibagi perubahan bersih seluruh dataset; nilainya dapat melebihi 100% saat segmen lain saling mengimbangi atau ada baris tanpa label dimensi. ' +
        (Math.min(firstLabelCoverage, secondLabelCoverage) < 0.9
          ? 'Coverage label dimensi di bawah 90% pada setidaknya satu jendela, sehingga segmen berlabel tidak mewakili seluruh nilai sales.'
          : 'Coverage label dimensi tinggi pada kedua jendela, tetapi asosiasi segmen tetap bukan bukti sebab-akibat.'),
      'Periksa produk, harga, volume, diskon, dan distribusi transaksi di segmen tersebut. Bandingkan dengan margin dan ketersediaan stok sebelum mengambil keputusan.',
    ))
    if (insights.length >= 4) break
  }

  return insights
}

export function buildAutoInsights(dataset: Dataset): string[] {
  const rows = dataset.rows
  const rowCount = rows.length
  if (rowCount === 0 || dataset.columns.length === 0) return []

  const insights: string[] = []
  const cellCount = rowCount * dataset.columns.length
  const emptyCount = rows.reduce((total, row) => total + dataset.columns.reduce(
    (count, column) => count + (row[column.id] === null || row[column.id] === undefined ||
      String(row[column.id]).trim() === '' ? 1 : 0),
    0,
  ), 0)
  const mismatchCount = rows.reduce((total, row) => total + dataset.columns.reduce(
    (count, column) => count + (matchesType(row[column.id], column.type) ? 0 : 1),
    0,
  ), 0)
  const revenueColumn = findMeasurableNamedColumn(dataset.columns, [
    'revenue', 'sales amount', 'sales value', 'sales', 'pendapatan', 'omzet', 'nilai penjualan',
  ])
  const unitColumn = findMeasurableNamedColumn(dataset.columns, [
    'units sold', 'unit sold', 'quantity', 'qty', 'jumlah unit', 'kuantitas', 'volume unit',
  ])
  const priceColumn = findMeasurableNamedColumn(dataset.columns, [
    'unit price', 'selling price', 'price', 'harga satuan', 'harga jual', 'harga',
  ])

  const metricDefinitions = [
    canMeasure(revenueColumn) ? { column: revenueColumn, mode: 'sum' as const, label: revenueColumn.displayName + ' terukur' } : null,
    canMeasure(unitColumn) ? { column: unitColumn, mode: 'sum' as const, label: 'Unit terukur' } : null,
    canMeasure(priceColumn) ? { column: priceColumn, mode: 'average' as const, label: 'Harga rata-rata terukur' } : null,
  ].filter((item): item is { column: DatasetColumn; mode: 'sum' | 'average'; label: string } => item !== null)

  if (metricDefinitions.length === 0) {
    const fallback = dataset.columns.find((column) => column.type === 'number')
    if (fallback) metricDefinitions.push({ column: fallback, mode: 'sum', label: fallback.displayName + ' terukur' })
  }

  const metrics = metricDefinitions.map((definition) => ({
    ...definition,
    count: 0,
    sum: 0,
    min: Number.POSITIVE_INFINITY,
    max: Number.NEGATIVE_INFINITY,
  }))

  const namedDimensions = [
    findNamedColumn(dataset.columns, ['product', 'produk', 'item', 'barang']),
    findNamedColumn(dataset.columns, ['channel', 'saluran', 'sales channel']),
    findNamedColumn(dataset.columns, ['state', 'province', 'region', 'wilayah', 'provinsi', 'kota', 'city']),
    findNamedColumn(dataset.columns, ['branch', 'cabang', 'store', 'outlet']),
  ]
  const fallbackDimension = dataset.columns.find((column) =>
    (column.type === 'text' || column.type === 'boolean') && column.distinctCount >= 2 && column.distinctCount <= 30,
  )
  const dimensions = [...new Set(namedDimensions.filter((column): column is DatasetColumn =>
    Boolean(column && (column.type === 'text' || column.type === 'boolean')),
  ))].slice(0, 3)
  if (dimensions.length === 0 && fallbackDimension) dimensions.push(fallbackDimension)

  const primaryMetric = metrics.find((metric) => metric.column.id === revenueColumn?.id) ?? metrics[0]
  const grouped = new Map<string, {
    column: DatasetColumn
    labeledRows: number
    categories: Map<string, { rows: number; validRows: number; total: number }>
    overflow: boolean
  }>()
  dimensions.forEach((column) => grouped.set(column.id, {
    column, labeledRows: 0, categories: new Map(), overflow: false,
  }))

  const dateColumn = dataset.columns.find((column) => column.type === 'date') ??
    findNamedColumn(dataset.columns, ['date', 'tanggal', 'transaction date'])
  let dateCount = 0
  let dateMin: Date | null = null
  let dateMax: Date | null = null
  let completeRows = 0

  for (const row of rows) {
    if (dataset.columns.every((column) => !(
      row[column.id] === null || row[column.id] === undefined ||
      String(row[column.id]).trim() === ''
    ))) completeRows += 1

    const values = new Map<string, number>()
    for (const metric of metrics) {
      const value = toNumber(row[metric.column.id])
      if (value === null) continue
      metric.count += 1
      metric.sum += value
      metric.min = Math.min(metric.min, value)
      metric.max = Math.max(metric.max, value)
      values.set(metric.column.id, value)
    }

    if (primaryMetric) {
      const measuredValue = values.get(primaryMetric.column.id)
      for (const dimension of dimensions) {
        const group = grouped.get(dimension.id)
        if (!group || group.overflow) continue
        const rawCategory = row[dimension.id]
        if (rawCategory === null || rawCategory === undefined ||
          (typeof rawCategory === 'string' && rawCategory.trim() === '')) continue
        const label = getCategoryLabel(rawCategory)
        if (!label || label.length > 80) continue
        if (!group.categories.has(label) && group.categories.size >= 100) {
          group.categories.clear()
          group.overflow = true
          continue
        }
        group.labeledRows += 1
        const category = group.categories.get(label) ?? { rows: 0, validRows: 0, total: 0 }
        category.rows += 1
        if (measuredValue !== undefined) {
          category.validRows += 1
          category.total += measuredValue
        }
        group.categories.set(label, category)
      }
    }

    if (dateColumn) {
      const date = toDate(row[dateColumn.id])
      if (date) {
        dateCount += 1
        if (!dateMin || date < dateMin) dateMin = date
        if (!dateMax || date > dateMax) dateMax = date
      }
    }
  }

  const pct = (numerator: number, denominator: number) =>
    formatNumber(denominator > 0 ? (numerator / denominator) * 100 : 0) + '%'

  insights.push(formatInsight(
    formatNumber(completeRows) + ' dari ' + formatNumber(rowCount) + ' baris lengkap (' +
      pct(completeRows, rowCount) + '); ' + formatNumber(emptyCount) + ' dari ' +
      formatNumber(cellCount) + ' sel kosong (' + pct(emptyCount, cellCount) + ').',
    'Cakupan baris lengkap dihitung dari seluruh kolom; tingkat kosong dihitung per sel. Kedua denominator ini berbeda.',
    'Gunakan complete-case hanya untuk analisis yang memang membutuhkan semua variabel; metrik bisnis sebaiknya memakai denominator valid masing-masing.',
    'Persentase sel kosong tidak sama dengan persentase baris tidak lengkap. Satu baris dapat memiliki beberapa sel kosong.',
    'Laporkan jumlah valid per metrik dan per segmen sebelum membandingkan hasil; jangan mengisi nilai kosong tanpa aturan bisnis yang disetujui.',
  ))

  if (mismatchCount > 0) {
    insights.push(formatInsight(
      formatNumber(mismatchCount) + ' nilai ditandai tidak sesuai tipe kolom yang terdeteksi.',
      'Jumlah ini berasal dari pemeriksaan tipe kolom saat impor; nilai yang tidak dapat diparse juga bisa tidak masuk ke agregasi metrik.',
      'Validasi tipe sebelum agregasi untuk mencegah nilai salah format terlewat secara diam-diam.',
      'Mismatch tidak otomatis berarti nilai salah; sebagian dapat berupa format lokal atau nilai sah yang perlu aturan parsing.',
      'Tinjau contoh nilai pada kolom bermasalah, tetapkan format yang benar, lalu hitung ulang coverage metrik.',
    ))
  }

  for (const metric of metrics) {
    if (metric.count === 0) continue
    const coverage = pct(metric.count, rowCount)
    const average = metric.sum / metric.count
    const finding = metric.mode === 'average'
      ? metric.label + ' ' + formatNumber(average) + ' (rentang nilai valid ' +
        formatNumber(metric.min) + '–' + formatNumber(metric.max) + ').'
      : metric.label + ' ' + formatNumber(metric.sum) + '; rata-rata per nilai valid ' + formatNumber(average) + '.'
    const context = metric.column.displayName + ': ' + formatNumber(metric.count) + '/' +
      formatNumber(rowCount) + ' baris memiliki nilai yang dapat dihitung (' + coverage + '). ' +
      formatNumber(rowCount - metric.count) + ' baris tidak masuk ke metrik ini.'
    const limitation = metric.mode === 'average'
      ? 'Rata-rata hanya mencakup nilai harga yang valid; tanpa bobot kuantitas, ini bukan rata-rata harga tertimbang.'
      : 'Ini bukan total perusahaan atau total periode: agregat hanya mewakili nilai valid yang tercatat dan nilai kosong tidak diimputasi.'
    const action = metric.column.id === unitColumn?.id
      ? 'Lengkapi dan validasi kuantitas pada transaksi sumber sebelum memakai angka ini untuk mengukur volume atau produktivitas.'
      : metric.column.id === revenueColumn?.id
        ? 'Periksa alasan revenue kosong dan validasi mata uang, refund, serta aturan nilai bersih/kotor sebelum menyebutnya total penjualan.'
        : metric.column.id === priceColumn?.id
          ? 'Periksa satuan harga, mata uang, diskon, dan kemungkinan outlier sebelum membandingkan harga antar produk.'
          : 'Pastikan definisi, satuan, dan cakupan kolom ini sesuai dengan pertanyaan bisnis sebelum menarik keputusan.'
    insights.push(formatInsight(finding, context, 'Gunakan angka ini sebagai baseline terukur bersama coverage-nya, bukan berdiri sendiri.', limitation, action))
  }

  if (primaryMetric) {
    for (const group of grouped.values()) {
      if (group.overflow || group.categories.size < 2) continue
      const ranked = [...group.categories]
        .filter(([, stat]) => stat.validRows > 0)
        .map(([label, stat]) => ({
          label,
          stat,
          value: primaryMetric.mode === 'average' ? stat.total / stat.validRows : stat.total,
        }))
        .sort((a, b) => b.value - a.value)
      const leader = ranked[0]
      if (!leader) continue
      const { label, stat, value: leaderValue } = leader
      insights.push(formatInsight(
        group.column.displayName + ': ' + label + ' memiliki nilai ' + primaryMetric.column.displayName + ' terukur tertinggi: ' +
          formatNumber(leaderValue) + '.',
        group.column.displayName + ' muncul pada ' + formatNumber(stat.rows) + ' baris; nilai metrik valid tersedia pada ' +
          formatNumber(stat.validRows) + '/' + formatNumber(stat.rows) + ' baris (' + pct(stat.validRows, stat.rows) +
          '). Label kategori tersedia pada ' + formatNumber(group.labeledRows) + '/' + formatNumber(rowCount) +
          ' baris (' + pct(group.labeledRows, rowCount) + ').',
        'Kategori ini memimpin hanya pada nilai yang tercatat. Perbedaan coverage antarkategori dapat mengubah urutan ranking.',
        'Nilai terukur yang lebih rendah bukan bukti permintaan atau performa sebenarnya lebih rendah. Baris tanpa metrik valid dikecualikan.',
        'Sebelum menetapkan prioritas, bandingkan coverage kategori satu per satu dan lengkapi pencatatan yang timpang.',
      ))
    }
  }

  if (dateColumn && dateCount > 0 && dateMin && dateMax) {
    insights.push(formatInsight(
      dateColumn.displayName + ' mencakup ' + dateMin.toLocaleDateString('id-ID') + ' sampai ' +
        dateMax.toLocaleDateString('id-ID') + '.',
      formatNumber(dateCount) + '/' + formatNumber(rowCount) + ' baris memiliki tanggal valid (' +
        pct(dateCount, rowCount) + ').',
      'Gunakan rentang ini sebagai batas periode data yang benar-benar tersedia dan anotasi periode parsial pada grafik.',
      'Rentang tanggal tidak menjamin semua hari atau bulan tercakup. Periode awal/akhir parsial dan jeda data dapat menyesatkan perbandingan.',
      'Periksa jumlah transaksi per bulan dan tandai periode parsial sebelum membuat tren bulanan atau kuartalan.',
    ))
  }

  // Tukey's 1.5 × IQR: flag unusual values without assuming they are errors.
  for (const metric of metrics) {
    const values = rows.map((row) => toNumber(row[metric.column.id]))
      .filter((value): value is number => value !== null)
      .sort((a, b) => a - b)
    if (values.length < 8) continue
    const quantile = (probability: number) => {
      const position = (values.length - 1) * probability
      const lower = Math.floor(position)
      const fraction = position - lower
      return values[lower]! + (values[Math.min(lower + 1, values.length - 1)]! - values[lower]!) * fraction
    }
    const q1 = quantile(0.25)
    const q3 = quantile(0.75)
    const iqr = q3 - q1
    if (iqr <= 0) continue
    const lowerFence = q1 - 1.5 * iqr
    const upperFence = q3 + 1.5 * iqr
    const outliers = values.filter((value) => value < lowerFence || value > upperFence)
    if (outliers.length === 0) continue
    insights.push(formatInsight(
      formatNumber(outliers.length) + ' dari ' + formatNumber(values.length) +
        ' nilai ' + metric.column.displayName + ' berada di luar batas 1,5 × IQR (' +
        formatNumber(lowerFence) + ' hingga ' + formatNumber(upperFence) + ').',
      'Q1–Q3: ' + formatNumber(q1) + '–' + formatNumber(q3) +
        '; nilai ekstrem terendah/tertinggi: ' + formatNumber(outliers[0]!) +
        ' dan ' + formatNumber(outliers[outliers.length - 1]!) + '.',
      'Nilai tersebut berbeda jauh dari distribusi mayoritas dan layak diperiksa.',
      'Outlier bukan otomatis kesalahan. Nilai dapat mencerminkan transaksi besar, kejadian khusus, atau kesalahan input; IQR sensitif pada distribusi miring.',
      'Periksa baris sumber dan konteks bisnis sebelum menghapus, membatasi, atau mengubah nilai ekstrem.',
    ))
  }

  // Aggregate the underlying dataset by calendar month, independently of
  // which charts happen to be visible on the dashboard.
  if (dateColumn && primaryMetric) {
    const monthlyTotals = new Map<string, { total: number; count: number; datedRows: number }>()
    let firstObservedDate: Date | null = null
    let lastObservedDate: Date | null = null
    for (const row of rows) {
      const date = toDate(row[dateColumn.id])
      if (!date) continue
      if (!firstObservedDate || date < firstObservedDate) firstObservedDate = date
      if (!lastObservedDate || date > lastObservedDate) lastObservedDate = date
      const key = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0')
      const bucket = monthlyTotals.get(key) ?? { total: 0, count: 0, datedRows: 0 }
      bucket.datedRows += 1
      const value = toNumber(row[primaryMetric.column.id])
      if (value !== null) {
        bucket.total += value
        bucket.count += 1
      }
      monthlyTotals.set(key, bucket)
    }

    const months: Array<[string, { total: number; count: number; datedRows: number }]> = []
    if (firstObservedDate && lastObservedDate) {
      const cursor = new Date(firstObservedDate.getFullYear(), firstObservedDate.getMonth(), 1)
      const lastMonth = new Date(lastObservedDate.getFullYear(), lastObservedDate.getMonth(), 1)
      while (cursor <= lastMonth && months.length < 1200) {
        const key = cursor.getFullYear() + '-' + String(cursor.getMonth() + 1).padStart(2, '0')
        months.push([key, monthlyTotals.get(key) ?? { total: 0, count: 0, datedRows: 0 }])
        cursor.setMonth(cursor.getMonth() + 1)
      }
    }

    const measuredMonths = months.filter(([, bucket]) => bucket.count > 0)
    if (months.length >= 4 && measuredMonths.length >= 2) {
      const first = measuredMonths[0]!
      const last = measuredMonths[measuredMonths.length - 1]!
      const periodValue = (bucket: { total: number; count: number }) =>
        primaryMetric.mode === 'average' ? bucket.total / bucket.count : bucket.total
      const firstValue = periodValue(first[1])
      const lastValue = periodValue(last[1])
      const change = firstValue === 0 ? null : ((lastValue - firstValue) / Math.abs(firstValue)) * 100
      const best = [...measuredMonths].sort((a, b) => periodValue(b[1]) - periodValue(a[1]))[0]!
      const worst = [...measuredMonths].sort((a, b) => periodValue(a[1]) - periodValue(b[1]))[0]!
      const periodLabel = primaryMetric.mode === 'average' ? 'Rata-rata ' : 'Total '
      const metricPeriodLabel = primaryMetric.mode === 'average' ? 'rata-rata bulanan' : 'total bulanan'
      const missingMetricMonths = months.filter(([, bucket]) => bucket.count === 0).length
      const validMetricRows = months.reduce((sum, [, bucket]) => sum + bucket.count, 0)
      const datedRows = months.reduce((sum, [, bucket]) => sum + bucket.datedRows, 0)
      const metricCoverage = datedRows > 0 ? (validMetricRows / datedRows) * 100 : 0
      insights.push(formatInsight(
        change === null
          ? 'Perubahan ' + periodLabel.toLowerCase() + primaryMetric.column.displayName + ' dari ' + first[0] + ' ke ' + last[0] +
            ' tidak dapat dinyatakan sebagai persentase karena nilai periode awal nol.'
          : periodLabel + primaryMetric.column.displayName + ' berubah ' + (change >= 0 ? 'naik ' : 'turun ') +
            formatNumber(Math.abs(change)) + '% dari ' + first[0] + ' ke ' + last[0] + '.',
        formatNumber(months.length) + ' bulan kalender dalam rentang; ' + formatNumber(measuredMonths.length) +
          ' bulan memiliki nilai metrik valid dan ' + formatNumber(missingMetricMonths) +
          ' bulan tidak memiliki nilai metrik valid. Coverage nilai metrik pada baris bertanggal: ' +
          formatNumber(validMetricRows) + '/' + formatNumber(datedRows) + ' (' + pct(validMetricRows, datedRows) + '). ' +
          'Bulan ' + metricPeriodLabel + ' tertinggi: ' + best[0] +
          ' (' + formatNumber(periodValue(best[1])) + '); terendah: ' + worst[0] +
          ' (' + formatNumber(periodValue(worst[1])) + ').',
        'Perubahan antarperiode menunjukkan arah pergerakan metrik dan periode yang perlu ditelusuri.',
        'Perbandingan memakai ' + metricPeriodLabel + ' dari nilai valid pada bulan pertama dan terakhir yang memiliki metrik. ' +
          formatNumber(missingMetricMonths) + ' bulan tanpa nilai valid tidak ikut dalam perbandingan; bulan awal/akhir dapat parsial, dan perubahan jumlah transaksi atau musim dapat memengaruhi hasil.',
        'Bandingkan jumlah transaksi dan coverage per bulan, lalu telusuri kategori penyumbang perubahan sebelum menyimpulkan penyebab.',
      ))
    }
  }

  // A strong top-three share signals concentration, not automatically risk.
  if (primaryMetric?.mode === 'sum') {
    for (const group of grouped.values()) {
      if (group.overflow || group.categories.size < 4) continue
      const ranked = [...group.categories].filter(([, stat]) => stat.validRows > 0)
        .sort((a, b) => b[1].total - a[1].total)
      const total = ranked.reduce((sum, item) => sum + item[1].total, 0)
      if (ranked.length < 4 || total <= 0) continue
      const topTotal = ranked.slice(0, 3).reduce((sum, item) => sum + item[1].total, 0)
      const share = (topTotal / total) * 100
      if (share < 70) continue
      insights.push(formatInsight(
        'Tiga kategori teratas pada ' + group.column.displayName + ' menyumbang ' +
          formatNumber(share) + '% dari total ' + primaryMetric.column.displayName + ' terukur.',
        ranked.slice(0, 3).map(([label, stat]) => label + ' (' + formatNumber(stat.total) + ')').join(', ') +
          '; total seluruh kategori terukur ' + formatNumber(total) + '.',
        'Hasil dataset terkonsentrasi pada sedikit kategori sehingga perubahan kategori utama dapat berdampak besar pada total.',
        'Hanya kategori berlabel dengan nilai metrik valid yang dihitung; nilai negatif atau refund dapat mengubah interpretasi pangsa.',
        'Tinjau ketergantungan pada kategori utama dan bandingkan tren serta margin masing-masing sebelum menetapkan strategi diversifikasi.',
      ))
    }
  }

  // Pearson correlation is descriptive only. Require eight complete pairs.
  const numericColumns = dataset.columns.filter((column) => column.type === 'number').slice(0, 8)
  for (let leftIndex = 0; leftIndex < numericColumns.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < numericColumns.length; rightIndex += 1) {
      const left = numericColumns[leftIndex]!
      const right = numericColumns[rightIndex]!
      const pairs = rows.map((row) => [toNumber(row[left.id]), toNumber(row[right.id])] as const)
        .filter((pair): pair is readonly [number, number] => pair[0] !== null && pair[1] !== null)
      if (pairs.length < 8) continue
      const meanLeft = pairs.reduce((sum, pair) => sum + pair[0], 0) / pairs.length
      const meanRight = pairs.reduce((sum, pair) => sum + pair[1], 0) / pairs.length
      const covariance = pairs.reduce((sum, pair) => sum + (pair[0] - meanLeft) * (pair[1] - meanRight), 0)
      const varianceLeft = pairs.reduce((sum, pair) => sum + (pair[0] - meanLeft) ** 2, 0)
      const varianceRight = pairs.reduce((sum, pair) => sum + (pair[1] - meanRight) ** 2, 0)
      const denominator = Math.sqrt(varianceLeft * varianceRight)
      if (denominator === 0) continue
      const correlation = covariance / denominator
      if (Math.abs(correlation) < 0.7) continue
      insights.push(formatInsight(
        'Korelasi ' + (correlation > 0 ? 'positif' : 'negatif') + ' kuat teramati antara ' +
          left.displayName + ' dan ' + right.displayName + ' (r = ' + formatNumber(correlation) + ').',
        formatNumber(pairs.length) + ' pasangan nilai valid digunakan dari ' + formatNumber(rowCount) + ' baris.',
        'Kedua variabel bergerak bersama dalam dataset ini dan hubungan tersebut layak ditelusuri.',
        'Korelasi tidak membuktikan sebab-akibat; tren waktu, faktor ketiga, pencilan, atau definisi variabel dapat memengaruhi koefisien.',
        'Periksa scatter plot dan segmen berbeda untuk memastikan hubungan tidak hanya didorong beberapa titik ekstrem.',
      ))
    }
  }

  const periodDrivers = revenueColumn ? buildPeriodDriverInsights(dataset, dateColumn, revenueColumn, unitColumn) : []
  return [...periodDrivers, ...insights].slice(0, 14)
}


const MAX_AI_SUMMARY_CATEGORIES = 64
const MAX_AI_CATEGORY_LABEL_LENGTH = 80
const MIN_AI_AGGREGATE_ROWS = 3
const AI_SUMMARY_CHUNK_SIZE = 4000

function localCalendarDate(timestamp: number): string {
  const date = new Date(timestamp)
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return year + '-' + month + '-' + day
}

interface AiColumnAccumulator {
  numericCount: number
  numericSum: number
  numericMin: number
  numericMax: number
  categoryCounts: Map<string, number> | null
  dateMin: number
  dateMax: number
  dateCount: number
}

/**
 * Build a bounded, privacy-conscious summary without materializing an array of
 * every numeric value or a map of every unique text value. Work is chunked so
 * large datasets do not monopolize the browser main thread.
 */
export async function buildAiSafeDatasetSummary(dataset: Dataset, signal?: AbortSignal): Promise<object> {
  const columns = dataset.columns
  const accumulators: AiColumnAccumulator[] = columns.map((column) => ({
    numericCount: 0,
    numericSum: 0,
    numericMin: Number.POSITIVE_INFINITY,
    numericMax: Number.NEGATIVE_INFINITY,
    categoryCounts:
      (column.type === 'text' || column.type === 'boolean') && column.distinctCount <= MAX_AI_SUMMARY_CATEGORIES
        ? new Map<string, number>()
        : null,
    dateMin: Number.POSITIVE_INFINITY,
    dateMax: Number.NEGATIVE_INFINITY,
    dateCount: 0,
  }))

  for (let start = 0; start < dataset.rows.length; start += AI_SUMMARY_CHUNK_SIZE) {
    if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
    const end = Math.min(dataset.rows.length, start + AI_SUMMARY_CHUNK_SIZE)

    for (let rowIndex = start; rowIndex < end; rowIndex += 1) {
      const row = dataset.rows[rowIndex]!
      for (let columnIndex = 0; columnIndex < columns.length; columnIndex += 1) {
        const column = columns[columnIndex]!
        const stats = accumulators[columnIndex]!

        if (column.type === 'number') {
          const value = toNumber(row[column.id])
          if (value === null) continue
          stats.numericCount += 1
          stats.numericSum += value
          stats.numericMin = Math.min(stats.numericMin, value)
          stats.numericMax = Math.max(stats.numericMax, value)
        } else if (column.type === 'date') {
          const date = toDate(row[column.id])
          if (!date) continue
          stats.dateMin = Math.min(stats.dateMin, date.getTime())
          stats.dateMax = Math.max(stats.dateMax, date.getTime())
          stats.dateCount += 1
        } else if (stats.categoryCounts) {
          const label = getCategoryLabel(row[column.id])
          if (!label || label.length > MAX_AI_CATEGORY_LABEL_LENGTH) continue
          if (!stats.categoryCounts.has(label) && stats.categoryCounts.size >= MAX_AI_SUMMARY_CATEGORIES) {
            // A profiler estimate can be stale; stop collecting rather than
            // allowing high-cardinality data to grow memory without a bound.
            stats.categoryCounts = null
            continue
          }
          stats.categoryCounts.set(label, (stats.categoryCounts.get(label) ?? 0) + 1)
        }
      }
    }

    if (end < dataset.rows.length) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
  }

  return {
    rowCount: dataset.rows.length >= MIN_AI_AGGREGATE_ROWS ? dataset.rows.length : undefined,
    columnCount: columns.length,
    columns: columns.map((column, index) => {
      const stats = accumulators[index]!
      return {
        name: column.displayName,
        type: column.type,
        // Suppress exact low-count metadata to reduce single-record disclosure.
        emptyCount: column.nullCount >= MIN_AI_AGGREGATE_ROWS ? column.nullCount : undefined,
        distinctCount: column.distinctCount >= MIN_AI_AGGREGATE_ROWS ? column.distinctCount : undefined,
        numeric: stats.numericCount >= MIN_AI_AGGREGATE_ROWS
          ? {
              sum: stats.numericSum,
              average: stats.numericSum / stats.numericCount,
              min: stats.numericMin,
              max: stats.numericMax,
            }
          : undefined,
        topCategories: stats.categoryCounts
          ? [...stats.categoryCounts]
              .filter(([, count]) => count >= MIN_AI_AGGREGATE_ROWS)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 8)
              .map(([label, count]) => ({ label, count }))
          : undefined,
        dateRange: stats.dateCount >= MIN_AI_AGGREGATE_ROWS
          ? {
              start: localCalendarDate(stats.dateMin),
              end: localCalendarDate(stats.dateMax),
            }
          : undefined,
      }
    }),
    warningCount: dataset.warnings.length,
    privacyNote: 'Statistik numerik, label kategori, dan rentang tanggal dengan kurang dari 3 catatan valid disembunyikan. Jangan menebak nilai yang tidak disertakan.',
  }
}
