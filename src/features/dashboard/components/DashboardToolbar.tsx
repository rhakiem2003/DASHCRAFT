import { useState } from 'react'
import { LineChart, Plus } from 'lucide-react'
import type { ChartRecommendation, ChartSpec } from '@/domain/dashboard.types'
import type { Dataset } from '@/domain/dataset.types'
import { Button } from '@/components/ui/button'
import { AddVisualDialog } from './AddVisualDialog'

export function DashboardToolbar({
  kpiCount,
  chartCount,
  dataset,
  existingCharts,
  onAddKpi,
  onAddChart,
  onAddSuggestedChart,
}: {
  kpiCount: number
  chartCount: number
  dataset: Dataset
  existingCharts: ChartSpec[]
  onAddKpi: () => void
  onAddChart: () => void
  onAddSuggestedChart: (recommendation: ChartRecommendation) => void
}) {
  const [galleryOpen, setGalleryOpen] = useState(false)

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button size="sm" onClick={onAddKpi}>
        <Plus className="size-4" />
        Tambah KPI
      </Button>
      <Button size="sm" variant="outline" onClick={() => setGalleryOpen(true)}>
        <LineChart className="size-4" />
        Tambah visual
      </Button>
      <span className="text-xs text-muted-foreground">
        {kpiCount} KPI · {chartCount} grafik
      </span>
      <AddVisualDialog
        open={galleryOpen}
        onOpenChange={setGalleryOpen}
        dataset={dataset}
        existing={existingCharts}
        onAdd={onAddSuggestedChart}
        onAddBlank={onAddChart}
      />
    </div>
  )
}
