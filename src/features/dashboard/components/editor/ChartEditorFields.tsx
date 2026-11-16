import type { ChartWidgetConfig, StackMode } from '@/domain/dashboard.types'
import type { Aggregation, DatasetColumn, DateGroup } from '@/domain/dataset.types'
import {
  getAggregationLabel,
  requiresNumericColumn,
  requiresTargetColumn,
} from '@/services/aggregation.service'
import {
  chartCanStack,
  chartUsesSecondaryValue,
  chartUsesSeries,
} from '@/services/widget-validation'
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

  function patch(partial: Partial<ChartWidgetConfig>) {
    onChange({ ...widget, ...partial, description: undefined })
  }

  return (
    <>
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

      {widget.chartType === 'pie' && category && category.distinctCount > 12 ? (
        <p className="rounded-lg border border-warning/20 bg-warning-soft px-3 py-2 text-xs text-muted-foreground">
          Kategori ini memiliki {category.distinctCount} nilai unik. Grafik donut dengan banyak
          kategori sulit dibaca — pertimbangkan grafik batang.
        </p>
      ) : null}
    </>
  )
}
