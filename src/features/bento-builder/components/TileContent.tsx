import { Loader2, TriangleAlert } from 'lucide-react'
import type { Dataset } from '@/domain/dataset.types'
import type { BuilderTile } from '@/domain/bento-builder.types'
import type { ChartWidgetConfig } from '@/domain/dashboard.types'
import { EMPTY_FILTER_STATE } from '@/domain/filter.types'
import { computeMetric } from '@/services/aggregation.service'
import { formatCellValue, formatNumber } from '@/lib/formatters'
import { ChartRenderer } from '@/features/dashboard/charts/ChartRenderer'

export type PreviewDataState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; dataset: Dataset }

function columnByName(dataset: Dataset, name: string) {
  return dataset.columns.find((column) => column.originalName === name)
}

function KpiPreview({ tile, dataset }: { tile: BuilderTile; dataset: Dataset }) {
  const revenue = columnByName(dataset, 'Revenue')
  const cost = columnByName(dataset, 'Cost')
  const masuk = computeMetric(dataset.rows, 'sum', revenue)
  const keluar = computeMetric(dataset.rows, 'sum', cost)
  const value = tile.kind === 'saldo' ? masuk - keluar : tile.kind === 'masuk' ? masuk : keluar
  const caption = tile.kind === 'saldo' ? 'Pemasukan − pengeluaran' : tile.kind === 'masuk' ? 'Total revenue' : 'Total cost'
  return (
    <div className="flex h-full flex-col justify-center gap-0 px-4 py-1.5">
      <p className="shrink-0 truncate text-[11px] leading-tight font-medium text-muted-foreground">{tile.title}</p>
      <p className="bb-kpi-value shrink-0 font-semibold tabular-nums tracking-tight text-foreground" style={{ lineHeight: 1.15 }}>{formatNumber(value)}</p>
      <p className="shrink-0 truncate text-[10px] leading-tight text-muted-foreground">{caption}</p>
    </div>
  )
}

function ChartPreview({ tile, dataset }: { tile: BuilderTile; dataset: Dataset }) {
  const tanggal = columnByName(dataset, 'Tanggal')
  const revenue = columnByName(dataset, 'Revenue')
  if (!tanggal || !revenue) {
    return <p className="px-4 py-3 text-xs text-muted-foreground">Kolom Tanggal/Revenue tidak ada di data contoh.</p>
  }
  const config: ChartWidgetConfig = {
    id: tile.id,
    kind: 'chart',
    title: tile.title,
    visible: true,
    order: 0,
    chartType: 'line',
    categoryFieldId: tanggal.id,
    valueFieldId: revenue.id,
    aggregation: 'sum',
    dateGroup: 'month',
    sort: 'ascending',
    limit: 12,
  }
  return (
    <div className="bb-tile-chart flex h-full min-h-0 flex-col">
      <p className="truncate px-4 pt-3 text-[11px] font-medium text-muted-foreground">{tile.title}</p>
      <div className="min-h-0 flex-1">
        <ChartRenderer config={config} columns={dataset.columns} rows={dataset.rows} filterState={EMPTY_FILTER_STATE} onFilterSelect={() => {}} />
      </div>
    </div>
  )
}

function TablePreview({ tile, dataset }: { tile: BuilderTile; dataset: Dataset }) {
  const tanggal = columnByName(dataset, 'Tanggal')
  const produk = columnByName(dataset, 'Produk')
  const revenue = columnByName(dataset, 'Revenue')
  return (
    <div className="flex h-full min-h-0 flex-col">
      <p className="truncate px-4 pt-3 text-[11px] font-medium text-muted-foreground">
        {tile.title} · {dataset.rowCount} baris
      </p>
      <div className="bb-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        <table className="w-full text-left text-[11px]">
          <thead className="sticky top-0 bg-card text-muted-foreground">
            <tr>
              <th className="px-2 py-1 font-medium">Tanggal</th>
              <th className="px-2 py-1 font-medium">Produk</th>
              <th className="px-2 py-1 text-right font-medium">Revenue</th>
            </tr>
          </thead>
          <tbody>
            {dataset.rows.slice(0, 30).map((row, index) => (
              <tr key={index} className="border-t border-border/60">
                <td className="px-2 py-1 whitespace-nowrap text-muted-foreground">{tanggal ? formatCellValue(row[tanggal.id], tanggal.type) : '—'}</td>
                <td className="max-w-0 truncate px-2 py-1">{produk ? formatCellValue(row[produk.id], produk.type) : '—'}</td>
                <td className="px-2 py-1 text-right tabular-nums">{revenue ? formatCellValue(row[revenue.id], revenue.type) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function TileContent({ tile, data, onRetry }: { tile: BuilderTile; data: PreviewDataState; onRetry: () => void }) {
  if (data.status === 'loading' || data.status === 'idle') {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Memuat data contoh…
      </div>
    )
  }
  if (data.status === 'error') {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
        <TriangleAlert className="size-4 text-warning" />
        <p className="text-xs text-muted-foreground">{data.message}</p>
        <button type="button" onClick={onRetry} className="text-xs font-medium text-brand underline-offset-2 hover:underline">
          Coba lagi
        </button>
      </div>
    )
  }
  if (tile.kind === 'grafik') return <ChartPreview tile={tile} dataset={data.dataset} />
  if (tile.kind === 'transaksi') return <TablePreview tile={tile} dataset={data.dataset} />
  return <KpiPreview tile={tile} dataset={data.dataset} />
}