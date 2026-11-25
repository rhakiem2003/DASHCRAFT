import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, ArrowRight, BarChart3, Eye, FileSpreadsheet, Info, SlidersHorizontal, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import { PageContainer } from '@/components/layout/PageContainer'
import { EmptyState } from '@/components/common/EmptyState'
import { LoadingState } from '@/components/common/LoadingState'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useDashboardStore } from '@/state/dashboard-store'
import { datasetRepository } from '@/db/repositories/dataset.repository'
import type { ColumnType } from '@/domain/dataset.types'
import type { BentoPresetId, Dashboard } from '@/domain/dashboard.types'
import { formatRelativeTime } from '@/lib/formatters'
import { applyFreeformPreset } from '@/services/freeform-layout.service'
import {
  applyPrepFixes,
  autoClean,
  detectProblems,
  type PrepApplication,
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
    setDashboardLayout,
    setDashboardWidgets,
  } = useDashboardStore()

  const { dataset, status } = useStoredDataset(datasetId)
  useDatasetAutosave(dataset)
  const problems = useMemo(() => (dataset ? detectProblems(dataset) : []), [dataset])
  const [aiOpen, setAiOpen] = useState(false)
  const [manualOpen, setManualOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [advancedPrepOpen, setAdvancedPrepOpen] = useState(false)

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

  const handleCreateDashboard = (preset: BentoPresetId) => {
    const nextNumber = dashboards.filter((item) => item.datasetId === dataset.id).length + 1
    const dashboard = createDashboard(dataset)
    setDashboardLayout(dashboard.id, { mode: 'freeform', preset })
    setDashboardWidgets(dashboard.id, applyFreeformPreset(dashboard.widgets, preset))
    applyDashboardRename(dashboard.id, `Dashboard ${nextNumber}`)
    toast.success('Dashboard dibuat', {
      description: `${dashboard.widgets.length} visual disiapkan mengikuti layout yang dipilih.`,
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

  const handleApplyBatch = async (applications: PrepApplication[]): Promise<boolean> => {
    if (applications.length === 0) return false
    const updated = applyPrepFixes(dataset, applications)
    try {
      await datasetRepository.save(updated)
      addDataset(updated)
      const affected = applications.reduce((total, application) => total + application.problem.affectedCount, 0)
      toast.success(applications.length + ' aturan Data Prep diterapkan', {
        description: affected.toLocaleString('id-ID') + ' sel/record terdampak. Perubahan sudah disimpan secara lokal.',
      })
      return true
    } catch {
      toast.error('Perubahan Data Prep belum tersimpan', {
        description: 'Penyimpanan lokal gagal. Data yang sedang digunakan tidak diubah; coba lagi setelah ruang penyimpanan tersedia.',
      })
      return false
    }
  }

  return (
    <PageContainer wide>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link to="/">
            <ArrowLeft className="size-4" />
            Beranda
          </Link>
        </Button>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-brand/25 bg-brand-soft/30 px-3 py-2 shadow-sm">
          <span className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground" title={dataset.sourceFileName}>
            <FileSpreadsheet className="size-4 shrink-0 text-brand" />
            <span className="max-w-[min(70vw,520px)] truncate">{dataset.sourceFileName}</span>
          </span>
          <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            Diperbarui {formatRelativeTime(dataset.updatedAt)}
          </span>
          <Link
            to="/"
            className="inline-flex h-7 items-center rounded-md border border-brand/30 bg-background px-2.5 text-xs font-semibold text-brand transition-colors hover:border-brand hover:bg-brand-soft"
          >
            Ganti file
          </Link>
        </div>
      </div>

      <div className="mt-3">
        <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <SourceLinkPanel dataset={dataset} onRefreshed={addDataset} compact />
          <div className="grid min-w-0 grid-cols-2 gap-2">
            <Button
              variant="outline"
              onClick={() => setManualOpen(true)}
              className="group h-full min-h-[92px] min-w-0 justify-start gap-2 border-2 border-brand/50 bg-card px-3 py-3 text-left shadow-sm hover:border-brand hover:bg-brand-soft/50"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
                <BarChart3 className="size-5" />
              </span>
              <span className="min-w-0 flex-1 whitespace-normal">
                <span className="block text-sm font-semibold text-foreground">Buat Manual</span>
                <span className="mt-0.5 block text-[10px] font-normal leading-snug text-muted-foreground">Pilih 5 variasi susunan dashboard</span>
              </span>
              <ArrowRight className="size-3.5 shrink-0 text-brand transition-transform group-hover:translate-x-0.5" />
            </Button>
            <Button
              onClick={() => setAiOpen(true)}
              className="group h-full min-h-[92px] min-w-0 justify-start gap-2 border border-brand bg-brand px-3 py-3 text-left text-white shadow-md shadow-brand/15 hover:bg-brand/90"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white">
                <Sparkles className="size-5" />
              </span>
              <span className="min-w-0 flex-1 whitespace-normal">
                <span className="block text-sm font-semibold">Buat dengan AI</span>
                <span className="mt-0.5 block text-[10px] font-normal leading-snug text-white/80">AI menyusun rekomendasi visual</span>
              </span>
              <ArrowRight className="size-3.5 shrink-0 text-white transition-transform group-hover:translate-x-0.5" />
            </Button>
          </div>
        </div>
      </div>

      <div className="mt-4">
        <DatasetSummary dataset={dataset} onPreview={() => setPreviewOpen(true)} />
      </div>

      <DatasetWarnings warnings={dataset.warnings} />

      <section className="mt-7 space-y-4" aria-labelledby="data-prep-heading">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="data-prep-heading" className="text-base font-semibold tracking-tight">Persiapan data</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Periksa masalah, rapikan nilai, dan atur struktur kolom sebelum membuat dashboard.
            </p>
          </div>
          <Button
            type="button"
            variant={advancedPrepOpen ? 'secondary' : 'outline'}
            className="w-full justify-between sm:w-auto sm:min-w-[220px]"
            aria-expanded={advancedPrepOpen}
            onClick={() => setAdvancedPrepOpen((open) => !open)}
          >
            <span className="flex items-center gap-2">
              <SlidersHorizontal className="size-4" />
              {advancedPrepOpen ? 'Tutup Data Prep Lanjutan' : 'Buka Data Prep Lanjutan'}
            </span>
            <span className="text-xs text-muted-foreground">{advancedPrepOpen ? 'Tutup' : 'Opsional'}</span>
          </Button>
        </div>

        <div className={advancedPrepOpen
          ? 'grid min-w-0 gap-4 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]'
          : 'min-w-0'
        }>
          <DataPrepPanel
            key={dataset.id + ':' + dataset.updatedAt}
            dataset={dataset}
            problems={problems}
            onAutoClean={handleAutoClean}
            onApply={handleApplyFix}
            onApplyBatch={handleApplyBatch}
          />
          {advancedPrepOpen ? (
            <section className="min-w-0 space-y-3 rounded-xl border bg-card p-3 sm:p-4" aria-labelledby="column-profile-heading">
              <div>
                <h3 id="column-profile-heading" className="text-sm font-semibold">Profil & pengaturan kolom</h3>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  Pilih kolom untuk meninjau tipe data, contoh nilai, kelengkapan, dan perbaikan spesifik.
                </p>
              </div>
              <ColumnProfilePanel
                columns={dataset.columns}
                problems={problems}
                onTypeChange={handleTypeChange}
                onDisplayNameChange={handleDisplayNameChange}
                onApplyFix={handleApplyFix}
              />
            </section>
          ) : null}
        </div>
      </section>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="flex max-h-[92vh] w-[calc(100%-1rem)] max-w-[min(96vw,1440px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(96vw,1440px)]">
          <DialogHeader className="border-b px-5 py-4 pr-12 sm:px-6">
            <div className="mb-1 flex items-center gap-2 text-brand">
              <Eye className="size-4" aria-hidden="true" />
              <span className="text-xs font-semibold">Pratinjau dataset</span>
            </div>
            <DialogTitle className="text-lg tracking-tight">Preview data</DialogTitle>
            <DialogDescription>
              Tinjau isi tabel sebelum melakukan pembersihan atau membangun dashboard.
            </DialogDescription>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-muted-foreground">
              <span className="font-medium text-foreground">{dataset.name}</span>
              <span>{dataset.rowCount.toLocaleString('id-ID')} baris</span>
              <span>{dataset.columns.length} kolom</span>
              <span>{dataset.sourceFileType.toUpperCase()}</span>
            </div>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-auto p-3 sm:p-5">
            <DataPreviewTable dataset={dataset} />
          </div>
        </DialogContent>
      </Dialog>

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
