import { Suspense } from 'react'
import { Outlet } from 'react-router-dom'
import { LoadingState } from '@/components/common/LoadingState'
import { AppSidebar } from './AppSidebar'

export function AppLayout() {
  return (
    <div className="min-h-screen bg-background">
      <AppSidebar />
      <main>
        <Suspense fallback={<LoadingState label="Memuat halaman…" />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}