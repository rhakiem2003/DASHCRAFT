import type { DatasetColumn } from '@/domain/dataset.types'
import type { DashboardWidget } from '@/domain/dashboard.types'
import { Code2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ChartAdvisorPanel } from './editor/ChartAdvisorPanel'
import { CardStyleFields } from './editor/CardStyleFields'
import { ChartEditorFields } from './editor/ChartEditorFields'
import { EditorField } from './editor/EditorField'
import { KpiEditorFields } from './editor/KpiEditorFields'
import { WidgetProblems } from './editor/WidgetProblems'

export function WidgetEditorPanel({
  widget,
  columns,
  rowCount,
  onChange,
  onClose,
  onOpenCode,
}: {
  widget: DashboardWidget
  columns: DatasetColumn[]
  rowCount: number
  onChange: (widget: DashboardWidget) => void
  onClose: () => void
  onOpenCode?: () => void
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-h-[90dvh] w-full overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{widget.kind === 'kpi' ? 'Edit KPI' : widget.kind === 'chart' ? 'Edit grafik' : widget.kind === 'textbox' ? 'Edit teks' : 'Edit container'}</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 pb-2">
          <EditorField label="Judul">
            <Input value={widget.title} onChange={(event) => onChange({ ...widget, title: event.target.value })} placeholder="Judul visual" />
          </EditorField>

          <CardStyleFields widget={widget} onChange={onChange} />

          {widget.kind === 'kpi' ? (
            <KpiEditorFields widget={widget} columns={columns} onChange={onChange} />
          ) : widget.kind === 'chart' ? (
            <>
              <ChartAdvisorPanel widget={widget} columns={columns} rowCount={rowCount} onChange={onChange} />
              <ChartEditorFields widget={widget} columns={columns} onChange={onChange} />
              <WidgetProblems widget={widget} columns={columns} />
            </>
          ) : widget.kind === 'textbox' ? (
            <>
              <EditorField label="Isi teks"><textarea className="w-full rounded-md border bg-background p-2 text-sm" rows={5} value={widget.content} onChange={(event) => onChange({ ...widget, content: event.target.value })} /></EditorField>
              <EditorField label="Ukuran teks"><select className="w-full rounded-md border bg-background p-2 text-sm" value={widget.fontSize ?? 'base'} onChange={(event) => onChange({ ...widget, fontSize: event.target.value as typeof widget.fontSize })}><option value="sm">Kecil</option><option value="base">Normal</option><option value="lg">Sedang</option><option value="xl">Besar</option><option value="2xl">Judul</option></select></EditorField>
            </>
          ) : (
            <EditorField label="Label container"><Input value={widget.label ?? ''} onChange={(event) => onChange({ ...widget, label: event.target.value, title: event.target.value })} placeholder="Label container" /></EditorField>
          )}

          {onOpenCode ? (
            <div className="space-y-1.5">
              <Button variant="outline" size="sm" className="w-full" onClick={onOpenCode}>
                <Code2 className="size-4" />
                Kode widget untuk AI
              </Button>
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Salin konfigurasi widget sebagai JSON, minta AI meredesainnya, lalu tempel kembali untuk menerapkan.
              </p>
            </div>
          ) : null}

          {widget.description ? (
            <div className="rounded-lg border bg-secondary/40 p-3">
              <p className="text-[11px] font-medium text-muted-foreground">Alasan rekomendasi</p>
              <p className="mt-1 text-xs leading-relaxed text-foreground">{widget.description}</p>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  )
}
