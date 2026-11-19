import { RotateCcw } from 'lucide-react'
import type { BentoPresetId } from '@/domain/dashboard.types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { BENTO_PRESET_OPTIONS } from '@/services/bento.service'

interface BentoToolbarProps {
  mode: 'flow' | 'bento'
  preset: BentoPresetId
  onPresetChange: (preset: BentoPresetId) => void
  onReset: () => void
}

export function BentoToolbar({
  mode,
  preset,
  onPresetChange,
  onReset,
}: BentoToolbarProps) {
  if (mode !== 'bento') return null

  return (
    <div
      className="bento-toolbar flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-border/60 px-4 py-1.5"
      data-export-exclude
    >
      <span className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground max-sm:hidden">Preset</span>
      <div className="flex flex-wrap items-center gap-1 max-sm:order-last max-sm:basis-full" role="group" aria-label="Preset layout bento">
        {BENTO_PRESET_OPTIONS.map((option) => (
          <button
            key={option.id}
            type="button"
            title={option.hint}
            aria-pressed={preset === option.id}
            onClick={() => onPresetChange(option.id)}
            className={cn(
              'rounded border px-2 py-0.5 text-[11px] font-medium transition-colors',
              preset === option.id
                ? 'border-brand/50 bg-brand-soft text-brand'
                : 'border-transparent bg-secondary/40 text-muted-foreground hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        ))}
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        <Button variant="ghost" size="sm" onClick={onReset} className="h-7 px-2 text-[11px]">
          <RotateCcw className="size-3" />
          Reset
        </Button>
      </div>
    </div>
  )
}