import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Activity, AlertTriangle, ArrowRight, CircleCheck, Clock3, Database, ShieldCheck, Sparkles, WandSparkles } from 'lucide-react'
import type { Dataset } from '@/domain/dataset.types'
import { isBlank } from '@/lib/value-utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { MissingFillStrategy, DuplicateResolutionMode, PrepApplication, PrepFix, PrepProblem } from '@/services/data-prep.service'
import { createDuplicateResolution, createMissingFillApplication } from '@/services/data-prep.service'
import { PrepProblemRow } from './PrepProblemRow'

const MAX_VISIBLE_PROBLEMS = 6

function formatCount(value: number): string {
  return value.toLocaleString('id-ID')
}

export function DataPrepPanel({
  dataset,
  problems,
  onAutoClean,
  onApply,
  onApplyBatch,
}: {
  dataset: Dataset
  problems: PrepProblem[]
  onAutoClean: () => void
  onApply: (problem: PrepProblem, fix: PrepFix) => void
  onApplyBatch: (applications: PrepApplication[]) => Promise<boolean>
}) {
  const [showAll, setShowAll] = useState(false)
  const [missingEnabled, setMissingEnabled] = useState<Record<string, boolean>>({})
  const [missingStrategies, setMissingStrategies] = useState<Record<string, MissingFillStrategy>>({})
  const [missingCustomValues, setMissingCustomValues] = useState<Record<string, string>>({})
  const [duplicateAllColumns, setDuplicateAllColumns] = useState(false)
  const [duplicateKeyColumnIds, setDuplicateKeyColumnIds] = useState<string[]>([])
  const [duplicateMode, setDuplicateMode] = useState<DuplicateResolutionMode>('mark')
  const [duplicateDeleteAcknowledged, setDuplicateDeleteAcknowledged] = useState(false)
  const [pendingPlan, setPendingPlan] = useState<{
    title: string
    description: string
    applications: PrepApplication[]
    details: string[]
    datasetId: string
    datasetUpdatedAt: string
    rowsSnapshot: Dataset['rows']
  } | null>(null)
  const quality = useMemo(() => {
    const totalCells = dataset.rowCount * dataset.columns.length
    const missingCells = dataset.columns.reduce((total, column) => total + column.nullCount, 0)
    const missingPatternsMap = new Map<string, { label: string; count: number }>()
    let incompleteRows = 0
    let multipleMissingRows = 0
    for (const row of dataset.rows) {
      const missingColumns = dataset.columns.filter((column) => isBlank(row[column.id]))
      if (missingColumns.length === 0) continue
      incompleteRows += 1
      if (missingColumns.length < 2) continue
      multipleMissingRows += 1
      const ids = missingColumns.map((column) => column.id)
      const key = JSON.stringify(ids)
      const current = missingPatternsMap.get(key)
      if (current) current.count += 1
      else missingPatternsMap.set(key, {
        label: missingColumns.map((column) => column.displayName).join(' + '),
        count: 1,
      })
    }
    const missingPatterns = [...missingPatternsMap.values()].sort((a, b) => b.count - a.count)
    const exactDuplicates = problems.find((problem) => problem.code === 'duplicate-rows')?.affectedCount ?? 0
    const duplicateKeys = problems.filter((problem) => problem.code === 'duplicate-identifiers')
    const columnsWithMissing = dataset.columns
      .filter((column) => column.nullCount > 0)
      .map((column) => ({
        ...column,
        percent: Math.round((column.nullCount / Math.max(1, dataset.rowCount)) * 100),
      }))
      .sort((a, b) => b.percent - a.percent)

    return {
      totalCells,
      missingCells,
      missingPercent: totalCells > 0 ? Math.round((missingCells / totalCells) * 100) : 0,
      incompleteRows,
      multipleMissingRows,
      missingPatterns,
      completeRows: Math.max(0, dataset.rowCount - incompleteRows),
      exactDuplicates,
      duplicateKeys,
      columnsWithMissing,
    }
  }, [dataset, problems])

  const autoCount = problems.filter((problem) =>
    problem.fixes.some((fix) => fix.recommended),
  ).length
  const visible = showAll ? problems : problems.slice(0, MAX_VISIBLE_PROBLEMS)
  const hiddenCount = problems.length - visible.length
  const auditEntries = [...(dataset.prepAudit ?? [])].slice(-5).reverse()
  const missingProblemsByColumn = useMemo(() => new Map(problems
    .filter((problem) => problem.code === 'nulls' && problem.columnId)
    .map((problem) => [problem.columnId!, problem])), [problems])
  const selectedMissingColumns = quality.columnsWithMissing.filter((column) => missingEnabled[column.id])
  const missingApplications = selectedMissingColumns
    .map((column) => createMissingFillApplication(
      dataset,
      column.id,
      missingStrategies[column.id] ?? (column.type === 'number' ? 'median' : column.type === 'text' ? 'unknown' : 'custom'),
      missingCustomValues[column.id] ?? '',
      missingProblemsByColumn.get(column.id) ?? null,
    ))
    .filter((item): item is PrepApplication => item !== null)
  const missingConfigurationValid = selectedMissingColumns.length > 0
    && missingApplications.length === selectedMissingColumns.length
  const duplicateSelectedIds = duplicateAllColumns
    ? dataset.columns.map((column) => column.id)
    : duplicateKeyColumnIds
  const duplicateResolution = duplicateSelectedIds.length > 0
    ? createDuplicateResolution(dataset, duplicateSelectedIds, duplicateMode)
    : null

  function strategyFor(columnId: string, columnType: Dataset['columns'][number]['type']): MissingFillStrategy {
    return missingStrategies[columnId]
      ?? (columnType === 'number' ? 'median' : columnType === 'text' ? 'unknown' : 'custom')
  }

  function strategiesFor(columnType: Dataset['columns'][number]['type']): Array<{ value: MissingFillStrategy; label: string }> {
    if (columnType === 'number') return [
      { value: 'median', label: 'Median (nilai tengah)' },
      { value: 'mean', label: 'Rata-rata (mean)' },
      { value: 'zero', label: 'Isi 0 (hanya bila benar-benar nol)' },
      { value: 'custom', label: 'Nilai angka yang saya tentukan' },
    ]
    if (columnType === 'text') return [
      { value: 'unknown', label: 'Label “Tidak diketahui”' },
      { value: 'mode', label: 'Kategori paling sering (modus)' },
      { value: 'custom', label: 'Teks yang saya tentukan' },
    ]
    if (columnType === 'date') return [
      { value: 'custom', label: 'Tanggal yang saya tentukan' },
    ]
    if (columnType === 'boolean') return [
      { value: 'custom', label: 'Pilih true atau false' },
    ]
    return [
      { value: 'unknown', label: 'Label “Tidak diketahui”' },
      { value: 'custom', label: 'Nilai yang saya tentukan' },
    ]
  }

  function openMissingPlan() {
    if (!missingConfigurationValid) return
    setPendingPlan({
      title: 'Tinjau pengisian nilai kosong',
      description: 'Periksa kolom dan nilai pengganti berikut. Hanya kolom yang dicentang akan diubah; semua nilai yang sudah terisi tetap dipertahankan.',
      applications: missingApplications,
      datasetId: dataset.id,
      datasetUpdatedAt: dataset.updatedAt,
      rowsSnapshot: dataset.rows,
      details: missingApplications.map(({ problem, fix }) => `${problem.title}: ${fix.label}. ${fix.description}`),
    })
  }

  function openDuplicatePlan() {
    if (!duplicateResolution) return
    setPendingPlan({
      title: 'Tinjau aturan duplikasi',
      description: duplicateResolution.fix.confirmation?.message ?? duplicateResolution.fix.description,
      applications: [{ problem: duplicateResolution.problem, fix: duplicateResolution.fix }],
      datasetId: dataset.id,
      datasetUpdatedAt: dataset.updatedAt,
      rowsSnapshot: dataset.rows,
      details: [
        `${duplicateMode === 'mark' ? duplicateResolution.markedCount : duplicateResolution.duplicateCount} record · ${duplicateResolution.duplicateGroups} kelompok · ${duplicateResolution.conflictingGroups} kelompok dengan isi kolom lain berbeda.`,
        duplicateResolution.fix.label,
      ],
    })
  }

  async function applyPendingPlan() {
    if (!pendingPlan) return
    const isStale = pendingPlan.datasetId !== dataset.id
      || pendingPlan.datasetUpdatedAt !== dataset.updatedAt
      || pendingPlan.rowsSnapshot !== dataset.rows
    if (isStale) {
      toast.warning('Data berubah sejak ditinjau', {
        description: 'Periksa ulang aturan Data Prep pada dataset terbaru sebelum menerapkannya.',
      })
      setPendingPlan(null)
      setDuplicateDeleteAcknowledged(false)
      return
    }
    const succeeded = await onApplyBatch(pendingPlan.applications)
    if (!succeeded) return
    setPendingPlan(null)
    setMissingEnabled({})
    setDuplicateDeleteAcknowledged(false)
  }

  return (
    <div className="space-y-4">
      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Activity className="size-4 text-brand" />
            Profil kualitas data
          </h2>
          <Badge variant="outline">{problems.length} temuan</Badge>
        </div>

        <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4">
          <div className="rounded-lg bg-secondary/50 px-3 py-2.5">
            <p className="text-[10px] text-muted-foreground">Sel kosong</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{formatCount(quality.missingCells)}</p>
            <p className="text-[10px] text-muted-foreground">{quality.missingPercent}% dari seluruh sel</p>
          </div>
          <div className="rounded-lg bg-secondary/50 px-3 py-2.5">
            <p className="text-[10px] text-muted-foreground">Baris tidak lengkap</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{formatCount(quality.incompleteRows)}</p>
            <p className="text-[10px] text-muted-foreground">dari {formatCount(dataset.rowCount)} baris</p>
          </div>
          <div className="rounded-lg bg-secondary/50 px-3 py-2.5">
            <p className="text-[10px] text-muted-foreground">Baris lengkap</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{formatCount(quality.completeRows)}</p>
            <p className="text-[10px] text-muted-foreground">semua kolom terisi</p>
          </div>
          <div className="rounded-lg bg-secondary/50 px-3 py-2.5">
            <p className="text-[10px] text-muted-foreground">Duplikasi identik</p>
            <p className="mt-1 text-lg font-semibold tabular-nums">{formatCount(quality.exactDuplicates)}</p>
            <p className="text-[10px] text-muted-foreground">salinan baris ekstra</p>
          </div>
        </div>

        {quality.columnsWithMissing.length > 0 ? (
          <div className="border-t px-4 py-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold">Kelengkapan per kolom</p>
              <span className="text-[10px] text-muted-foreground">{quality.columnsWithMissing.length} kolom terdampak</span>
            </div>
            <div className="space-y-3">
              {quality.columnsWithMissing.slice(0, 8).map((column) => (
                <div key={column.id}>
                  <div className="mb-1 flex items-center justify-between gap-3 text-[11px]">
                    <span className="min-w-0 truncate font-medium" title={column.displayName}>{column.displayName}</span>
                    <span className={column.percent >= 50
                      ? 'shrink-0 font-semibold tabular-nums text-destructive'
                      : column.percent >= 20
                        ? 'shrink-0 font-semibold tabular-nums text-warning'
                        : 'shrink-0 tabular-nums text-muted-foreground'
                    }>
                      {formatCount(column.nullCount)} kosong · {column.percent}%
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                    <div
                      className={column.percent >= 50 ? 'h-full rounded-full bg-destructive' : column.percent >= 20 ? 'h-full rounded-full bg-warning' : 'h-full rounded-full bg-brand'}
                      style={{ width: `${column.percent}%` }}
                    />
                  </div>
                  {column.percent >= 50 ? (
                    <p className="mt-1 text-[10px] text-destructive">Tinggi — jangan imputasi sebelum penyebab kekosongan dipahami.</p>
                  ) : column.percent >= 20 ? (
                    <p className="mt-1 text-[10px] text-warning">Perlu ditinjau berdasarkan periode atau kelompok data.</p>
                  ) : null}
                </div>
              ))}
            </div>
            {quality.columnsWithMissing.length > 8 ? (
              <p className="mt-2 text-[10px] text-muted-foreground">
                {quality.columnsWithMissing.length - 8} kolom lain juga memiliki nilai kosong.
              </p>
            ) : null}
          </div>
        ) : null}

        {quality.missingPatterns.length > 0 ? (
          <div className="border-t px-4 py-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-semibold">Pola kekosongan bersamaan</p>
              <span className="text-[10px] text-muted-foreground">{formatCount(quality.multipleMissingRows)} baris memiliki ≥2 kolom kosong</span>
            </div>
            <div className="space-y-1.5">
              {quality.missingPatterns.slice(0, 5).map((pattern) => (
                <div key={pattern.label} className="flex items-center justify-between gap-3 rounded-md bg-secondary/40 px-2.5 py-2">
                  <span className="min-w-0 truncate text-[11px]" title={pattern.label}>{pattern.label}</span>
                  <Badge variant="outline" className="shrink-0">{formatCount(pattern.count)} baris</Badge>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
              Pola ini membantu menemukan form, periode, atau sumber yang mungkin tidak mengisi beberapa kolom sekaligus. DASHCRAFT menampilkan pola, bukan menebak penyebabnya.
            </p>
          </div>
        ) : null}

        <div className="flex items-start gap-2 border-t bg-brand-soft/20 px-4 py-3">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand" />
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            Kebijakan aman: nilai kosong tidak dianggap nol dan tidak dihapus otomatis. Periksa apakah kosong berarti belum dicatat, tidak berlaku, atau memang tidak diketahui sebelum memilih imputasi.
          </p>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <WandSparkles className="size-4 text-brand" />
              Pengisian nilai kosong terkontrol
            </h2>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Centang kolom, pilih aturan, lalu tinjau nilai yang akan dimasukkan sebelum diterapkan.
            </p>
          </div>
          <Badge variant="outline">{selectedMissingColumns.length} kolom dipilih</Badge>
        </div>

        {quality.columnsWithMissing.length === 0 ? (
          <p className="px-4 py-4 text-xs text-success">
            Tidak ada nilai kosong yang perlu diisi.
          </p>
        ) : (
          <div className="space-y-3 p-3">
            {quality.columnsWithMissing.map((column) => {
              const strategy = strategyFor(column.id, column.type)
              const options = strategiesFor(column.type)
              const previewApplication = createMissingFillApplication(
                dataset,
                column.id,
                strategy,
                missingCustomValues[column.id] ?? '',
                missingProblemsByColumn.get(column.id) ?? null,
              )
              const isCustom = strategy === 'custom'
              const inputType = column.type === 'number'
                ? 'number'
                : column.type === 'date'
                  ? 'date'
                  : 'text'

              return (
                <div key={column.id} className="rounded-lg border px-3 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <label className="flex min-w-0 items-start gap-2.5">
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]"
                        checked={missingEnabled[column.id] === true}
                        onChange={(event) => setMissingEnabled((current) => ({
                          ...current,
                          [column.id]: event.target.checked,
                        }))}
                      />
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold">{column.displayName}</span>
                        <span className="mt-0.5 block text-[10px] text-muted-foreground">
                          {formatCount(column.nullCount)} kosong dari {formatCount(dataset.rowCount)} baris · {column.percent}%
                        </span>
                      </span>
                    </label>
                    <Badge variant="outline">{column.type}</Badge>
                  </div>

                  <div className="mt-3 grid gap-2 pl-6 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
                    <label className="min-w-0">
                      <span className="mb-1 block text-[10px] font-medium text-muted-foreground">Aturan pengisian</span>
                      <select
                        className="h-9 w-full rounded-md border bg-background px-2 text-xs"
                        value={strategy}
                        onChange={(event) => setMissingStrategies((current) => ({
                          ...current,
                          [column.id]: event.target.value as MissingFillStrategy,
                        }))}
                      >
                        {options.map((option) => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </label>

                    {isCustom ? (
                      <label className="min-w-0">
                        <span className="mb-1 block text-[10px] font-medium text-muted-foreground">
                          {column.type === 'boolean' ? 'Nilai (true / false)' : 'Nilai pengganti'}
                        </span>
                        <input
                          type={inputType}
                          step={column.type === 'number' ? 'any' : undefined}
                          min={column.type === 'date' ? '1900-01-01' : undefined}
                          className="h-9 w-full rounded-md border bg-background px-2 text-xs"
                          placeholder={column.type === 'boolean' ? 'true atau false' : column.type === 'date' ? 'Pilih tanggal' : 'Ketik nilai pengganti'}
                          value={missingCustomValues[column.id] ?? ''}
                          onChange={(event) => setMissingCustomValues((current) => ({
                            ...current,
                            [column.id]: event.target.value,
                          }))}
                        />
                      </label>
                    ) : (
                      <div className="min-w-0">
                        <span className="mb-1 block text-[10px] font-medium text-muted-foreground">Nilai yang akan diisikan</span>
                        <div className="flex h-9 items-center rounded-md bg-secondary/60 px-2 text-xs font-medium">
                          {previewApplication?.fix.label.replace(/^Isi \d+ nilai kosong dengan /, '') ?? 'Tidak dapat dihitung'}
                        </div>
                      </div>
                    )}
                  </div>

                  <p className="mt-2 pl-6 text-[10px] leading-relaxed text-muted-foreground">
                    {previewApplication?.fix.description ?? (
                      column.type === 'number'
                        ? 'Median/rata-rata memerlukan setidaknya 3 nilai angka yang teramati. Gunakan nilai manual bila aturan bisnis mendukung.'
                        : 'Masukkan nilai yang sesuai dengan sumber atau aturan bisnis.'
                    )}
                  </p>
                  {column.percent >= 50 ? (
                    <p className="mt-1 flex items-center gap-1.5 pl-6 text-[10px] text-destructive">
                      <AlertTriangle className="size-3.5 shrink-0" />
                      Lebih dari separuh nilai kosong. Pengisian statistik tidak disarankan; selidiki penyebabnya terlebih dahulu.
                    </p>
                  ) : null}
                </div>
              )
            })}

            <div className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[10px] leading-relaxed text-muted-foreground">
                Tidak ada pengisian otomatis di latar belakang. Hanya kolom yang dicentang dan nilai yang valid yang akan diproses.
              </p>
              <Button
                className="shrink-0"
                disabled={!missingConfigurationValid}
                onClick={openMissingPlan}
              >
                Tinjau {selectedMissingColumns.length} kolom terpilih
              </Button>
            </div>
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="border-b px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Database className="size-4 text-brand" />
            Penanganan duplikat terkontrol
          </h2>
          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
            Tentukan sendiri kolom kunci yang harus sama. DASHCRAFT akan mengecualikan baris dengan kunci kosong dan menampilkan konflik sebelum perubahan.
          </p>
        </div>

        <div className="space-y-3 p-3">
          <label className="flex items-start gap-2 rounded-lg border px-3 py-2.5">
            <input
              type="checkbox"
              className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]"
              checked={duplicateAllColumns}
              onChange={(event) => {
                setDuplicateAllColumns(event.target.checked)
                setDuplicateDeleteAcknowledged(false)
              }}
            />
            <span>
              <span className="block text-xs font-semibold">Cocokkan seluruh kolom (baris identik)</span>
              <span className="mt-0.5 block text-[10px] text-muted-foreground">
                Semua nilai di setiap kolom harus sama persis agar dianggap duplikat.
              </span>
            </span>
          </label>

          {!duplicateAllColumns ? (
            <div className="rounded-lg border px-3 py-3">
              <p className="mb-2 text-xs font-semibold">Pilih kolom kunci duplikat</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {dataset.columns.map((column) => (
                  <label key={column.id} className="flex min-w-0 items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-[var(--brand)]"
                      checked={duplicateKeyColumnIds.includes(column.id)}
                      onChange={(event) => {
                        setDuplicateKeyColumnIds((current) =>
                          event.target.checked
                            ? [...current, column.id]
                            : current.filter((id) => id !== column.id),
                        )
                        setDuplicateDeleteAcknowledged(false)
                      }}
                    />
                    <span className="truncate" title={column.displayName}>{column.displayName}</span>
                  </label>
                ))}
              </div>
              <p className="mt-2 text-[10px] text-muted-foreground">
                Contoh: pilih Transaction ID untuk memeriksa ID yang berulang. Record dengan ID sama tetapi isi lain berbeda akan ditandai sebagai konflik, bukan dianggap identik.
              </p>
            </div>
          ) : null}

          <label className="block">
            <span className="mb-1 block text-[10px] font-medium text-muted-foreground">Tindakan untuk kelompok yang cocok</span>
            <select
              className="h-9 w-full rounded-md border bg-background px-2 text-xs"
              value={duplicateMode}
              onChange={(event) => {
                setDuplicateMode(event.target.value as DuplicateResolutionMode)
                setDuplicateDeleteAcknowledged(false)
              }}
            >
              <option value="mark">Paling aman: tambahkan penanda duplikat, jangan hapus</option>
              <option value="keep-first">Hapus record tambahan, pertahankan record pertama</option>
              <option value="keep-last">Hapus record tambahan, pertahankan record terakhir</option>
            </select>
          </label>

          {duplicateMode !== 'mark' ? (
            <label className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-[11px]">
              <input
                type="checkbox"
                className="mt-0.5 size-4 shrink-0 accent-[var(--destructive)]"
                checked={duplicateDeleteAcknowledged}
                onChange={(event) => setDuplicateDeleteAcknowledged(event.target.checked)}
              />
              <span>Saya memahami bahwa record tambahan akan dihapus, termasuk nilai lain pada baris tersebut. Saya sudah memeriksa apakah pengulangan ini memang tidak sah secara bisnis.</span>
            </label>
          ) : null}

          {duplicateResolution ? (
            <div className="rounded-lg border border-warning/30 bg-warning/5 px-3 py-3">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div>
                  <p className="text-lg font-semibold tabular-nums">{formatCount(duplicateResolution.duplicateCount)}</p>
                  <p className="text-[10px] text-muted-foreground">record tambahan</p>
                </div>
                <div>
                  <p className="text-lg font-semibold tabular-nums">{formatCount(duplicateResolution.duplicateGroups)}</p>
                  <p className="text-[10px] text-muted-foreground">kelompok duplikat</p>
                </div>
                <div>
                  <p className={duplicateResolution.conflictingGroups > 0 ? 'text-lg font-semibold tabular-nums text-destructive' : 'text-lg font-semibold tabular-nums'}>
                    {formatCount(duplicateResolution.conflictingGroups)}
                  </p>
                  <p className="text-[10px] text-muted-foreground">kelompok berkonflik</p>
                </div>
              </div>
              {duplicateResolution.conflictingGroups > 0 ? (
                <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-relaxed text-destructive">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                  Ada record yang kuncinya sama tetapi isi kolom lainnya berbeda. Gunakan penanda terlebih dahulu; jangan hapus sebelum verifikasi manual.
                </p>
              ) : (
                <p className="mt-2 text-[10px] text-muted-foreground">
                  Nilai pada kolom lainnya juga cocok untuk kelompok yang terdeteksi.
                </p>
              )}
            </div>
          ) : duplicateSelectedIds.length > 0 ? (
            <p className="rounded-md bg-secondary/50 px-3 py-2 text-[11px] text-muted-foreground">
              Tidak ditemukan record duplikat untuk kolom kunci yang dipilih.
            </p>
          ) : (
            <p className="rounded-md bg-secondary/50 px-3 py-2 text-[11px] text-muted-foreground">
              Centang seluruh kolom atau pilih minimal satu kolom kunci untuk memulai pemeriksaan.
            </p>
          )}

          <div className="flex flex-col gap-2 border-t pt-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              Pilihan awal hanya menandai baris dengan kolom “Duplikat?”. Penghapusan memerlukan ceklis persetujuan dan konfirmasi akhir.
            </p>
            <Button
              variant={duplicateMode === 'mark' ? 'outline' : 'destructive'}
              className="shrink-0"
              disabled={!duplicateResolution || (duplicateMode !== 'mark' && !duplicateDeleteAcknowledged)}
              onClick={openDuplicatePlan}
            >
              Tinjau penanganan duplikat
            </Button>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border bg-card">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            <Sparkles className="size-4 text-brand" />
            Rekomendasi perbaikan
          </h2>
          {problems.length > 0 ? <Badge variant="outline">{problems.length} temuan</Badge> : null}
        </div>

        <div className="px-4 py-3">
          {problems.length === 0 ? (
            <p className="flex items-center gap-2 py-1 text-xs text-success">
              <CircleCheck className="size-4 shrink-0" />
              Tidak ditemukan masalah kualitas data yang terdeteksi.
            </p>
          ) : (
            <>
              {autoCount > 0 ? (
                <>
                  <Button className="w-full" onClick={onAutoClean}>
                    <WandSparkles className="size-4" />
                    Terapkan perbaikan aman ({autoCount})
                  </Button>
                  <p className="mt-1.5 text-[11px] text-muted-foreground">
                    Hanya menerapkan normalisasi spasi, konsistensi label, dan penetapan tipe yang disarankan. Nilai kosong dan baris duplikat tidak disentuh.
                  </p>
                </>
              ) : null}

              <div className="mt-1 divide-y">
                {visible.map((problem) => (
                  <PrepProblemRow
                    key={problem.id}
                    problem={problem}
                    onApply={(fix) => onApply(problem, fix)}
                  />
                ))}
              </div>

              {hiddenCount > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-1 h-7 w-full text-[11px] text-muted-foreground"
                  onClick={() => setShowAll(true)}
                >
                  Tampilkan {hiddenCount} temuan lain
                </Button>
              ) : null}
              {showAll && problems.length > MAX_VISIBLE_PROBLEMS ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-1 h-7 w-full text-[11px] text-muted-foreground"
                  onClick={() => setShowAll(false)}
                >
                  Ringkas daftar
                </Button>
              ) : null}
            </>
          )}
        </div>
      </section>

      {quality.duplicateKeys.length > 0 ? (
        <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/5 px-3 py-2.5">
          <Database className="mt-0.5 size-4 shrink-0 text-warning" />
          <div>
            <p className="text-xs font-semibold">Pemeriksaan kunci bisnis</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
              Ada nilai ID transaksi atau record yang berulang. Pengulangan ini tidak otomatis berarti duplikat; periksa aturan unik dan grain tabel sebelum menggabungkan.
            </p>
          </div>
        </div>
      ) : null}

      <Dialog
        open={pendingPlan !== null}
        onOpenChange={(open) => {
          if (!open) setPendingPlan(null)
        }}
      >
        <DialogContent className="max-h-[min(88vh,760px)] overflow-y-auto sm:max-w-2xl">
          <DialogHeader className="pr-7">
            <div className="mb-1 flex items-center gap-2 text-brand">
              <ShieldCheck className="size-4" />
              <span className="text-xs font-semibold">Pemeriksaan sebelum menerapkan</span>
            </div>
            <DialogTitle>{pendingPlan?.title ?? 'Tinjau perubahan'}</DialogTitle>
            <DialogDescription className="leading-relaxed">
              {pendingPlan?.description}
            </DialogDescription>
          </DialogHeader>

          {pendingPlan ? (
            <div className="space-y-3">
              <div className="space-y-2 rounded-lg border px-3 py-3">
                {pendingPlan.details.map((detail, index) => (
                  <div key={index} className="flex items-start gap-2 text-xs leading-relaxed">
                    <CircleCheck className="mt-0.5 size-3.5 shrink-0 text-brand" />
                    <span>{detail}</span>
                  </div>
                ))}
              </div>

              {pendingPlan.applications.some((application) => (application.fix.preview?.length ?? 0) > 0) ? (
                <div className="rounded-lg border">
                  <div className="border-b px-3 py-2 text-xs font-semibold">Contoh nilai sebelum dan sesudah</div>
                  <div className="divide-y">
                    {pendingPlan.applications.flatMap((application) =>
                      (application.fix.preview ?? []).map((sample, index) => ({
                        key: `${application.fix.id}:${index}`,
                        sample,
                      })),
                    ).slice(0, 12).map(({ key, sample }) => (
                      <div key={key} className="grid grid-cols-[minmax(0,1fr)_20px_minmax(0,1fr)] items-center gap-2 px-3 py-2">
                        <div className="min-w-0">
                          <p className="truncate text-[10px] text-muted-foreground">{sample.context ?? 'Sebelum'}</p>
                          <p className="break-words text-xs">{sample.before}</p>
                        </div>
                        <ArrowRight className="size-3.5 text-muted-foreground" />
                        <div className="min-w-0">
                          <p className="text-[10px] text-muted-foreground">Sesudah</p>
                          <p className="break-words text-xs font-medium">{sample.after}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="rounded-lg bg-secondary/60 px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
                Tindakan akan dicatat dalam Riwayat Data Prep. Periksa kembali aturan dan contoh di atas; DASHCRAFT tidak mengubah file sumber asli.
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingPlan(null)}>
              Kembali
            </Button>
            <Button
              variant={pendingPlan?.applications.some((application) => application.fix.confirmation?.variant === 'destructive') ? 'destructive' : 'default'}
              disabled={!pendingPlan || pendingPlan.applications.length === 0}
              onClick={applyPendingPlan}
            >
              {pendingPlan?.applications.some((application) => application.fix.confirmation?.variant === 'destructive')
                ? 'Konfirmasi penghapusan'
                : 'Terapkan pilihan ini'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {auditEntries.length > 0 ? (
        <section className="overflow-hidden rounded-xl border bg-card">
          <div className="flex items-center gap-2 border-b px-4 py-3">
            <Clock3 className="size-4 text-muted-foreground" />
            <h3 className="text-sm font-semibold">Riwayat Data Prep</h3>
            <Badge variant="outline" className="ml-auto">{dataset.prepAudit?.length ?? 0} tindakan</Badge>
          </div>
          <div className="divide-y">
            {auditEntries.map((entry) => (
              <div key={entry.id} className="px-4 py-2.5">
                <p className="text-xs font-medium">{entry.actionLabel}</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{entry.description}</p>
                <p className="mt-1 text-[10px] text-muted-foreground">
                  {formatCount(entry.affectedCount)} terdampak · {new Date(entry.appliedAt).toLocaleString('id-ID')}
                </p>
              </div>
            ))}
          </div>
          <p className="border-t bg-secondary/30 px-4 py-2 text-[10px] text-muted-foreground">
            Catatan tindakan tersimpan bersama dataset. Untuk kembali ke data sumber, impor ulang file asli.
          </p>
        </section>
      ) : null}
    </div>
  )
}
