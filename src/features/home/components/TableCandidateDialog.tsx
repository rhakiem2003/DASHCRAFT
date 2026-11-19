import { useMemo, useState } from 'react'
import { ChevronDown, FileSpreadsheet, FileText, Image as ImageIcon, PencilLine, Table2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import type { TableCandidate } from '@/services/table-extraction.service'

const SOURCE_ICON = {
  spreadsheet: FileSpreadsheet,
  json: FileText,
  pdf: FileText,
  image: ImageIcon,
}

const SOURCE_LABEL = {
  spreadsheet: 'Spreadsheet',
  json: 'JSON',
  pdf: 'PDF',
  image: 'Gambar',
}

const PREVIEW_ROWS = 5

function cellText(value: unknown): string {
  if (value === null || value === undefined || String(value).trim() === '') return '—'
  return value instanceof Date ? value.toLocaleDateString('id-ID') : String(value)
}

export function TableCandidateDialog({
  open,
  fileName,
  candidates,
  onOpenChange,
  onConfirm,
}: {
  open: boolean
  fileName: string
  candidates: TableCandidate[]
  onOpenChange: (open: boolean) => void
  onConfirm: (candidate: TableCandidate, columns: string[]) => void
}) {
  const best = useMemo(
    () => [...candidates].sort((a, b) => b.confidence - a.confidence)[0],
    [candidates],
  )
  const [selectedId, setSelectedId] = useState(() => best?.id ?? '')
  const selected = candidates.find((candidate) => candidate.id === selectedId) ?? best
  const [columns, setColumns] = useState<string[]>(() => selected?.columns ?? [])
  const [renaming, setRenaming] = useState(false)

  function selectCandidate(id: string) {
    setSelectedId(id)
    setColumns(candidates.find((candidate) => candidate.id === id)?.columns ?? [])
    setRenaming(false)
  }

  if (!selected) return null

  const Icon = SOURCE_ICON[selected.source]
  const previewRows = selected.rows.slice(0, PREVIEW_ROWS)
  const canConfirm = columns.length > 0 && columns.every((column) => column.trim().length > 0)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Pilih tabel dari file Anda</DialogTitle>
          <DialogDescription>
            Tabel terbaik dari <span className="font-medium text-foreground">{fileName}</span> sudah dipilih.
            Periksa sekilas, lalu lanjut — tanpa perlu mengedit apa pun.
          </DialogDescription>
        </DialogHeader>

        {candidates.length > 1 ? (
          <Select value={selected.id} onValueChange={selectCandidate}>
            <SelectTrigger className="w-full" aria-label="Pilih tabel yang terdeteksi">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[...candidates]
                .sort((a, b) => b.confidence - a.confidence)
                .map((candidate) => (
                  <SelectItem key={candidate.id} value={candidate.id}>
                    {candidate.title} · {candidate.rows.length} baris · {Math.round(candidate.confidence * 100)}%
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        ) : null}

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 font-medium text-brand">
            <Icon className="size-3.5" />
            {SOURCE_LABEL[selected.source]}
            {selected.page ? ` · hal. ${selected.page}` : ''}
          </span>
          <span className="rounded-full bg-secondary px-2.5 py-1 font-medium text-secondary-foreground">
            {selected.rows.length.toLocaleString('id-ID')} baris
          </span>
          <span className="rounded-full bg-secondary px-2.5 py-1 font-medium text-secondary-foreground">
            {selected.columns.length} kolom
          </span>
          <span className="rounded-full bg-secondary px-2.5 py-1 font-medium text-secondary-foreground">
            keyakinan {Math.round(selected.confidence * 100)}%
          </span>
        </div>

        <section aria-label="Pratinjau tabel" className="min-w-0">
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-secondary/70">
                <tr>
                  {columns.map((column, index) => (
                    <th key={index} className="max-w-40 truncate border-b px-2.5 py-2 font-semibold" title={column}>
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {previewRows.map((row, rowIndex) => (
                  <tr key={rowIndex} className="odd:bg-background even:bg-secondary/30">
                    {columns.map((_, columnIndex) => {
                      const value = cellText(row[columnIndex])
                      return (
                        <td
                          key={columnIndex}
                          className={cn('max-w-40 truncate border-b px-2.5 py-1.5', value === '—' && 'text-muted-foreground/60')}
                          title={value}
                        >
                          {value}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-1.5 flex items-center gap-1.5 text-xs text-muted-foreground">
            <Table2 className="size-3.5" />
            Menampilkan {previewRows.length} dari {selected.rows.length.toLocaleString('id-ID')} baris — semua baris tetap diimpor.
          </p>
        </section>

        {selected.warnings && selected.warnings.length > 0 ? (
          <p className="rounded-lg border border-warning/20 bg-warning-soft px-3 py-2 text-xs leading-relaxed text-muted-foreground">
            {selected.warnings[0]}
            {selected.warnings.length > 1 ? ` (+${selected.warnings.length - 1} catatan lain)` : ''}
          </p>
        ) : null}

        <div>
          <button
            type="button"
            onClick={() => setRenaming((value) => !value)}
            aria-expanded={renaming}
            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <PencilLine className="size-3.5" />
            Ubah nama kolom (opsional)
            <ChevronDown className={cn('size-3.5 transition-transform', renaming && 'rotate-180')} />
          </button>
          {renaming ? (
            <div className="mt-2 grid max-h-44 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
              {columns.map((column, index) => (
                <label key={index} className="text-xs text-muted-foreground">
                  Kolom {index + 1}
                  <Input
                    value={column}
                    onChange={(event) => setColumns((current) => current.map((value, i) => (i === index ? event.target.value : value)))}
                    className="mt-1 h-8"
                    aria-label={`Nama kolom ${index + 1}`}
                  />
                </label>
              ))}
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Batal</Button>
          <Button disabled={!canConfirm} onClick={() => onConfirm(selected, columns.map((column) => column.trim()))}>
            Gunakan tabel ini
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
