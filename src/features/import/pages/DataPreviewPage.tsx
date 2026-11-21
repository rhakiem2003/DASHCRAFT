import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, BarChart3, Info, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { PageContainer } from '@/components/layout/PageContainer'
import { EmptyState } from '@/components/common/EmptyState'
import { LoadingState } from '@/components/common/LoadingState'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { useDashboardStore } from '@/state/dashboard-store'
import type { ColumnType } from '@/domain/dataset.types'
import type { Dashboard } from '@/domain/dashboard.types'
import { formatRelativeTime } from '@/lib/formatters'
import {
  applyPrepFixes,
  autoClean,
  detectProblems,
  type PrepFix,
  type PrepProblem,
} from '@/services/data-prep.service'
import { DatasetSummary } from '../components/DatasetSummary'
import { DatasetWarnings } from '../components/DatasetWarnings'
import { SourceLinkPanel } from '../components/SourceLinkPanel'
import { AiGenerateDialog } from '../components/AiGenerateDialog'
import { DashboardRecommendationsDialog } from '../components/DashboardRecommendationsDialog'
import { DataPreviewTable } from '../components/DataPreviewTable'
import { DataPrepPanel } from '../components/DataPrepPanel'
import { ColumnProfilePanel } from '../components/ColumnProfilePanel'
import { useDatasetAutosave, useStoredDataset } from '../hooks/useStoredDataset'

export function DataPreviewPage() {
  const { datasetId } = useParams<{ datasetId: string }>()
  const navigate = useNavigate()
  const {
    addDataset,
    updateColumnType,
    updateColumnDisplayName,
    createDashboard,
    createDashboardWith,
    dashboards,
    applyDashboardRename,
  } = useDashboardStore()

  const { dataset, status } = useStoredDataset(datasetId)
  useDatasetAutosave(dataset)
  const problems = useMemo(() => (dataset ? detectProblems(dataset) : []), [dataset])
  const [aiOpen, setAiOpen] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)

  if (status === 'loading') {
    return (
      <PageContainer>
        <LoadingState label="Memuat dataset…" />
      </PageContainer>
    )
  }

  if (!dataset) {
    return (
      <PageContainer>
        <EmptyState
          icon={Info}
          title="Dataset tidak ditemukan"
          description="Dataset ini tidak ada di penyimpanan browser. Mungkin sudah dihapus atau dibuat di tab lain."
          action={
            <Button asChild>
              <Link to="/">Kembali ke Beranda</Link>
            </Button>
          }
        />
      </PageContainer>
    )
  }

  const handleCreateDashboard = (selectedChartIndexes: number[]) => {
    const nextNumber = dashboards.filter((item) => item.datasetId === dataset.id).length + 1
    const dashboard = createDashboard(dataset, selectedChartIndexes)
    applyDashboardRename(dashboard.id, `Dashboard ${nextNumber}`)
    toast.success('Dashboard dibuat', {
      description: `${dashboard.widgets.length} visual disiapkan dari rekomendasi data Anda.`,
    })
    navigate(`/builder/${dashboard.id}`)
  }

  const handleAiCreated = (dashboard: Dashboard, skipped: number) => {
    const nextNumber = dashboards.filter((item) => item.datasetId === dataset.id).length + 1
    createDashboardWith(dashboard)
    applyDashboardRename(dashboard.id, `Dashboard ${nextNumber}`)
    toast.success('Dashboard AI dibuat', {
      description: skipped > 0
        ? `${dashboard.widgets.length} widget diterapkan (${skipped} usulan AI dilewati karena tidak valid).`
        : `${dashboard.widgets.length} widget dengan layout bento & desain dari AI.`,
    })
    navigate(`/builder/${dashboard.id}`)
  }

  const handleTypeChange = (columnId: string, type: ColumnType) => {
    updateColumnType(dataset.id, columnId, type)
  }

  const handleDisplayNameChange = (columnId: string, displayName: string) => {
    updateColumnDisplayName(dataset.id, columnId, displayName)
    toast.success('Nama kolom diperbarui')
  }

  const handleApplyFix = (problem: PrepProblem, fix: PrepFix) => {
    addDataset(applyPrepFixes(dataset, [{ problem, fix }]))
    toast.success('Perbaikan diterapkan', { description: fix.label })
  }

  const handleAutoClean = () => {
    const result = autoClean(dataset)
    if (result.appliedCount === 0) return
    addDataset(result.dataset)
    toast.success(`${result.appliedCount} perbaikan otomatis diterapkan`, {
      description: 'Data dan profil kolom sudah diperbarui.',
    })
  }

  return (
    <PageContainer wide>
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <Link to="/">
          <ArrowLeft className="size-4" />
          Beranda
        </Link>
      </Button>

      <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-2xl font-semibold tracking-tight">{dataset.name}</h1>
            <Badge variant="outline">{dataset.sourceFileType.toUpperCase()}</Badge>
            {dataset.sourceSheetName ? (
              <Badge variant="outline">Sheet: {dataset.sourceSheetName}</Badge>
            ) : null}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <p className="text-sm text-muted-foreground">
              {dataset.sourceFileName} · diperbarui {formatRelativeTime(dataset.updatedAt)}
            </p>
            <Link to="/" className="text-xs font-medium text-brand underline-offset-2 hover:underline">
              Ganti file
            </Link>
          </div>
        </div>
        <div className="grid w-full gap-2 sm:w-[min(100%,460px)] sm:grid-cols-2">
          <Button
            variant="outline"
            onClick={() => setManualOpen(true)}
            className="group h-auto min-h-[76px] justify-start gap-3 border-2 border-brand/50 bg-card px-3.5 py-3 text-left shadow-sm hover:border-brand hover:bg-brand-soft/50"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <BarChart3 className="size-5" />
            </span>
            <span className="min-w-0 flex-1 whitespace-normal">
              <span className="block text-sm font-semibold text-foreground">Buat Manual</span>
              <span className="mt-0.5 block text-[11px] font-normal leading-snug text-muted-foreground">Pilih rekomendasi visual sebelum membuat</span>
            </span>
            <ArrowRight className="size-4 shrink-0 text-brand transition-transform group-hover:translate-x-0.5" />
          </Button>
          <Button
            onClick={() => setAiOpen(true)}
            className="group h-auto min-h-[76px] justify-start gap-3 border border-brand bg-brand px-3.5 py-3 text-left text-white shadow-md shadow-brand/15 hover:bg-brand/90"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white">
              <Sparkles className="size-5" />
            </span>
            <span className="min-w-0 flex-1 whitespace-normal">
              <span className="block text-sm font-semibold">Buat dengan AI</span>
              <span className="mt-0.5 block text-[11px] font-normal leading-snug text-white/80">AI menyusun lima ide visual terbaik</span>
            </span>
            <ArrowRight className="size-4 shrink-0 text-white transition-transform group-hover:translate-x-0.5" />
          </Button>
        </div>
      </div>

      <div className="mt-6">
        <SourceLinkPanel dataset={dataset} onRefreshed={addDataset} />
      </div>

      <div className="mt-4">
        <DatasetSummary dataset={dataset} />
      </div>

      <DatasetWarnings warnings={dataset.warnings} />

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className="min-w-0">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-sm font-semibold">Preview data</h2>
            <span className="text-xs text-muted-foreground">
              Pratinjau data terbaru
            </span>
          </div>
          <DataPreviewTable dataset={dataset} />
        </section>

        <section className="flex min-w-0 flex-col gap-6">
          <DataPrepPanel
            problems={problems}
            onAutoClean={handleAutoClean}
            onApply={handleApplyFix}
          />
          <ColumnProfilePanel
            columns={dataset.columns}
            problems={problems}
            onTypeChange={handleTypeChange}
            onDisplayNameChange={handleDisplayNameChange}
            onApplyFix={handleApplyFix}
          />
        </section>
      </div>

      <DashboardRecommendationsDialog
        open={manualOpen}
        onOpenChange={setManualOpen}
        dataset={dataset}
        onCreate={handleCreateDashboard}
      />
      <AiGenerateDialog
        open={aiOpen}
        onOpenChange={setAiOpen}
        dataset={dataset}
        onCreated={handleAiCreated}
      />
    </PageContainer>
  )
}
