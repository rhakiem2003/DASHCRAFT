import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { AppLayout } from '@/components/layout/AppLayout'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { ErrorState } from '@/components/common/ErrorState'
import { Button } from '@/components/ui/button'
import { LoadingState } from '@/components/common/LoadingState'
import { HomePage } from '@/features/home/pages/HomePage'
import { NotFoundPage } from './NotFoundPage'

const DataPreviewPage = lazy(() =>
  import('@/features/import/pages/DataPreviewPage').then((module) => ({
    default: module.DataPreviewPage,
  })),
)
const DashboardBuilderPage = lazy(() =>
  import('@/features/dashboard/pages/DashboardBuilderPage').then((module) => ({
    default: module.DashboardBuilderPage,
  })),
)
const DashboardInsightPage = lazy(() =>
  import('@/features/dashboard/pages/DashboardInsightPage').then((module) => ({
    default: module.DashboardInsightPage,
  })),
)
const DashboardsPage = lazy(() =>
  import('@/features/dashboards/pages/DashboardsPage').then((module) => ({
    default: module.DashboardsPage,
  })),
)
const SettingsPage = lazy(() =>
  import('@/features/settings/pages/SettingsPage').then((module) => ({
    default: module.SettingsPage,
  })),
)
const BentoBuilderPage = lazy(() =>
  import('@/features/bento-builder/pages/BentoBuilderPage').then((module) => ({
    default: module.BentoBuilderPage,
  })),
)

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          path="bento-builder"
          element={
            <ErrorBoundary
              fallback={(reset) => (
                <div className="p-6">
                  <ErrorState
                    title="Halaman gagal ditampilkan"
                    description="Terjadi kesalahan saat menampilkan halaman ini. Coba lagi, atau muat ulang halaman."
                    action={<Button type="button" variant="outline" onClick={reset}>Coba lagi</Button>}
                  />
                </div>
              )}
            >
              <Suspense fallback={<LoadingState label="Memuat halaman…" />}>
                <BentoBuilderPage />
              </Suspense>
            </ErrorBoundary>
          }
        />
        <Route element={<AppLayout />}>
          <Route index element={<HomePage />} />
          <Route path="data-preview/:datasetId" element={<DataPreviewPage />} />
          <Route path="builder/:dashboardId" element={<DashboardBuilderPage />} />
          <Route path="insight/:dashboardId" element={<DashboardInsightPage />} />
          <Route path="dashboards" element={<DashboardsPage />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
