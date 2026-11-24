import type { Dataset, DatasetColumn, DatasetRow } from '@/domain/dataset.types'
import { matchesType, toDate, toNumber } from '@/lib/value-utils'

export interface InsightEvidenceSample {
  key: string
  label: string
  values: string[]
}

export interface InsightEvidence {
  sourceName: string
  summary: string
  method: string
  columns: string[]
  samples: InsightEvidenceSample[]
  totalMatchingRows: number
}

function normalize(value: string): string {
  return value.toLocaleLowerCase('id-ID').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim()
}

function findColumn(columns: DatasetColumn[], name: string | undefined): DatasetColumn | undefined {
  if (!name) return undefined
  const target = normalize(name)
  return columns.find((column) =>
    normalize(column.displayName) === target || normalize(column.originalName) === target,
  )
}

function findByAliases(columns: DatasetColumn[], aliases: string[]): DatasetColumn | undefined {
  return columns.find((column) => {
    const name = normalize(column.originalName + ' ' + column.displayName)
    return aliases.some((alias) => name.includes(alias))
  })
}

function formatCell(value: unknown, column: DatasetColumn): string {
  if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) return '(Kosong)'
  if (column.type === 'date') {
    const date = toDate(value)
    if (date) return date.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
  }
  if (typeof value === 'number') return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 }).format(value)
  if (typeof value === 'boolean') return value ? 'Ya' : 'Tidak'
  if (typeof value === 'object') {
    try { return JSON.stringify(value).slice(0, 64) } catch { return '[Nilai objek]' }
  }
  const text = String(value).trim()
  return text.length > 64 ? text.slice(0, 61) + '…' : text
}

function quantile(sorted: number[], probability: number): number {
  const position = (sorted.length - 1) * probability
  const lower = Math.floor(position)
  const fraction = position - lower
  return sorted[lower]! + (sorted[Math.min(lower + 1, sorted.length - 1)]! - sorted[lower]!) * fraction
}

function selectDisplayColumns(dataset: Dataset, metric?: DatasetColumn): DatasetColumn[] {
  const columns = dataset.columns
  const identifier = findByAliases(columns, [
    'transaction id', 'order id', 'invoice id', 'receipt id', 'id transaksi', 'nomor transaksi',
    'no transaksi', 'nomor order', 'customer id', 'sku', 'kode transaksi', 'no invoice',
  ])
  const date = columns.find((column) => column.type === 'date') ??
    findByAliases(columns, ['transaction date', 'order date', 'tanggal transaksi', 'tanggal order', 'date', 'tanggal'])
  const dimensions = [
    findByAliases(columns, ['product', 'produk', 'item', 'barang']),
    findByAliases(columns, ['category', 'kategori', 'channel', 'saluran']),
    findByAliases(columns, ['customer', 'pelanggan', 'supplier', 'vendor']),
    findByAliases(columns, ['city', 'kota', 'region', 'wilayah', 'branch', 'cabang', 'store', 'outlet']),
  ].filter((column): column is DatasetColumn => Boolean(column))
  const selected = [identifier, date, ...dimensions, metric]
    .filter((column): column is DatasetColumn => Boolean(column))
    .filter((column, index, all) => all.findIndex((candidate) => candidate.id === column.id) === index)
  for (const column of columns) {
    if (selected.length >= 6) break
    if (!selected.some((candidate) => candidate.id === column.id)) selected.push(column)
  }
  return selected.slice(0, 6)
}

export function buildInsightEvidence(
  text: string,
  dataset: Dataset,
  rows: DatasetRow[] = dataset.rows,
): InsightEvidence | null {
  if (rows.length === 0 || dataset.columns.length === 0) return null

  const headline = (text.match(/^Temuan:\s*(.+)$/m)?.[1] ?? text.split('\n')[0] ?? '').trim()
  const outlierMatch = headline.match(/nilai\s+(.+?)\s+berada di luar batas\s+1,5\s*[×x]/i)
  const metricName = outlierMatch?.[1]?.trim()
  let metric = findColumn(dataset.columns, metricName)
  if (!metric) {
    const namedMetric = findByAliases(dataset.columns, ['sales', 'revenue', 'pendapatan', 'omzet', 'amount', 'nilai', 'quantity', 'qty', 'price', 'harga'])
    metric = namedMetric ?? dataset.columns.find((column) => column.type === 'number')
  }

  let selected: Array<{ row: DatasetRow; label: string }> = []
  let totalMatchingRows = 0
  let summary = ''
  let method = ''

  if (outlierMatch && metric) {
    const valued = rows.map((row) => ({ row, value: toNumber(row[metric!.id]) }))
      .filter((entry): entry is { row: DatasetRow; value: number } => entry.value !== null)
      .sort((a, b) => a.value - b.value)
    const values = valued.map((entry) => entry.value)
    if (values.length >= 8) {
      const q1 = quantile(values, 0.25)
      const q3 = quantile(values, 0.75)
      const fence = 1.5 * (q3 - q1)
      const lower = q1 - fence
      const upper = q3 + fence
      const outliers = valued.filter((entry) => entry.value < lower || entry.value > upper)
      totalMatchingRows = outliers.length
      if (outliers.length > 0) {
        const positions = [
          { p: 0, label: 'Outlier terendah' },
          { p: 0.25, label: 'Contoh outlier rendah' },
          { p: 0.5, label: 'Median kelompok outlier' },
          { p: 0.75, label: 'Contoh outlier tinggi' },
          { p: 1, label: 'Outlier tertinggi' },
        ]
        const seen = new Set<number>()
        selected = positions.flatMap(({ p, label }) => {
          const index = Math.round((outliers.length - 1) * p)
          if (seen.has(index)) return []
          seen.add(index)
          return [{ row: outliers[index]!.row, label }]
        })
        summary = selected.length + ' contoh dari ' + outliers.length.toLocaleString('id-ID') +
          ' baris outlier pada kolom ' + metric.displayName + '.'
        method = 'Sampel dipilih dari lima posisi sebaran nilai outlier (terendah hingga tertinggi), bukan daftar lengkap seluruh outlier. Batas dihitung ulang dari baris yang sedang dianalisis.'
      }
    }
  }

  if (selected.length === 0 && /baris lengkap|sel kosong|nilai kosong/i.test(headline)) {
    const incomplete = rows.filter((row) => dataset.columns.some((column) => {
      const value = row[column.id]
      return value === null || value === undefined || (typeof value === 'string' && value.trim() === '')
    }))
    totalMatchingRows = incomplete.length
    selected = incomplete.slice(0, 5).map((row, index) => ({ row, label: 'Contoh baris tidak lengkap ' + (index + 1) }))
    summary = selected.length + ' contoh dari ' + incomplete.length.toLocaleString('id-ID') + ' baris yang memiliki sel kosong.'
    method = 'Kolom dengan nilai kosong ditampilkan sebagai “(Kosong)”. Ini adalah contoh untuk ditinjau, bukan seluruh daftar baris bermasalah.'
  }

  if (selected.length === 0 && /tidak sesuai tipe kolom|mismatch/i.test(headline)) {
    const mismatched = rows.filter((row) => dataset.columns.some((column) => !matchesType(row[column.id], column.type)))
    totalMatchingRows = mismatched.length
    selected = mismatched.slice(0, 5).map((row, index) => ({ row, label: 'Contoh mismatch ' + (index + 1) }))
    summary = selected.length + ' contoh dari ' + mismatched.length.toLocaleString('id-ID') + ' baris dengan nilai yang tidak sesuai tipe kolom.'
    method = 'Periksa nilai mentah pada kolom terkait. Format lokal atau nilai sah juga dapat memicu mismatch; bukan otomatis kesalahan input.'
  }

  if (selected.length === 0 && metric && normalize(headline).includes(normalize(metric.displayName))) {
    const categoryMatch = headline.match(/^([^:]{1,80}):\s*(.+?)\s+memiliki nilai\s+.+?\s+terukur tertinggi/i)
    if (categoryMatch) {
      const dimension = findColumn(dataset.columns, categoryMatch[1]!.trim())
      const categoryValue = categoryMatch[2]!.trim()
      if (dimension) {
        const matching = rows.filter((row) => String(row[dimension.id] ?? '').trim() === categoryValue)
          .map((row) => ({ row, value: toNumber(row[metric!.id]) }))
          .filter((entry): entry is { row: DatasetRow; value: number } => entry.value !== null)
          .sort((a, b) => b.value - a.value)
        totalMatchingRows = matching.length
        selected = matching.slice(0, 5).map((entry, index) => ({
          row: entry.row,
          label: index === 0 ? 'Contoh transaksi bernilai tertinggi di kategori ini' : 'Contoh transaksi kategori ini ' + (index + 1),
        }))
        summary = selected.length + ' contoh transaksi dari kategori “' + categoryValue + '” (' + matching.length.toLocaleString('id-ID') + ' baris dengan ' + metric.displayName + ' valid).'
        method = 'Baris ditampilkan sebagai contoh transaksi dalam kategori pemimpin. Angka agregat pada temuan tetap dihitung dari seluruh baris kategori yang valid.'
      }
    }
  }

  if (selected.length === 0 && metric && /mencakup|rentang tanggal/i.test(headline)) {
    const date = dataset.columns.find((column) => column.type === 'date') ??
      findByAliases(dataset.columns, ['date', 'tanggal'])
    if (date) {
      const dated = rows.map((row) => ({ row, date: toDate(row[date.id]) }))
        .filter((entry): entry is { row: DatasetRow; date: Date } => entry.date !== null)
        .sort((a, b) => a.date.getTime() - b.date.getTime())
      totalMatchingRows = dated.length
      const first = dated[0]
      const last = dated.at(-1)
      if (first) selected.push({ row: first.row, label: 'Tanggal paling awal' })
      if (last && last.row !== first?.row) selected.push({ row: last.row, label: 'Tanggal paling akhir' })
      summary = selected.length + ' baris contoh dari ' + dated.length.toLocaleString('id-ID') + ' baris bertanggal valid.'
      method = 'Menampilkan baris pada tanggal awal dan akhir yang benar-benar ada dalam cakupan analisis.'
    }
  }

  if (selected.length === 0 && metric && normalize(headline).includes(normalize(metric.displayName))) {
    const valued = rows.map((row) => ({ row, value: toNumber(row[metric!.id]) }))
      .filter((entry): entry is { row: DatasetRow; value: number } => entry.value !== null)
      .sort((a, b) => b.value - a.value)
    totalMatchingRows = valued.length
    const extremes = [
      { entry: valued[0], label: 'Nilai tertinggi pada satu baris' },
      { entry: valued.at(-1), label: 'Nilai terendah pada satu baris' },
      { entry: valued[Math.floor(valued.length / 2)], label: 'Contoh di sekitar nilai tengah' },
    ]
    const seen = new Set<DatasetRow>()
    selected = extremes.flatMap(({ entry, label }) => {
      if (!entry || seen.has(entry.row)) return []
      seen.add(entry.row)
      return [{ row: entry.row, label }]
    })
    summary = selected.length + ' contoh baris dari ' + valued.length.toLocaleString('id-ID') + ' baris dengan nilai ' + metric.displayName + ' valid.'
    method = 'Sampel ini membantu memeriksa nilai transaksi individual; sampel bukan pengganti agregat atau keseluruhan populasi.'
  }

  if (selected.length === 0) {
    selected = [0, Math.floor(rows.length / 2), rows.length - 1]
      .filter((index, position, all) => all.indexOf(index) === position)
      .map((index, position) => ({ row: rows[index]!, label: 'Contoh baris ' + (position + 1) }))
    totalMatchingRows = 0
    summary = selected.length + ' contoh umum dari dataset. Contoh ini tidak ditandai sebagai baris yang cocok dengan temuan.'
    method = 'Sampel awal, tengah, dan akhir hanya memberi konteks isi dataset; bukan bukti yang cocok secara spesifik dengan temuan ini.'
  }

  if (selected.length === 0) return null
  const displayColumns = selectDisplayColumns(dataset, metric)
  return {
    sourceName: dataset.sourceFileName || dataset.name,
    summary: summary || selected.length + ' contoh baris aktual dari dataset.',
    method: method || 'Nilai ditampilkan langsung dari baris dataset yang sedang dianalisis.',
    columns: ['Keterangan', ...displayColumns.map((column) => column.displayName)],
    samples: selected.map(({ row, label }, index) => ({
      key: String(index),
      label,
      values: [label, ...displayColumns.map((column) => formatCell(row[column.id], column))],
    })),
    totalMatchingRows,
  }
}
