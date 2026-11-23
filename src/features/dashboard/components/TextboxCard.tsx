import { useState } from 'react'
import { AlignCenter, AlignLeft, AlignRight, Type, Trash2, Pencil, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { TextboxWidgetConfig } from '@/domain/dashboard.types'

interface TextboxCardProps {
  widget: TextboxWidgetConfig
  selected?: boolean
  isEditing?: boolean
  onSelect?: () => void
  onUpdate?: (updated: Partial<TextboxWidgetConfig>) => void
  onDelete?: () => void
}

export function TextboxCard({
  widget,
  selected = false,
  isEditing = false,
  onSelect,
  onUpdate,
  onDelete,
}: TextboxCardProps) {
  const [editingContent, setEditingContent] = useState(false)
  const [titleDraft, setTitleDraft] = useState(widget.title || '')
  const [contentDraft, setContentDraft] = useState(widget.content || '')

  const align = widget.textAlign || 'left'
  const fontSize = widget.fontSize || 'base'

  const fontSizeClasses = {
    sm: 'text-xs',
    base: 'text-sm',
    lg: 'text-base font-semibold',
    xl: 'text-lg font-bold',
    '2xl': 'text-xl font-bold tracking-tight',
  }

  function handleSave() {
    onUpdate?.({
      title: titleDraft.trim(),
      content: contentDraft.trim(),
    })
    setEditingContent(false)
  }

  return (
    <div
      onClick={onSelect}
      className={cn(
        'group relative flex flex-col justify-between rounded-xl border bg-card p-4 shadow-sm transition-all',
        selected && 'ring-2 ring-brand',
        isEditing && 'border-dashed border-brand/60'
      )}
    >
      {/* Edit Overlay Header */}
      {isEditing ? (
        <div className="mb-2 flex items-center justify-between border-b pb-2">
          <div className="flex items-center gap-1">
            <Type className="size-3.5 text-muted-foreground" />
            <span className="text-[11px] font-medium text-muted-foreground">Catatan / Teks</span>
          </div>

          <div className="flex items-center gap-1">
            {/* Alignments */}
            <Button
              size="icon-xs"
              variant={align === 'left' ? 'secondary' : 'ghost'}
              onClick={() => onUpdate?.({ textAlign: 'left' })}
              title="Rata kiri"
            >
              <AlignLeft className="size-3" />
            </Button>
            <Button
              size="icon-xs"
              variant={align === 'center' ? 'secondary' : 'ghost'}
              onClick={() => onUpdate?.({ textAlign: 'center' })}
              title="Rata tengah"
            >
              <AlignCenter className="size-3" />
            </Button>
            <Button
              size="icon-xs"
              variant={align === 'right' ? 'secondary' : 'ghost'}
              onClick={() => onUpdate?.({ textAlign: 'right' })}
              title="Rata kanan"
            >
              <AlignRight className="size-3" />
            </Button>

            {/* Font size */}
            <select
              value={fontSize}
              onChange={(e) => onUpdate?.({ fontSize: e.target.value as any })}
              className="h-6 rounded border bg-background px-1 text-[10px]"
            >
              <option value="sm">Kecil</option>
              <option value="base">Normal</option>
              <option value="lg">Sedang</option>
              <option value="xl">Besar</option>
              <option value="2xl">Judul</option>
            </select>

            <Button
              size="icon-xs"
              variant="ghost"
              onClick={() => {
                setTitleDraft(widget.title)
                setContentDraft(widget.content)
                setEditingContent((prev) => !prev)
              }}
              title="Edit Teks"
            >
              {editingContent ? <Check className="size-3 text-brand" /> : <Pencil className="size-3" />}
            </Button>

            {onDelete && (
              <Button size="icon-xs" variant="ghost" className="text-destructive" onClick={onDelete} title="Hapus">
                <Trash2 className="size-3" />
              </Button>
            )}
          </div>
        </div>
      ) : null}

      {/* Content View or Edit Mode */}
      {editingContent ? (
        <div className="space-y-2">
          <input
            value={titleDraft}
            onChange={(e) => setTitleDraft(e.target.value)}
            placeholder="Judul Catatan / Sub-header"
            className="w-full rounded border px-2 py-1 text-xs font-semibold"
          />
          <textarea
            value={contentDraft}
            onChange={(e) => setContentDraft(e.target.value)}
            placeholder="Tulis deskripsi, catatan bisnis, atau keterangan di sini..."
            rows={3}
            className="w-full rounded border px-2 py-1 text-xs"
          />
          <Button size="xs" onClick={handleSave} className="w-full">
            Simpan Perubahan
          </Button>
        </div>
      ) : (
        <div className={cn('space-y-1', align === 'center' && 'text-center', align === 'right' && 'text-right')}>
          {widget.title ? (
            <h4 className={cn('font-semibold text-foreground', fontSizeClasses[fontSize])}>
              {widget.title}
            </h4>
          ) : null}
          <p className="whitespace-pre-wrap text-xs text-muted-foreground">
            {widget.content || 'Klik edit untuk menambahkan catatan atau judul.'}
          </p>
        </div>
      )}
    </div>
  )
}
