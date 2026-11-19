import type { Aggregation, DatasetColumn, DateGroup } from '@/domain/dataset.types'
import type { ComparisonType, DashboardWidget, KpiMetric, KpiWidgetConfig } from '@/domain/dashboard.types'
import { requiresNumericColumn } from '@/services/aggregation.service'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ColumnSelect } from './ColumnSelect'
import { EditorField } from './EditorField'
import { NUMBER_FORMAT_OPTIONS } from './editor-options'

const DATE_GROUP_OPTIONS: Array<{ value: DateGroup; label: string }> = [
  { value: 'day', label: 'Hari' },
  { value: 'month', label: 'Bulan' },
  { value: 'year', label: 'Tahun' },
]

const METRIC_OPTIONS: Array<{ value: KpiMetric; label: string }> = [
  { value: 'count', label: 'Jumlah data' },
  { value: 'sum', label: 'Total' },
  { value: 'average', label: 'Rata-rata' },
  { value: 'min', label: 'Nilai minimum' },
  { value: 'max', label: 'Nilai maksimum' },
  { value: 'distinctCount', label: 'Nilai unik' },
  { value: 'margin', label: 'Margin (Pendapatan − Biaya)' },
  { value: 'rate', label: 'Rasio (%)' },
]

const COMPARISON_OPTIONS: Array<{ value: ComparisonType; label: string }> = [
  { value: 'none', label: 'Tanpa perbandingan' },
  { value: 'period', label: 'Periode sebelumnya (Δ & %)' },
  { value: 'segment', label: 'Segmen A vs B' },
  { value: 'target', label: 'Dibandingkan target' },
]

export function KpiEditorFields({
  widget,
  columns,
  onChange,
}: {
  widget: KpiWidgetConfig
  columns: DatasetColumn[]
  onChange: (widget: DashboardWidget) => void
}) {
  const numericColumns = columns.filter((column) => column.type === 'number')
  const dateColumns = columns.filter((column) => column.type === 'date')
  const segmentColumns = columns.filter((column) => column.type === 'text' || column.type === 'boolean')
  const metric = widget.metric
  const isDerived = metric === 'margin' || metric === 'rate'
  const isRate = metric === 'rate'
  const isCount = metric === 'count'
  const needsNumeric = !isDerived && metric !== 'count' && requiresNumericColumn(metric as Aggregation)
  const fieldOptions = needsNumeric || isDerived ? numericColumns : columns

  function patch(partial: Partial<KpiWidgetConfig>) {
    onChange({ ...widget, ...partial })
  }

  function changeMetric(value: KpiMetric) {
    patch({
      metric: value,
      fieldId: value === 'count' ? undefined : widget.fieldId,
      secondaryFieldId: value === 'margin' || value === 'rate' ? widget.secondaryFieldId : undefined,
      numberFormat: value === 'rate' ? 'percent' : widget.numberFormat === 'percent' ? 'default' : widget.numberFormat,
    })
  }

  return (
    <>
      <EditorField label="Metrik">
        <Select value={metric} onValueChange={(value) => changeMetric(value as KpiMetric)}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {METRIC_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </EditorField>

      {isCount ? (
        <p className="rounded-lg bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
          Jumlah seluruh baris yang lolos filter; kolom angka tidak diperlukan.
        </p>
      ) : (
        <EditorField label={isDerived ? (isRate ? 'Kolom pembilang' : 'Kolom pendapatan') : 'Kolom'}>
          <ColumnSelect
            value={widget.fieldId}
            columns={fieldOptions}
            placeholder="Pilih kolom angka"
            noneLabel="Pilih kolom angka"
            onChange={(fieldId) => patch({ fieldId })}
          />
        </EditorField>
      )}

      {isDerived ? (
        <EditorField label={isRate ? 'Kolom penyebut' : 'Kolom biaya'}>
          <ColumnSelect
            value={widget.secondaryFieldId}
            columns={numericColumns}
            placeholder="Pilih kolom angka"
            noneLabel="Pilih kolom angka"
            onChange={(secondaryFieldId) => patch({ secondaryFieldId })}
          />
        </EditorField>
      ) : null}

      {isRate ? (
        <p className="rounded-lg bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
          Rasio dihitung sebagai total pembilang ÷ total penyebut. Nilai ditampilkan sebagai persentase.
        </p>
      ) : (
        <EditorField label="Format angka">
          <Select
            value={widget.numberFormat}
            onValueChange={(value) => patch({ numberFormat: value as KpiWidgetConfig['numberFormat'] })}
          >
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {NUMBER_FORMAT_OPTIONS.filter((format) => format.value !== 'percent').map((format) => (
                <SelectItem key={format.value} value={format.value}>{format.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </EditorField>
      )}

      <EditorField label="Mode perbandingan">
        <Select
          value={widget.comparisonType ?? 'none'}
          onValueChange={(value) => patch({ comparisonType: value as ComparisonType })}
        >
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {COMPARISON_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </EditorField>

      {widget.comparisonType === 'period' ? (
        <>
          <EditorField label="Kolom tanggal">
            <ColumnSelect
              value={widget.comparisonFieldId}
              columns={dateColumns}
              placeholder="Pilih kolom tanggal"
              noneLabel="Pilih kolom tanggal"
              onChange={(comparisonFieldId) => patch({ comparisonFieldId })}
            />
          </EditorField>
          <EditorField label="Kelompok periode">
            <Select
              value={widget.comparisonDateGroup ?? 'month'}
              onValueChange={(value) => patch({ comparisonDateGroup: value as DateGroup })}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {DATE_GROUP_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </EditorField>
        </>
      ) : null}

      {widget.comparisonType === 'segment' ? (
        <>
          <EditorField label="Kolom segmen">
            <ColumnSelect
              value={widget.comparisonFieldId}
              columns={segmentColumns}
              placeholder="Pilih kategori"
              noneLabel="Pilih kategori"
              onChange={(comparisonFieldId) => patch({
                comparisonFieldId,
                comparisonValueA: undefined,
                comparisonValueB: undefined,
              })}
            />
          </EditorField>
          <EditorField label="Segmen A">
            <Input
              value={widget.comparisonValueA ?? ''}
              onChange={(event) => patch({ comparisonValueA: event.target.value || undefined })}
              placeholder="Masukkan nilai persis, mis. Bunga"
            />
          </EditorField>
          <EditorField label="Segmen B">
            <Input
              value={widget.comparisonValueB ?? ''}
              onChange={(event) => patch({ comparisonValueB: event.target.value || undefined })}
              placeholder="Masukkan nilai persis, mis. Citra"
            />
          </EditorField>
          <p className="rounded-lg bg-secondary/50 px-3 py-2 text-xs text-muted-foreground">
            Masukkan nilai yang persis sama dengan isi kolom kategori.
          </p>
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
    </>
  )
}
