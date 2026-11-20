import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { Home, LayoutDashboard, LineChart, Menu, Settings, ShieldCheck } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'

const navItems = [
  { to: '/', label: 'Beranda', icon: Home, end: true },
  { to: '/dashboards', label: 'Dashboard Saya', icon: LayoutDashboard, end: false },
  { to: '/settings', label: 'Pengaturan', icon: Settings, end: false },
]

export function AppSidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2.5 px-6">
        <div className="flex size-8 items-center justify-center rounded-lg bg-brand text-white">
          <LineChart className="size-4.5" strokeWidth={2.2} />
        </div>
        <div className="leading-tight">
          <p className="text-[15px] font-semibold tracking-tight">Dashcraft</p>
          <p className="text-[11px] text-muted-foreground">Spreadsheet to dashboard</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4">
        {navItems.map((item) => {
          const Icon = item.icon
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-secondary text-foreground'
                    : 'text-muted-foreground hover:bg-secondary/70 hover:text-foreground',
                )
              }
            >
              <Icon className="size-4" />
              {item.label}
            </NavLink>
          )
        })}
      </nav>

      <div className="m-3 rounded-lg border bg-secondary/40 p-3">
        <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
          <ShieldCheck className="size-3.5 text-brand" />
          Diproses di browser
        </div>
        <p className="mt-1 text-[11px] leading-normal text-muted-foreground">
          File Anda tidak dikirim ke server mana pun.
        </p>
      </div>
    </div>
  )
}

export function AppSidebar() {
  const [mobileOpen, setMobileOpen] = useState(false)

  return (
    <div className="app-topbar-reveal" data-export-exclude>
    <header className="app-topbar border-b border-sidebar-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
      <div className="mx-auto flex h-16 w-full items-center justify-between gap-4 px-4 sm:px-6">
        <Link to="/" className="flex shrink-0 items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-brand text-white">
            <LineChart className="size-4.5" strokeWidth={2.2} />
          </span>
          <span className="leading-tight">
            <span className="block text-[15px] font-semibold tracking-tight">Dashcraft</span>
            <span className="hidden text-[11px] text-muted-foreground sm:block">Spreadsheet to dashboard</span>
          </span>
        </Link>

        <nav className="hidden flex-1 items-center justify-center gap-1 md:flex" aria-label="Navigasi utama">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => cn(
                  'flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  isActive ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:bg-secondary/70 hover:text-foreground',
                )}
              >
                <Icon className="size-4" />
                {item.label}
              </NavLink>
            )
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden items-center gap-1.5 rounded-lg border bg-secondary/40 px-3 py-2 text-xs font-medium text-foreground lg:flex">
            <ShieldCheck className="size-3.5 text-brand" />
            Diproses di browser
          </div>
          <div className="md:hidden">
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Buka menu navigasi">
                  <Menu className="size-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[280px] p-0">
                <SheetTitle className="sr-only">Navigasi Dashcraft</SheetTitle>
                <AppSidebarContent onNavigate={() => setMobileOpen(false)} />
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>
    </header>
    </div>
  )
}
