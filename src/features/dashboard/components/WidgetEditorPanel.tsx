import type { DatasetColumn } from '@/domain/dataset.types'
import type { DashboardWidget } from '@/domain/dashboard.types'
import { Code2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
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
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{widget.kind === 'kpi' ? 'Edit KPI' : 'Edit grafik'}</SheetTitle>
          <SheetDescription>Perubahan langsung diterapkan ke dashboard.</SheetDescription>
        </SheetHeader>

        <div className="space-y-4 px-4 pb-8">
          <EditorField label="Judul">
            <Input
              value={widget.title}
              onChange={(event) => onChange({ ...widget, title: event.target.value })}
              placeholder="Judul visual"
            />
          </EditorField>

          <CardStyleFields widget={widget} onChange={onChange} />

          {widget.kind === 'kpi' ? (
            <KpiEditorFields widget={widget} columns={columns} onChange={onChange} />
          ) : (
            <>
              <ChartAdvisorPanel
                widget={widget}
                columns={columns}
                rowCount={rowCount}
                onChange={onChange}
              />
              <ChartEditorFields widget={widget} columns={columns} onChange={onChange} />
            </>
          )}

          <WidgetProblems widget={widget} columns={columns} />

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
              <p className="text-[11px] font-medium text-muted-foreground">
                Alasan rekomendasi
              </p>
              <p className="mt-1 text-xs leading-relaxed text-foreground">
                {widget.description}
              </p>
            </div>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  )
}
