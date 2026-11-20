import { useState } from 'react'
import { ChevronLeft, ChevronRight, TriangleAlert } from 'lucide-react'
import type { ColumnType, DatasetColumn } from '@/domain/dataset.types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { formatCellValue } from '@/lib/formatters'
import type { PrepFix, PrepProblem } from '@/services/data-prep.service'
import { PrepProblemRow } from './PrepProblemRow'
import { TypeBadge } from './TypeBadge'

const TYPE_OPTIONS: Array<{ value: ColumnType; label: string }> = [
  { value: 'text', label: 'Teks' },
  { value: 'number', label: 'Angka' },
  { value: 'date', label: 'Tanggal' },
  { value: 'boolean', label: 'Boolean' },
  { value: 'unknown', label: 'Tidak pasti' },
]

function initialColumnId(columns: DatasetColumn[], problems: PrepProblem[]): string {
  const priorityColumn = problems.find((problem) => problem.columnId)?.columnId
  return priorityColumn ?? columns[0]?.id ?? ''
}

function ColumnProfileCard({
  column,
  problems,
  onTypeChange,
  onDisplayNameChange,
  onApplyFix,
}: {
  column: DatasetColumn
  problems: PrepProblem[]
  onTypeChange: (columnId: string, type: ColumnType) => void
  onDisplayNameChange: (columnId: string, displayName: string) => void
  onApplyFix: (problem: PrepProblem, fix: PrepFix) => void
}) {
  const [draftName, setDraftName] = useState(column.displayName)

  function commitName() {
    if (draftName.trim() && draftName.trim() !== column.displayName) {
      onDisplayNameChange(column.id, draftName)
    } else {
      setDraftName(column.displayName)
    }
  }

  return (
    <div className="px-4 py-4">
      <div className="flex items-start gap-2">
        <Input
          value={draftName}
          onChange={(event) => setDraftName(event.target.value)}
          onBlur={commitName}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.currentTarget.blur()
            if (event.key === 'Escape') setDraftName(column.displayName)
          }}
          aria-label={`Nama tampilan kolom ${column.displayName}`}
          className="h-8 flex-1 text-sm font-medium"
        />
        <Select
          value={column.type}
          onValueChange={(value) => onTypeChange(column.id, value as ColumnType)}
        >
          <SelectTrigger className="h-8 w-[124px] text-xs" aria-label="Tipe data kolom">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TYPE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {column.originalName && column.originalName !== column.displayName ? (
        <p className="mt-1.5 text-[11px] text-muted-foreground">
          Header asli: “{column.originalName}”
        </p>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
        <TypeBadge type={column.type} />
        <span>{column.nullCount} kosong</span>
        <span aria-hidden>·</span>
        <span>{column.distinctCount} nilai unik</span>
        <span aria-hidden>·</span>
        <span>keyakinan {Math.round(column.inferenceConfidence * 100)}%</span>
      </div>

      {column.sampleValues.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {column.sampleValues.slice(0, 4).map((value, index) => (
            <span
              key={index}
              className="max-w-[140px] truncate rounded border bg-secondary/60 px-1.5 py-0.5 text-[11px] text-muted-foreground"
              title={formatCellValue(value, column.type)}
            >
              {formatCellValue(value, column.type)}
            </span>
          ))}
        </div>
      ) : null}

      {column.typeMismatchCount > 0 ? (
        <p className="mt-2 flex items-start gap-1.5 text-[11px] text-warning">
          <TriangleAlert className="mt-px size-3 shrink-0" />
          {column.typeMismatchCount} nilai tidak cocok dengan tipe ini dan ditandai, bukan dihapus.
        </p>
      ) : null}

      {problems.length > 0 ? (
        <div className="mt-3 rounded-lg border border-warning/30 bg-warning/5 px-3">
          <p className="pt-2 text-[11px] font-semibold text-warning">
            Perlu diperbaiki pada kolom ini
          </p>
          <div className="divide-y divide-warning/20">
            {problems.map((problem) => (
              <PrepProblemRow
                key={problem.id}
                problem={problem}
                onApply={(fix) => onApplyFix(problem, fix)}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}

export function ColumnProfilePanel({
  columns,
  problems,
  onTypeChange,
  onDisplayNameChange,
  onApplyFix,
}: {
  columns: DatasetColumn[]
  problems: PrepProblem[]
  onTypeChange: (columnId: string, type: ColumnType) => void
  onDisplayNameChange: (columnId: string, displayName: string) => void
  onApplyFix: (problem: PrepProblem, fix: PrepFix) => void
}) {
  const [selectedId, setSelectedId] = useState(() => initialColumnId(columns, problems))
  const selectedIndex = Math.max(0, columns.findIndex((column) => column.id === selectedId))
  const column = columns[selectedIndex]
  if (!column) return null

  const columnProblems = problems.filter((problem) => problem.columnId === column.id)
  const problemCountByColumn = new Map<string, number>()
  for (const problem of problems) {
    if (!problem.columnId) continue
    problemCountByColumn.set(
      problem.columnId,
      (problemCountByColumn.get(problem.columnId) ?? 0) + 1,
    )
  }

  function step(direction: -1 | 1) {
    const next = (selectedIndex + direction + columns.length) % columns.length
    setSelectedId(columns[next].id)
  }

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="border-b px-4 py-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Profil kolom</h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            {selectedIndex + 1} / {columns.length}
          </span>
        </div>
        <div className="mt-2 flex items-center gap-1.5">
          <Button
            variant="outline"
            size="icon"
            className="size-8 shrink-0"
            aria-label="Kolom sebelumnya"
            onClick={() => step(-1)}
            disabled={columns.length < 2}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Select value={column.id} onValueChange={setSelectedId}>
            <SelectTrigger className="h-8 min-w-0 flex-1 text-xs" aria-label="Pilih kolom">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {columns.map((item) => {
                const count = problemCountByColumn.get(item.id) ?? 0
                return (
                  <SelectItem key={item.id} value={item.id} className="text-xs">
                    {item.displayName}
                    {count > 0 ? ` · ${count} masalah` : ''}
                  </SelectItem>
                )
              })}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="icon"
            className="size-8 shrink-0"
            aria-label="Kolom berikutnya"
            onClick={() => step(1)}
            disabled={columns.length < 2}
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>

      <ColumnProfileCard
        key={column.id}
        column={column}
        problems={columnProblems}
        onTypeChange={onTypeChange}
        onDisplayNameChange={onDisplayNameChange}
        onApplyFix={onApplyFix}
      />
    </div>
  )
}