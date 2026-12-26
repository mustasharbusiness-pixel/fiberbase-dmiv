import React, { useState } from 'react';
import {
  LayoutDashboard,
  Users,
  Coins,
  Briefcase,
  ArrowDownLeft,
  ArrowUpRight,
  Vault,
  FileText,
  Wallet,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import type { Profile } from '../types/dmex';

export interface NavItem {
  path: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

export function AppShell({
  profile,
  currentPath,
  onNavigate,
  onSignOut,
  pendingDeposits,
  pendingWithdrawals,
  breadcrumb,
  headerActions,
  children,
}: {
  profile: Profile;
  currentPath: string;
  onNavigate: (path: string) => void;
  onSignOut: () => void;
  pendingDeposits: number;
  pendingWithdrawals: number;
  breadcrumb: string;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const isAdmin = profile.role === 'admin';

  const navItems: NavItem[] = isAdmin
    ? [
        { path: '/admin', label: 'Overview', icon: LayoutDashboard },
        { path: '/admin/investors', label: 'Investors', icon: Users },
        { path: '/admin/operations', label: 'Operations', icon: Briefcase },
        { path: '/admin/deposits', label: 'Deposits', icon: ArrowDownLeft, badge: pendingDeposits },
        {
          path: '/admin/withdrawals',
          label: 'Withdrawals',
          icon: ArrowUpRight,
          badge: pendingWithdrawals,
        },
        { path: '/admin/fund-assets', label: 'Fund Custody', icon: Vault },
        { path: '/admin/assets', label: 'Asset Registry', icon: Coins },
        { path: '/admin/audit-logs', label: 'Audit Logs', icon: FileText },
      ]
    : [
        { path: '/investor', label: 'Portfolio', icon: Wallet },
        { path: '/investor/deposit', label: 'Deposit Request', icon: ArrowDownLeft },
      ];

  const isActive = (path: string) => {
    if (path === '/admin') return currentPath === '/admin';
    if (path === '/investor') return currentPath === '/investor';
    return currentPath === path || currentPath.startsWith(`${path}/`);
  };

  const handleNav = (path: string) => {
    onNavigate(path);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0A0F1D] text-white border-r border-[#1E293B]">
      <div className="px-5 h-18 flex items-center justify-between border-b border-[#1E293B]/80 bg-[#0F172A]/50">
        <button
          type="button"
          onClick={() => handleNav(isAdmin ? '/admin' : '/investor')}
          className="flex items-center gap-3 text-left whitespace-nowrap shrink-0 group"
        >
          <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-[#A17C2E] to-[#78591C] flex items-center justify-center shadow-md shadow-black/30 group-hover:scale-105 transition-transform">
            <svg width="20" height="20" viewBox="0 0 28 28" fill="none" aria-hidden="true">
              <path d="M4 22L14 4L24 22H4Z" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />
              <line x1="9" y1="17" x2="19" y2="17" stroke="#FFFFFF" strokeWidth="2" />
            </svg>
          </div>
          <div>
            <div className="font-display text-base font-bold tracking-tight text-white group-hover:text-[#D4AF37] transition-colors">
              DMEX Invest
            </div>
            <div className="text-[10px] font-mono tracking-wider text-[#94A3B8] uppercase">
              Sovereign Custody
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-[#94A3B8] hover:text-white rounded-md hover:bg-[#1E293B]"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3.5 py-6 space-y-1.5 overflow-y-auto" aria-label="Primary navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.path);
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => handleNav(item.path)}
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 text-sm font-medium rounded-xl transition-all duration-150 whitespace-nowrap ${
                active
                  ? 'bg-gradient-to-r from-[#1E293B] to-[#141C2E] text-white shadow-md border border-[#334155]/60 font-semibold'
                  : 'text-[#94A3B8] hover:text-white hover:bg-[#1E293B]/40'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 transition-colors ${active ? 'text-[#D4AF37]' : 'text-[#64748B]'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="font-mono tabular-nums px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#A17C2E]/20 text-[#D4AF37] border border-[#A17C2E]/30">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-[#1E293B]/80 bg-[#0F172A]/30">
        <div className="px-2 mb-3.5">
          <div className="text-sm font-bold text-white truncate font-display">{profile.fullName}</div>
          <div className="mt-0.5 text-xs text-[#94A3B8] truncate">
            {profile.role === 'admin' ? 'Fund Administrator' : 'Verified Investor'}
          </div>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center gap-2.5 px-3 py-2 text-xs font-semibold text-[#CBD5E1] hover:text-white hover:bg-[#1E293B] rounded-lg transition-colors whitespace-nowrap"
        >
          <LogOut className="w-4 h-4 text-[#64748B]" />
          <span>Sign out secure session</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8F9FB]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[260px] shrink-0 fixed inset-y-0 left-0 z-30 shadow-xl">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="fixed inset-0 bg-[#0F172A]/60 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <aside className="relative w-[280px] max-w-[85vw] h-full z-10 shadow-2xl">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-[260px] flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-18 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0] px-4 sm:px-8 flex items-center justify-between gap-4 shadow-xs">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#475569] hover:text-[#0F172A] rounded-lg hover:bg-slate-100"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs font-medium text-[#64748B] truncate whitespace-nowrap flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
              <span>{breadcrumb}</span>
            </div>
          </div>
          {headerActions && (
            <div className="flex items-center gap-2.5 shrink-0">{headerActions}</div>
          )}
        </header>

        <main className="flex-1 p-6 sm:p-10 max-w-[1400px] w-full mx-auto min-w-0">{children}</main>
      </div>
    </div>
  );
}
