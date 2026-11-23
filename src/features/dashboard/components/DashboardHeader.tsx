import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  CalendarDays,
  Check,
  ChevronDown,
  Download,
  Database,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  LayoutGrid,
  Loader2,
  Maximize2,
  PencilRuler,
  Plus,
  RotateCcw,
  Rows3,
  Save,
  Sparkles,
} from 'lucide-react'
import type { ExportFormat } from '@/services/export.service'
import type { PdfLayout } from '@/services/export.service'
import type { BentoPresetId } from '@/domain/dashboard.types'
import type { BentoLayoutDoc } from '@/domain/bento-builder.types'
import { BENTO_PRESET_OPTIONS } from '@/services/bento.service'
import { db } from '@/db/database'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

interface DashboardHeaderProps {
  dashboardName: string
  dashboardId: string
  datasetId: string
  rowCount: number
  widgetCount: number
  filteredRowCount: number
  hasActiveFilters: boolean
  isDirty: boolean
  isPersisted: boolean
  isSaving: boolean
  onSave: () => void
  exportBusy: ExportFormat | null
  canExportImage: boolean
  canExportCsv: boolean
  canExportXlsx: boolean
  canExportPowerBi: boolean
  onExport: (format: ExportFormat, pdfLayout?: PdfLayout) => void
  layoutMode: 'flow' | 'bento' | 'freeform'
  onLayoutModeChange: (mode: 'flow' | 'bento' | 'freeform') => void
  freeformEditMode: boolean
  onFreeformEditModeChange: (editing: boolean) => void
  flowEditMode: boolean
  onFlowEditModeChange: (editing: boolean) => void
  bentoPreset: BentoPresetId
  onPresetChange: (preset: BentoPresetId) => void
  onBentoReset: () => void
  bentoEditMode: boolean
  onBentoEditModeChange: (editing: boolean) => void
  activeSavedLayoutId?: string
  onApplySavedLayout: (layout: BentoLayoutDoc) => void
  onCreateDashboard: () => void
  timelineAvailable: boolean
  timelineOpen: boolean
  timelineActive: boolean
  onTimelineToggle: () => void
}

export function DashboardHeader({
  dashboardName,
  dashboardId,
  datasetId,
  rowCount,
  widgetCount,
  filteredRowCount,
  hasActiveFilters,
  isDirty,
  isPersisted,
  isSaving,
  onSave,
  exportBusy,
  canExportImage,
  canExportCsv,
  canExportXlsx,
  canExportPowerBi,
  onExport,
  layoutMode,
  onLayoutModeChange,
  freeformEditMode,
  onFreeformEditModeChange,
  flowEditMode,
  onFlowEditModeChange,
  bentoPreset,
  onPresetChange,
  onBentoReset,
  bentoEditMode,
  onBentoEditModeChange,
  activeSavedLayoutId,
  onApplySavedLayout,
  onCreateDashboard,
  timelineAvailable,
  timelineOpen,
  timelineActive,
  onTimelineToggle,
}: DashboardHeaderProps) {
  const savedLayouts = useLiveQuery(() => db.bentoLayouts.orderBy('updatedAt').reverse().toArray(), [])
  const activeSavedLayout = activeSavedLayoutId ? savedLayouts?.find((layout) => layout.id === activeSavedLayoutId) : undefined
  const saveLabel = isSaving ? 'Menyimpan…' : isDirty ? 'Simpan dashboard' : isPersisted ? 'Dashboard tersimpan' : 'Tersimpan di sesi ini'
  const presetLabel = BENTO_PRESET_OPTIONS.find((option) => option.id === bentoPreset)?.label ?? 'Default'
  const bentoLabel = activeSavedLayout ? activeSavedLayout.name : presetLabel

  return (
    <>
      <div className="export-only px-4 pb-2 pt-4">
        <h1 className="truncate text-xl font-semibold tracking-tight">{dashboardName}</h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {rowCount} baris · {hasActiveFilters ? `${filteredRowCount} baris setelah filter` : `${widgetCount} visual`}
        </p>
      </div>

      <div className="dashboard-header-reveal" data-export-exclude>
        <div className="dashboard-header-toolbar">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-border/60 px-4 py-2">
        <Button variant="ghost" size="sm" asChild className="-ml-2 max-sm:px-2" aria-label="Data & preview">
          <Link to={`/data-preview/${datasetId}`}>
            <ArrowLeft className="size-4" />
            <span className="max-sm:hidden">Data & preview</span>
          </Link>
        </Button>

        <Button
          variant="outline"
          size="sm"
          onClick={onCreateDashboard}
          className="gap-1.5 max-sm:px-2"
          title="Buat dashboard lain dari data yang sama"
        >
          <Plus className="size-4" />
          <span className="max-sm:hidden">Dashboard baru</span>
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="gap-1.5 max-sm:px-2" aria-label={`Mode layout: ${layoutMode === 'flow' ? 'Flow' : layoutMode === 'freeform' ? 'Freeform' : `Bento ${bentoLabel}`}`}>
              {layoutMode === 'flow' ? <Rows3 className="size-4" /> : layoutMode === 'freeform' ? <Maximize2 className="size-4" /> : <LayoutGrid className="size-4" />}
              <span className="max-sm:hidden">{layoutMode === 'flow' ? 'Flow' : layoutMode === 'freeform' ? 'Freeform' : `Bento · ${bentoLabel}`}</span>
              <ChevronDown className="size-3.5 opacity-60" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-56">
            <DropdownMenuItem onSelect={() => onLayoutModeChange('freeform')}>
              <Maximize2 className="size-3.5" />
              Kanvas Bebas (Freeform)
              {layoutMode === 'freeform' ? <Check className="ml-auto size-3.5" /> : null}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Bento</DropdownMenuLabel>
            {BENTO_PRESET_OPTIONS.map((option) => (
              <DropdownMenuItem key={option.id} title={option.hint} onSelect={() => onPresetChange(option.id)}>
                <LayoutGrid className="size-3.5" />
                {option.label}
                {layoutMode === 'bento' && !activeSavedLayoutId && bentoPreset === option.id ? <Check className="ml-auto size-3.5" /> : null}
              </DropdownMenuItem>
            ))}
            {layoutMode === 'bento' ? (
              <DropdownMenuItem onSelect={onBentoReset}>
                <RotateCcw className="size-3.5" />
                Reset layout
              </DropdownMenuItem>
            ) : null}
            {savedLayouts && savedLayouts.length > 0 ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Layout Tersimpan</DropdownMenuLabel>
                {savedLayouts.map((layout) => (
                  <DropdownMenuItem key={layout.id} title={`Terapkan layout "${layout.name}"`} onSelect={() => onApplySavedLayout(layout)}>
                    <Bookmark className="size-3.5 shrink-0" />
                    <span className="truncate">{layout.name}</span>
                    {layoutMode === 'bento' && activeSavedLayoutId === layout.id ? <Check className="ml-auto size-3.5 shrink-0" /> : null}
                  </DropdownMenuItem>
                ))}
              </>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onLayoutModeChange('flow')}>
              <Rows3 className="size-3.5" />
              Flow
              {layoutMode === 'flow' ? <Check className="ml-auto size-3.5" /> : null}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild title="Buka builder susun & tukar tile">
              <Link to={`/bento-builder?dashboard=${dashboardId}`}>
                <PencilRuler className="size-3.5" />
                Bento Builder
                <ArrowRight className="ml-auto size-3.5 opacity-50" />
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        {layoutMode === 'freeform' && !freeformEditMode ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onFreeformEditModeChange(true)}
            className="h-8 gap-1.5 px-2.5"
            aria-label="Edit layout Freeform"
            title="Kembali mengedit posisi dan ukuran widget"
          >
            <PencilRuler className="size-3.5" />
            Edit
          </Button>
        ) : null}

        {layoutMode === 'flow' ? (
          <Button
            variant={flowEditMode ? 'default' : 'outline'}
            size="sm"
            onClick={() => onFlowEditModeChange(!flowEditMode)}
            className="h-8 gap-1.5 px-2.5"
            aria-pressed={flowEditMode}
            aria-label={flowEditMode ? 'Selesai edit visual' : 'Edit visual'}
            title={flowEditMode ? 'Sembunyikan kontrol edit visual' : 'Tampilkan kontrol edit visual'}
          >
            {flowEditMode ? <Check className="size-3.5" /> : <PencilRuler className="size-3.5" />}
            {flowEditMode ? 'Selesai' : 'Edit'}
          </Button>
        ) : null}

        {layoutMode === 'bento' ? (
          <Button
            variant="outline"
            size="icon-sm"
            aria-pressed={bentoEditMode}
            aria-label={bentoEditMode ? 'Selesai edit layout' : 'Edit layout (tukar posisi & ubah ukuran)'}
            title={bentoEditMode ? 'Selesai edit layout' : 'Edit layout (tukar posisi & ubah ukuran)'}
            onClick={() => onBentoEditModeChange(!bentoEditMode)}
            className={cn(bentoEditMode && 'border-brand/50 bg-brand-soft text-brand')}
          >
            <PencilRuler className="size-4" />
          </Button>
        ) : null}

        {timelineAvailable ? (
          <Button
            variant="outline"
            size="icon-sm"
            aria-pressed={timelineOpen}
            aria-label={timelineOpen ? 'Sembunyikan timeline tanggal' : 'Tampilkan timeline tanggal'}
            title={timelineOpen ? 'Sembunyikan timeline tanggal' : 'Tampilkan timeline tanggal'}
            onClick={onTimelineToggle}
            className={cn(
              timelineOpen && 'border-brand/50 bg-brand-soft text-brand',
              !timelineOpen && timelineActive && 'border-brand/40 text-brand',
            )}
          >
            <CalendarDays className="size-4" />
          </Button>
        ) : null}

        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1.5">
          <Button
            variant={isDirty ? 'default' : 'outline'}
            size="icon-sm"
            onClick={onSave}
            disabled={!isDirty || isSaving}
            aria-label={saveLabel}
            title={saveLabel}
          >
            {isSaving ? (
              <Loader2 className="size-4 animate-spin" />
            ) : isDirty ? (
              <Save className="size-4" />
            ) : (
              <Check className="size-4" />
            )}
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="icon-sm"
                disabled={exportBusy !== null}
                aria-label={exportBusy ? 'Mengekspor…' : 'Ekspor'}
                title={exportBusy ? 'Mengekspor…' : 'Ekspor'}
              >
                {exportBusy ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Download className="size-4" />
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem
                disabled={!canExportImage || exportBusy !== null}
                onSelect={() => onExport('png')}
              >
                <ImageIcon className="size-3.5" />
                Ekspor PNG
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!canExportImage || exportBusy !== null}
                onSelect={() => onExport('pdf', 'desktop')}
              >
                <FileText className="size-3.5" />
                PDF A4 · Desktop (default)
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!canExportImage || exportBusy !== null}
                onSelect={() => onExport('pdf', 'mobile')}
              >
                <FileText className="size-3.5" />
                PDF A4 · Mobile
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={!canExportCsv || exportBusy !== null}
                onSelect={() => onExport('csv')}
              >
                <FileSpreadsheet className="size-3.5" />
                Unduh CSV
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!canExportXlsx || exportBusy !== null}
                onSelect={() => onExport('xlsm')}
              >
                <FileSpreadsheet className="size-3.5" />
                Excel dashboard (.xlsm)
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                disabled={!canExportPowerBi || exportBusy !== null}
                onSelect={() => onExport('pbip')}
              >
                <Database className="size-3.5" />
                Power BI Project (PBIP ZIP)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <Button variant="default" size="sm" asChild className="gap-1.5 shadow-sm">
            <Link to={`/insight/${dashboardId}`} aria-label="Buka Insight dan Analisis">
              <Sparkles className="size-4" />
              <span>Insight & Analisis</span>
              <ArrowRight className="size-4 opacity-80" />
            </Link>
          </Button>
        </div>
          </div>
        </div>
      </div>
    </>
  )
}
