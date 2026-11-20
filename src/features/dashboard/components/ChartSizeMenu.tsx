import { Check, Scaling } from 'lucide-react'
import type { ChartLayoutSize } from '@/domain/dashboard.types'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

export const CHART_SIZE_OPTIONS: Array<{
  value: ChartLayoutSize
  label: string
  span: number
  hint: string
}> = [
  { value: 'small', label: 'Kecil', span: 4, hint: '⅓ lebar · ringkas' },
  { value: 'medium', label: 'Sedang', span: 6, hint: '½ lebar' },
  { value: 'large', label: 'Besar', span: 8, hint: '⅔ lebar' },
  { value: 'wide', label: 'Penuh', span: 12, hint: 'Lebar penuh' },
  { value: 'tall', label: 'Tinggi', span: 4, hint: '⅓ lebar · ekstra tinggi' },
]

function SpanGlyph({ span, active }: { span: number; active: boolean }) {
  return (
    <span className="flex w-14 shrink-0 items-center gap-px" aria-hidden="true">
      {Array.from({ length: 12 }, (_, index) => (
        <span
          key={index}
          className={cn(
            'h-2 min-w-0 flex-1 rounded-[1px]',
            index < span
              ? active ? 'bg-brand' : 'bg-brand/50'
              : 'bg-border',
          )}
        />
      ))}
    </span>
  )
}

export function ChartSizeMenu({
  value,
  onChange,
}: {
  value: ChartLayoutSize
  onChange: (size: ChartLayoutSize) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Ukuran kartu grafik"
          title="Ukuran kartu"
          data-export-exclude
          onClick={(event) => event.stopPropagation()}
        >
          <Scaling className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56" onClick={(event) => event.stopPropagation()}>
        <DropdownMenuLabel>Ukuran kartu</DropdownMenuLabel>
        {CHART_SIZE_OPTIONS.map((option) => {
          const active = value === option.value
          return (
            <DropdownMenuItem key={option.value} onSelect={() => onChange(option.value)} className="gap-2">
              <SpanGlyph span={option.span} active={active} />
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-medium">{option.label}</span>
                <span className="block text-[10px] text-muted-foreground">{option.hint}</span>
              </span>
              {active ? <Check className="size-3.5 shrink-0 text-brand" /> : null}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}