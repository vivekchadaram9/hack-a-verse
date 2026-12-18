'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Briefcase,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Settings,
  Users,
  Webhook,
  X,
} from 'lucide-react';
import { Button, SignalBenchLogo, StatusPill } from '@signalbench/ui';
import {
  clearAuthSession,
  getAuthSession,
  StoredOrg,
  StoredUser,
} from '@/lib/api';

const NAV_ITEMS = [
  { href: '/', label: 'Overview', icon: LayoutDashboard },
  { href: '/campaigns', label: 'Campaigns', icon: Briefcase },
  { href: '/candidates', label: 'Candidates', icon: Users },
  { href: '/analysis', label: 'Analysis', icon: BarChart3 },
  { href: '/integrations', label: 'Integrations', icon: Webhook },
  { href: '/settings', label: 'Team & Settings', icon: Settings },
];

export interface RecruiterShellProps {
  breadcrumb: string;
  title: string;
  subtitle?: string;
  headerAction?: React.ReactNode;
  toastMessage?: string | null;
  onDismissToast?: () => void;
  children: React.ReactNode;
}

export function RecruiterShell({
  breadcrumb,
  title,
  subtitle,
  headerAction,
  toastMessage,
  onDismissToast,
  children,
}: RecruiterShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<StoredUser | null>(null);
  const [org, setOrg] = useState<StoredOrg | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const sess = getAuthSession();
    if (!sess.token) {
      router.replace('/login');
      return;
    }
    setUser(sess.user);
    setOrg(sess.org);

    const handleCleared = () => router.replace('/login');
    window.addEventListener('sb-auth-cleared', handleCleared);
    return () => window.removeEventListener('sb-auth-cleared', handleCleared);
  }, [router]);

  const initials = (user?.full_name ?? 'SP')
    .split(' ')
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleLogout = () => {
    clearAuthSession();
    router.replace('/login');
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] lg:grid lg:grid-cols-[232px_minmax(0,1fr)]">
      {/* Left Sticky Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[232px] flex-col justify-between border-r border-[#E2E8F0] bg-white px-4 py-5 transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between px-1">
            <div>
              <SignalBenchLogo />
              <p className="mt-1.5 text-[10px] font-semibold tracking-[0.14em] text-[#64748B] uppercase">
                Talent Intelligence
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              className="rounded-md p-1 text-[#64748B] hover:bg-[#F1F5F9] lg:hidden"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <Link href="/campaigns/new" className="block">
            <Button variant="primary" size="md" className="w-full justify-center">
              <Plus className="h-4 w-4" />
              Create assessment
            </Button>
          </Link>

          <div>
            <p className="mb-2 px-2 text-[11px] font-semibold tracking-[0.08em] text-[#64748B] uppercase">
              Workspace
            </p>
            <nav className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === '/'
                    ? pathname === '/'
                    : pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-2.5 rounded-[8px] px-3 py-2 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-[#EEF2FF] text-[#1E296B] font-semibold border border-[#C7D2FE]'
                        : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
                    }`}
                  >
                    <Icon className={`h-4 w-4 ${active ? 'text-[#6D5DFC]' : 'text-[#64748B]'}`} />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>

        <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1E296B] text-xs font-bold text-white">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#0F172A]">
                {org?.name ?? 'WelHire Test Labs'}
              </p>
              <p className="truncate text-[11px] text-[#64748B]">
                {user?.role?.replace('_', ' ') ?? 'Recruiter workspace'}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-col">
        {/* 68px Top Header Bar */}
        <header className="sticky top-0 z-30 flex h-[68px] items-center justify-between border-b border-[#E2E8F0] bg-white/95 px-6 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-md p-1.5 text-[#475569] hover:bg-[#F1F5F9] lg:hidden"
              aria-label="Open navigation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm">
              <span className="font-semibold text-[#1E296B]">WelHire Test Labs</span>
              <span className="text-[#CBD5E1]">|</span>
              <span className="text-[#475569]">Assessment workspace</span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <StatusPill tone="ai">Multi-tenant live API</StatusPill>
            <div className="hidden items-center gap-2 sm:flex">
              <span className="text-xs font-medium text-[#475569]">
                {user?.full_name ?? 'Recruiter'}
              </span>
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EEF2FF] text-xs font-bold text-[#1E296B] border border-[#C7D2FE]">
                {initials}
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="inline-flex items-center gap-1 rounded-[8px] border border-[#E2E8F0] px-2.5 py-1.5 text-xs font-medium text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        {/* Page Body */}
        <main className="mx-auto w-full max-w-[1470px] flex-1 p-6 lg:p-8">
          <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium text-[#64748B]">Workspace / {breadcrumb}</p>
              <h1
                className="mt-1 text-[28px] font-bold tracking-tight text-[#0F172A]"
                style={{ fontFamily: 'var(--font-display), "Plus Jakarta Sans", sans-serif' }}
              >
                {title}
              </h1>
              {subtitle && <p className="mt-1 text-sm text-[#475569]">{subtitle}</p>}
            </div>
            {headerAction && <div className="shrink-0">{headerAction}</div>}
          </div>

          {children}
        </main>
      </div>

      {/* Floating Dark Navy Toast Notification (matching prototype) */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 flex items-center gap-3 rounded-[10px] bg-[#0B1020] px-4 py-3 text-sm font-medium text-white shadow-lg border border-[#1E296B]"
        >
          <span className="h-2 w-2 rounded-full bg-[#10B981]" />
          <span>{toastMessage}</span>
          {onDismissToast && (
            <button
              type="button"
              onClick={onDismissToast}
              className="ml-2 text-xs text-[#94A3B8] hover:text-white"
            >
              Dismiss
            </button>
          )}
        </div>
      )}
    </div>
  );
}
