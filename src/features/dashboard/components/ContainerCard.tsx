import { useState, memo } from 'react'
import { Pencil, Trash2, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { ContainerWidgetConfig } from '@/domain/dashboard.types'

interface ContainerCardProps {
  widget: ContainerWidgetConfig
  selected?: boolean
  isEditing?: boolean
  onSelect?: () => void
  onUpdate?: (updated: Partial<ContainerWidgetConfig>) => void
  onDelete?: () => void
}

export const ContainerCard = memo(function ContainerCard({
  widget,
  selected = false,
  isEditing = false,
  onSelect,
  onUpdate,
  onDelete,
}: ContainerCardProps) {
  const [editingLabel, setEditingLabel] = useState(false)
  const [labelDraft, setLabelDraft] = useState(widget.label || widget.title || '')

  const borderStyle = widget.borderStyle || 'subtle'

  const borderClasses = {
    solid: 'border-2 border-border',
    dashed: 'border-2 border-dashed border-border/80',
    subtle: 'border border-border/50 bg-secondary/20',
  }

  function handleSave() {
    onUpdate?.({
      title: labelDraft.trim(),
      label: labelDraft.trim(),
    })
    setEditingLabel(false)
  }

  const hasCustomLabel = Boolean(widget.label || widget.title || editingLabel)

  return (
    <div
      onClick={onSelect}
      className={cn(
        'group relative flex h-full min-h-[60px] w-full flex-col justify-between rounded-xl p-2.5',
        borderClasses[borderStyle],
        selected && 'ring-2 ring-brand',
        isEditing && 'ring-1 ring-brand/40'
      )}
      style={widget.bgColor ? { backgroundColor: widget.bgColor } : undefined}
    >
      {(hasCustomLabel || isEditing) && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {editingLabel ? (
              <input
                autoFocus
                value={labelDraft}
                onChange={(e) => setLabelDraft(e.target.value)}
                placeholder="Label wadah..."
                className="h-6 w-full rounded border bg-background px-1.5 text-xs font-semibold"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSave()
                }}
              />
            ) : (widget.label || widget.title) ? (
              <span className="truncate text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {widget.label || widget.title}
              </span>
            ) : null}
          </div>

          {isEditing ? (
            <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100">
              <select
                value={borderStyle}
                onChange={(e) => onUpdate?.({ borderStyle: e.target.value as any })}
                className="h-6 rounded border bg-background px-1 text-[10px]"
              >
                <option value="subtle">Soft Panel</option>
                <option value="solid">Garis Solid</option>
                <option value="dashed">Garis Putus</option>
              </select>

              <Button
                size="icon-xs"
                variant="ghost"
                onClick={() => {
                  if (editingLabel) handleSave()
                  else setEditingLabel(true)
                }}
                title="Edit Label"
              >
                {editingLabel ? <Check className="size-3 text-brand" /> : <Pencil className="size-3" />}
              </Button>

              {onDelete && (
                <Button size="icon-xs" variant="ghost" className="text-destructive" onClick={onDelete} title="Hapus">
                  <Trash2 className="size-3" />
                </Button>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
})
