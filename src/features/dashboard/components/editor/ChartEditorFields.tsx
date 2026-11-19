import type { ChartColorMode, ChartLayoutSize, ChartWidgetConfig, ComparisonType, StackMode } from '@/domain/dashboard.types'
import type { Aggregation, DatasetColumn, DateGroup } from '@/domain/dataset.types'
import {
  getAggregationLabel,
  requiresNumericColumn,
  requiresTargetColumn,
} from '@/services/aggregation.service'
import {
  chartCanColorCategories,
  chartCanStack,
  chartUsesSecondaryValue,
  chartUsesSeries,
  defaultColorMode,
} from '@/services/widget-validation'
import { chartColor } from '../../charts/chart-theme'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { AggregationSelect } from './AggregationSelect'
import { ColumnSelect } from './ColumnSelect'
import { EditorField } from './EditorField'
import {
  CHART_TYPE_OPTIONS,
  SORT_OPTIONS,
  STACK_MODE_OPTIONS,
  type ChartSort,
} from './editor-options'

const DATE_GROUP_OPTIONS: Array<{ value: DateGroup; label: string }> = [
  { value: 'day', label: 'Hari' },
  { value: 'month', label: 'Bulan' },
  { value: 'year', label: 'Tahun' },
]

const SECONDARY_AGGREGATIONS: Aggregation[] = ['sum', 'average', 'min', 'max']

function clampLimit(raw: string, max: number): number {
  const parsed = Number(raw)
  return Number.isFinite(parsed) ? Math.max(1, Math.min(max, Math.trunc(parsed))) : 1
}

export function ChartEditorFields({
  widget,
  columns,
  onChange,
}: {
  widget: ChartWidgetConfig
  columns: DatasetColumn[]
  onChange: (widget: ChartWidgetConfig) => void
}) {
  const numericColumns = columns.filter((column) => column.type === 'number')
  const category = columns.find((column) => column.id === widget.categoryFieldId)
  const isDateCategory = category?.type === 'date'
  const isHistogram = widget.chartType === 'histogram'
  const isHeatmap = widget.chartType === 'heatmap'
  const needsNumeric = requiresNumericColumn(widget.aggregation)
  const needsField = requiresTargetColumn(widget.aggregation)
  const valueOptions = needsNumeric ? numericColumns : columns
  const usesSeries = chartUsesSeries(widget.chartType)
  const seriesOptions = columns.filter(
    (column) => column.type !== 'number' && column.id !== widget.categoryFieldId,
  )
  const canStack = chartCanStack(widget.chartType) && Boolean(widget.seriesFieldId)
  const usesSecondary = chartUsesSecondaryValue(widget.chartType)
  const canColorCategories = chartCanColorCategories(widget.chartType) && !widget.seriesFieldId
  const colorMode = widget.colorMode ?? defaultColorMode(widget.chartType, category?.type)

  function patch(partial: Partial<ChartWidgetConfig>) {
    onChange({ ...widget, ...partial, description: undefined })
  }

  return (
    <>
      <EditorField label="Ukuran kartu grafik" hint="Mengatur lebar dan tinggi grafik pada grid dashboard.">
        <Select
          value={widget.layoutSize ?? 'medium'}
          onValueChange={(value) => patch({ layoutSize: value as ChartLayoutSize })}
        >
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="small">Kecil · ⅓ lebar</SelectItem>
            <SelectItem value="medium">Sedang · ½ lebar</SelectItem>
            <SelectItem value="large">Besar · ⅔ lebar</SelectItem>
            <SelectItem value="wide">Lebar penuh</SelectItem>
            <SelectItem value="tall">Tinggi · ⅓ lebar</SelectItem>
          </SelectContent>
        </Select>
      </EditorField>
      <EditorField label="Jenis visual">
        <Select
          value={widget.chartType}
          onValueChange={(value) => patch({ chartType: value as ChartWidgetConfig['chartType'] })}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {CHART_TYPE_OPTIONS.map((type) => (
              <SelectItem key={type.value} value={type.value}>
                {type.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </EditorField>

      <EditorField
        label={isHistogram ? 'Kolom angka (sumbu)' : 'Kolom kategori'}
        hint={isHistogram ? 'Nilai kolom ini dibagi ke dalam rentang (bin).' : undefined}
      >
        <ColumnSelect
          value={widget.categoryFieldId}
          columns={isHistogram ? numericColumns : columns}
          placeholder={isHistogram ? 'Pilih kolom angka' : 'Pilih kolom kategori'}
          noneLabel={isHistogram ? 'Pilih kolom angka' : 'Tanpa kategori'}
          onChange={(categoryFieldId) => patch({ categoryFieldId })}
        />
      </EditorField>

      {usesSeries ? (
        <EditorField
          label={isHeatmap ? 'Kolom matriks' : 'Pecah per (opsional)'}
          hint={
            isHeatmap
              ? 'Kategori kedua yang menjadi kolom matriks.'
              : 'Bandingkan beberapa seri dalam satu grafik, mis. per Kategori.'
          }
        >
          <ColumnSelect
            value={widget.seriesFieldId}
            columns={seriesOptions}
            placeholder="Pilih kolom"
            noneLabel={isHeatmap ? 'Pilih kolom' : 'Tidak dipecah'}
            onChange={(seriesFieldId) => patch({ seriesFieldId })}
          />
        </EditorField>
      ) : null}

      {canStack ? (
        <EditorField label="Mode seri">
          <Select
            value={widget.stackMode ?? 'clustered'}
            onValueChange={(value) => patch({ stackMode: value as StackMode })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STACK_MODE_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </EditorField>
      ) : null}

      <EditorField label={usesSecondary ? 'Agregasi (angka pertama)' : 'Agregasi'}>
        <AggregationSelect
          value={widget.aggregation}
          numericColumnCount={numericColumns.length}
          onChange={(aggregation) => patch({ aggregation })}
        />
      </EditorField>

      {needsField ? (
        <EditorField label="Kolom nilai">
          <ColumnSelect
            value={widget.valueFieldId}
            columns={valueOptions}
            placeholder="Pilih kolom nilai"
            onChange={(valueFieldId) => patch({ valueFieldId })}
          />
        </EditorField>
      ) : null}

      {usesSecondary ? (
        <>
          <EditorField
            label="Kolom angka kedua"
            hint={
              widget.chartType === 'combo'
                ? 'Ditampilkan sebagai garis dengan sumbu kanan.'
                : 'Menjadi sumbu horizontal (X) scatter.'
            }
          >
            <ColumnSelect
              value={widget.secondaryValueFieldId}
              columns={numericColumns}
              placeholder="Pilih kolom angka"
              noneLabel="Pilih kolom angka"
              onChange={(secondaryValueFieldId) => patch({ secondaryValueFieldId })}
            />
          </EditorField>
          <EditorField label="Agregasi angka kedua">
            <Select
              value={widget.secondaryAggregation ?? 'sum'}
              onValueChange={(value) => patch({ secondaryAggregation: value as Aggregation })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SECONDARY_AGGREGATIONS.map((aggregation) => (
                  <SelectItem key={aggregation} value={aggregation}>
                    {getAggregationLabel(aggregation)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </EditorField>
        </>
      ) : null}

      {isHistogram ? (
        <EditorField label="Jumlah bin" hint="Jumlah rentang nilai, maksimal 50.">
          <Input
            type="number"
            min={1}
            max={50}
            value={widget.limit}
            onChange={(event) => patch({ limit: clampLimit(event.target.value, 50) })}
          />
        </EditorField>
      ) : isDateCategory ? (
        <EditorField label="Kelompok tanggal">
          <Select
            value={widget.dateGroup}
            onValueChange={(value) => patch({ dateGroup: value as DateGroup })}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DATE_GROUP_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </EditorField>
      ) : (
        <>
          <EditorField label="Urutan">
            <Select
              value={widget.sort}
              onValueChange={(value) => patch({ sort: value as ChartSort })}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SORT_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </EditorField>

          <EditorField
            label={widget.chartType === 'scatter' ? 'Batas titik' : 'Batas kategori'}
            hint="Default 10 agar grafik tetap mudah dibaca."
          >
            <Input
              type="number"
              min={1}
              max={200}
              value={widget.limit}
              onChange={(event) => patch({ limit: clampLimit(event.target.value, 200) })}
            />
          </EditorField>
        </>
      )}

      {canColorCategories ? (
        <EditorField
          label="Warna grafik"
          hint={
            category?.type === 'date'
              ? 'Kategori tanggal disarankan satu warna agar mata fokus pada tren, bukan pada warna.'
              : colorMode === 'category'
                ? 'Setiap kategori mendapat warna berbeda dari palet Tema — memudahkan membedakan kategori sekaligus.'
                : 'Satu warna membuat grafik tenang dan fokus pada besar nilai.'
          }
        >
          <Select
            value={colorMode}
            onValueChange={(value) => patch({ colorMode: value as ChartColorMode })}
          >
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="single">Satu warna (seragam)</SelectItem>
              <SelectItem value="category">Warna per kategori</SelectItem>
            </SelectContent>
          </Select>
          {colorMode === 'category' ? (
            <div className="mt-2 flex items-center gap-1" aria-hidden="true">
              {Array.from({ length: 6 }, (_, index) => (
                <span
                  key={index}
                  className="h-2.5 flex-1 rounded-full"
                  style={{ backgroundColor: chartColor(index) }}
                />
              ))}
            </div>
          ) : null}
        </EditorField>
      ) : null}

      <EditorField label="Mode perbandingan">
        <Select
          value={widget.comparisonType ?? 'none'}
          onValueChange={(value) => {
            const comparisonType = value as ComparisonType
            patch({
              comparisonType,
              seriesFieldId: comparisonType === 'category' || comparisonType === 'none' ? widget.seriesFieldId : undefined,
              comparisonFieldId: undefined,
              comparisonValueA: undefined,
              comparisonValueB: undefined,
            })
          }}
        >
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Tanpa perbandingan</SelectItem>
            <SelectItem value="period">Periode sebelumnya (Δ &amp; %)</SelectItem>
            <SelectItem value="category">Bandingkan kategori kedua</SelectItem>
            <SelectItem value="segment">Segmen A vs B</SelectItem>
            <SelectItem value="target">Dibandingkan target</SelectItem>
          </SelectContent>
        </Select>
      </EditorField>

      {widget.comparisonType === 'category' ? (
        <p className="rounded-lg bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
          Pilih kolom pada "Pecah per" di atas. Setiap nilai kategori akan menjadi seri yang dapat dibandingkan.
        </p>
      ) : null}

      {widget.comparisonType === 'period' ? (
        <p className="rounded-lg bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
          Grafik harus menggunakan kolom tanggal sebagai kategori. Setiap periode dibandingkan dengan periode sebelumnya.
        </p>
      ) : null}

      {widget.comparisonType === 'segment' ? (
        <>
          <EditorField label="Kolom segmen">
            <ColumnSelect
              value={widget.comparisonFieldId}
              columns={columns.filter((column) => column.type === 'text' || column.type === 'boolean')}
              placeholder="Pilih kategori"
              noneLabel="Pilih kategori"
              onChange={(comparisonFieldId) => patch({
                comparisonFieldId,
                comparisonValueA: undefined,
                comparisonValueB: undefined,
              })}
            />
          </EditorField>
          <EditorField label="Nilai Segmen A">
            <Input
              value={widget.comparisonValueA ?? ''}
              onChange={(event) => patch({ comparisonValueA: event.target.value || undefined })}
              placeholder="Contoh: Pria"
            />
          </EditorField>
          <EditorField label="Nilai Segmen B">
            <Input
              value={widget.comparisonValueB ?? ''}
              onChange={(event) => patch({ comparisonValueB: event.target.value || undefined })}
              placeholder="Contoh: Wanita"
            />
          </EditorField>
        </>
      ) : null}

      {widget.comparisonType === 'target' ? (
        <EditorField label="Nilai target">
          <Input
            type="number"
            value={widget.comparisonValue ?? ''}
            onChange={(event) => patch({ comparisonValue: event.target.value === '' ? undefined : Number(event.target.value) })}
            placeholder="Masukkan target"
          />
        </EditorField>
      ) : null}

      {widget.chartType === 'pie' && category && category.distinctCount > 12 ? (
        <p className="rounded-lg border border-warning/20 bg-warning-soft px-3 py-2 text-xs text-muted-foreground">
          Kategori ini memiliki {category.distinctCount} nilai unik. Grafik donut dengan banyak
          kategori sulit dibaca — pertimbangkan grafik batang.
        </p>
      ) : null}
    </>
  )
}
