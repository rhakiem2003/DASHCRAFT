import { Button } from '@/components/ui/button'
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
      <div className="mt-1.5">
        {problem.fixes.length === 1 ? (
          <Button
            variant="outline"
            size="sm"
            className="h-7 w-full justify-start text-[11px] font-normal"
            title={problem.fixes[0].description}
            onClick={() => onApply(problem.fixes[0])}
          >
            {problem.fixes[0].label}
          </Button>
        ) : (
          <Select
            onValueChange={(fixId) => {
              const fix = problem.fixes.find((item) => item.id === fixId)
              if (fix) onApply(fix)
            }}
          >
            <SelectTrigger
              className="h-7 w-full text-[11px]"
              aria-label={`Perbaikan untuk ${problem.title}`}
            >
              <SelectValue placeholder={`Disarankan: ${recommended?.label ?? 'Pilih perbaikan'}`} />
            </SelectTrigger>
            <SelectContent>
              {problem.fixes.map((fix) => (
                <SelectItem key={fix.id} value={fix.id} className="text-xs">
                  {fix.label}
                  {fix.recommended ? ' · disarankan' : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
    </div>
  )
}