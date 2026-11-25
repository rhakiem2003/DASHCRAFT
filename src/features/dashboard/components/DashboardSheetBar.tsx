import { useState } from 'react'
import { Pencil, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface DashboardSheet {
  id: string
  name: string
  createdAt: string
}

export function DashboardSheetBar({
  tabs,
  activeId,
  onSelect,
  onRename,
  onCreate,
  onDelete,
}: {
  tabs: DashboardSheet[]
  activeId: string
  onSelect: (id: string) => void
  onRename: (id: string, name: string) => void
  onCreate: () => void
  onDelete: (id: string) => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')

  function startRename(tab: DashboardSheet) {
    setEditingId(tab.id)
    setDraft(tab.name)
  }

  function commitRename() {
    const value = draft.trim()
    if (editingId && value) onRename(editingId, value)
    setEditingId(null)
  }

  return (
    <nav className="dashboard-sheetbar" aria-label="Tab dashboard" data-export-exclude>
      <div className="dashboard-sheetbar-tabs" role="tablist" aria-label="Daftar dashboard">
        {tabs.map((tab, index) => (
          <div key={tab.id} className={cn('dashboard-sheetbar-tab', tab.id === activeId && 'dashboard-sheetbar-tab-active')}>
            {editingId === tab.id ? (
              <input
                autoFocus
                value={draft}
                aria-label="Nama dashboard"
                onChange={(event) => setDraft(event.target.value)}
                onBlur={commitRename}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') commitRename()
                  if (event.key === 'Escape') setEditingId(null)
                }}
                className="h-7 w-36 rounded-md border border-brand/40 bg-card px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              />
            ) : (
              <button
                type="button"
                role="tab"
                aria-selected={tab.id === activeId}
                onClick={() => onSelect(tab.id)}
                onDoubleClick={() => startRename(tab)}
                title={tab.name + ' · klik dua kali untuk mengganti nama'}
                className="flex min-w-0 items-center gap-2 px-3 py-2 text-xs font-medium"
              >
                <span className="text-[10px] text-muted-foreground">{index + 1}</span>
                <span className="max-w-40 truncate">{tab.name}</span>
              </button>
            )}
            {tab.id === activeId && editingId !== tab.id ? (
              <Button size="icon-xs" variant="ghost" onClick={() => startRename(tab)} title="Ganti nama dashboard" aria-label="Ganti nama dashboard">
                <Pencil className="size-3" />
              </Button>
            ) : null}
            {tabs.length > 1 && editingId !== tab.id ? (
              <Button
                size="icon-xs"
                variant="ghost"
                className="dashboard-sheetbar-delete"
                onClick={() => onDelete(tab.id)}
                title={`Hapus ${tab.name}`}
                aria-label={`Hapus dashboard ${tab.name}`}
              >
                <X className="size-3" />
              </Button>
            ) : null}
          </div>
        ))}
      </div>
      <Button size="sm" variant="ghost" className="dashboard-sheetbar-add" onClick={onCreate}>
        <Plus className="size-3.5" />
        Dashboard baru
      </Button>
    </nav>
  )
}
