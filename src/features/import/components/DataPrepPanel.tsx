import { useState } from 'react'
import { CircleCheck, Sparkles, WandSparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { PrepFix, PrepProblem } from '@/services/data-prep.service'
import { PrepProblemRow } from './PrepProblemRow'

const MAX_VISIBLE_PROBLEMS = 4

export function DataPrepPanel({
  problems,
  onAutoClean,
  onApply,
}: {
  problems: PrepProblem[]
  onAutoClean: () => void
  onApply: (problem: PrepProblem, fix: PrepFix) => void
}) {
  const [showAll, setShowAll] = useState(false)
  const autoCount = problems.filter((problem) =>
    problem.fixes.some((fix) => fix.recommended),
  ).length
  const visible = showAll ? problems : problems.slice(0, MAX_VISIBLE_PROBLEMS)
  const hiddenCount = problems.length - visible.length

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center justify-between border-b px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="size-4 text-brand" />
          Persiapan data
        </h2>
        {problems.length > 0 ? (
          <Badge variant="outline">{problems.length} masalah</Badge>
        ) : null}
      </div>

      <div className="px-4 py-3">
        {problems.length === 0 ? (
          <p className="flex items-center gap-2 py-1 text-xs text-success">
            <CircleCheck className="size-4 shrink-0" />
            Data sudah rapi — tidak ada yang perlu diperbaiki.
          </p>
        ) : (
          <>
            {autoCount > 0 ? (
              <>
                <Button className="w-full" onClick={onAutoClean}>
                  <WandSparkles className="size-4" />
                  Bersihkan otomatis ({autoCount})
                </Button>
                <p className="mt-1.5 text-[11px] text-muted-foreground">
                  Menerapkan perbaikan yang disarankan untuk {autoCount} masalah. Baris
                  kosong tidak dihapus otomatis.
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
                Tampilkan {hiddenCount} masalah lain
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
    </div>
  )
}