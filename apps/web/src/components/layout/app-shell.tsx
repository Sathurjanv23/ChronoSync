'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Clock,
  FileBarChart2,
  FileCheck2,
  FileEdit,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const EMPLOYEE_NAV_ITEMS: NavItem[] = [
  { href: '/employee', label: 'Overview', icon: LayoutDashboard },
  { href: '/employee/attendance', label: 'My Attendance', icon: History },
  { href: '/employee/corrections', label: 'My Corrections', icon: FileEdit },
  { href: '/employee/reports', label: 'My Reports', icon: FileBarChart2 },
];

const MANAGER_NAV_ITEMS: NavItem[] = [
  { href: '/manager', label: 'Overview', icon: LayoutDashboard },
  { href: '/manager/attendance', label: 'Team Attendance', icon: Users },
  { href: '/manager/corrections', label: 'Review Corrections', icon: FileCheck2 },
  { href: '/manager/reports', label: 'Reports', icon: FileBarChart2 },
];

const ROUTE_TITLES: Record<string, string> = {
  '/employee': 'Overview',
  '/employee/attendance': 'My Attendance',
  '/employee/corrections': 'My Corrections',
  '/employee/reports': 'My Reports',
  '/manager': 'Manager Overview',
  '/manager/attendance': 'Team Attendance',
  '/manager/corrections': 'Review Corrections',
  '/manager/reports': 'Team Reports',
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'CS';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [isLoggingOut, setIsLoggingOut] = React.useState(false);

  const pageTitle = ROUTE_TITLES[pathname] ?? 'ChronoSync';
  const navItems =
    user?.role === 'MANAGER'
      ? MANAGER_NAV_ITEMS
      : user?.role === 'EMPLOYEE'
        ? EMPLOYEE_NAV_ITEMS
        : [];

  const handleLogout = async () => {
    if (isLoggingOut) return;
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
    }
  };

  const sidebarContent = (
    <div className="flex h-full min-h-0 flex-col bg-[#112D29] text-[#F4F7F6]">
      <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-5 py-5">
        <Link
          href={user?.role === 'MANAGER' ? '/manager' : '/employee'}
          className="flex items-center gap-2.5"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#14795C] text-white shadow-xs">
            <Clock className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <div className="text-base font-semibold tracking-tight text-white">ChronoSync</div>
            <div className="text-[11px] text-emerald-200/80">Every minute accounted for.</div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation menu"
          className="rounded-md p-1.5 text-emerald-100 hover:bg-white/10 lg:hidden"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <nav
        aria-label="Primary navigation"
        className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-4"
      >
        {navItems.map((item) => {
          const isActive =
            item.href === '/employee' || item.href === '/manager'
              ? pathname === item.href
              : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-[#14795C] text-white shadow-xs'
                  : 'text-emerald-100/85 hover:bg-[#1A423C] hover:text-white',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="shrink-0 border-t border-white/10 p-4">
        {user ? (
          <div className="mb-3 flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#14795C]/80 text-xs font-semibold text-white">
              {getInitials(user.name)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">{user.name}</p>
              <p className="truncate text-xs text-emerald-200/75">{user.teamName}</p>
            </div>
          </div>
        ) : null}
        <Button
          variant="ghost"
          onClick={handleLogout}
          disabled={isLoggingOut}
          className="w-full justify-start gap-2.5 text-emerald-100 hover:bg-[#1A423C] hover:text-white"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span>{isLoggingOut ? 'Signing out...' : 'Sign out'}</span>
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F4F7F6] text-slate-900">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:overflow-y-auto">
        {sidebarContent}
      </aside>

      {/* Mobile navigation drawer */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
        >
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-64 max-w-[85vw]">{sidebarContent}</div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-[#DCE4E1] bg-white px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-md border border-[#DCE4E1] p-2 text-slate-700 hover:bg-[#F4F7F6] lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>ChronoSync</span>
                <span aria-hidden="true">/</span>
                <span className="truncate text-slate-700">{pageTitle}</span>
              </div>
              <h1 className="truncate text-lg font-semibold tracking-tight text-slate-900">
                {pageTitle}
              </h1>
            </div>
          </div>

          {user ? (
            <div className="flex items-center gap-3">
              <div className="hidden text-right sm:block">
                <p className="text-sm font-medium text-slate-900">{user.name}</p>
                <p className="text-xs text-slate-500">{user.email}</p>
              </div>
              <Badge variant="outline" className="uppercase tracking-wide">
                {user.role}
              </Badge>
              <Button
                variant="outline"
                size="sm"
                onClick={handleLogout}
                disabled={isLoggingOut}
                className="hidden sm:inline-flex"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isLoggingOut ? 'Signing out...' : 'Sign out'}</span>
              </Button>
            </div>
          ) : null}
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
