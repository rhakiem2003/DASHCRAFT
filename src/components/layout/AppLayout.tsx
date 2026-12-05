import { Suspense } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { ErrorState } from '@/components/common/ErrorState'
import { LoadingState } from '@/components/common/LoadingState'
import { Button } from '@/components/ui/button'
import { AppSidebar } from './AppSidebar'

export function AppLayout() {
  const location = useLocation()
  return (
    <div className="min-h-screen bg-background">
      <AppSidebar />
      <main>
        <ErrorBoundary
          key={location.pathname}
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
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  )
}