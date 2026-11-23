import { useState } from 'react'
import { AlertTriangle, ArrowRight, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { PrepFix, PrepProblem } from '@/services/data-prep.service'
import { recommendedFix } from '@/services/data-prep.service'

export function PrepProblemRow({
  problem,
  onApply,
}: {
  problem: PrepProblem
  onApply: (fix: PrepFix) => void
}) {
  const recommended = recommendedFix(problem)
  const [pendingFix, setPendingFix] = useState<PrepFix | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)

  function chooseFix(fix: PrepFix) {
    if (fix.confirmation) {
      setPendingFix(fix)
      setConfirmOpen(true)
      return
    }
    onApply(fix)
  }

  function confirmFix() {
    if (!pendingFix) return
    onApply(pendingFix)
    setConfirmOpen(false)
    setPendingFix(null)
  }

  return (
    <div className="py-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <p className="min-w-0 truncate text-xs font-medium" title={problem.description}>
          {problem.title}
        </p>
        <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
          {problem.affectedCount} terdampak
        </span>
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
        {problem.description}
      </p>

      {problem.fixes.length === 0 ? (
        <div className="mt-2 flex items-start gap-2 rounded-md bg-warning/10 px-2.5 py-2 text-[11px] text-muted-foreground">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warning" />
          Perlu pemeriksaan aturan bisnis. DASHCRAFT tidak akan menghapus atau menggabungkan record secara otomatis.
        </div>
      ) : problem.fixes.length === 1 ? (
        <Button
          variant="outline"
          size="sm"
          className="mt-2 h-8 w-full justify-start text-[11px] font-medium"
          title={problem.fixes[0].description}
          onClick={() => chooseFix(problem.fixes[0])}
        >
          {problem.fixes[0].confirmation ? 'Tinjau tindakan' : problem.fixes[0].label}
        </Button>
      ) : (
        <Select onValueChange={(fixId) => {
          const fix = problem.fixes.find((item) => item.id === fixId)
          if (fix) chooseFix(fix)
        }}>
          <SelectTrigger
            className="mt-2 h-8 w-full text-[11px]"
            aria-label={`Penanganan untuk ${problem.title}`}
          >
            <SelectValue placeholder={recommended
              ? `Disarankan: ${recommended.label}`
              : 'Pilih tindakan (tidak diterapkan otomatis)'}
            />
          </SelectTrigger>
          <SelectContent>
            {problem.fixes.map((fix) => (
              <SelectItem key={fix.id} value={fix.id} className="text-xs">
                {fix.label}
                {fix.recommended ? ' · disarankan' : ' · tinjau dahulu'}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      <Dialog open={confirmOpen} onOpenChange={(open) => {
        setConfirmOpen(open)
        if (!open) setPendingFix(null)
      }}>
        <DialogContent className="max-h-[min(85vh,720px)] overflow-y-auto sm:max-w-lg">
          <DialogHeader className="pr-7">
            <div className={pendingFix?.confirmation?.variant === 'destructive'
              ? 'mb-1 flex items-center gap-2 text-destructive'
              : 'mb-1 flex items-center gap-2 text-brand'
            }>
              {pendingFix?.confirmation?.variant === 'destructive'
                ? <AlertTriangle className="size-4" />
                : <CheckCircle2 className="size-4" />
              }
              <span className="text-xs font-semibold">Tinjau perubahan data</span>
            </div>
            <DialogTitle className="text-lg tracking-tight">
              {pendingFix?.confirmation?.title ?? 'Konfirmasi perubahan'}
            </DialogTitle>
            <DialogDescription className="leading-relaxed">
              {pendingFix?.confirmation?.message ?? pendingFix?.description}
            </DialogDescription>
          </DialogHeader>

          {pendingFix?.preview && pendingFix.preview.length > 0 ? (
            <div className="rounded-lg border">
              <div className="border-b px-3 py-2 text-xs font-semibold">Contoh dampak sebelum dan sesudah</div>
              <div className="divide-y">
                {pendingFix.preview.map((sample, index) => (
                  <div key={index} className="grid grid-cols-[minmax(0,1fr)_20px_minmax(0,1fr)] items-center gap-2 px-3 py-2">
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
            Perubahan akan diterapkan pada dataset yang sedang digunakan dan dicatat dalam riwayat Data Prep. Untuk keamanan, periksa dampaknya sebelum melanjutkan.
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setConfirmOpen(false)
              setPendingFix(null)
            }}>
              Batal
            </Button>
            <Button
              variant={pendingFix?.confirmation?.variant === 'destructive' ? 'destructive' : 'default'}
              onClick={confirmFix}
              disabled={!pendingFix}
            >
              {pendingFix?.confirmation?.confirmLabel ?? 'Terapkan'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
