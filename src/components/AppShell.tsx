import { useState, type ReactNode } from 'react';
import { KeyRound, LogOut, Menu, X } from 'lucide-react';
import type { AuthUser } from '../shared/hierarchy';

export interface SidebarNavItem {
  id: string;
  label: string;
  icon: ReactNode;
  active: boolean;
  onClick: () => void;
}

interface AppShellProps {
  user: AuthUser;
  breadcrumb: string;
  wsConnected: boolean;
  navItems: SidebarNavItem[];
  canChangePassword: boolean;
  onOpenChangePassword: () => void;
  onLogout: () => void;
  children: ReactNode;
}

export function AppShell({
  user,
  breadcrumb,
  wsConnected,
  navItems,
  canChangePassword,
  onOpenChangePassword,
  onLogout,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const roleLabel =
    user.role === 'daerah'
      ? 'Administrator Daerah'
      : user.role === 'desa'
      ? `Koordinator Desa ${user.displayName}`
      : `Petugas Kelompok · Desa ${user.desaName}`;

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#0B1F17] text-slate-100">
      <div>
        {/* Brand Header */}
        <div className="border-b border-white/10 px-6 py-5">
          <p className="font-display text-base font-semibold tracking-tight text-white whitespace-nowrap">
            BJN TIMUR
          </p>
          <p className="mt-0.5 text-xs text-emerald-200/70">
            Sistem Rekapitulasi Wilayah
          </p>
        </div>

        {/* Active Identity Block */}
        <div className="border-b border-white/10 px-6 py-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-emerald-300/70">
            Akun Aktif
          </p>
          <p className="mt-1 font-display text-sm font-semibold text-white truncate">
            {user.displayName}
          </p>
          <p className="mt-0.5 text-xs text-slate-300/80 truncate">{roleLabel}</p>
        </div>

        {/* Navigation Links */}
        <nav className="px-3 py-4 space-y-1" aria-label="Navigasi utama">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                item.onClick();
                setMobileMenuOpen(false);
              }}
              className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                item.active
                  ? 'bg-emerald-600/25 text-white'
                  : 'text-slate-300 hover:bg-white/5 hover:text-white'
              }`}
            >
              <span className={item.active ? 'text-emerald-300' : 'text-slate-400'}>
                {item.icon}
              </span>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </div>

      {/* Bottom Account Actions */}
      <div className="border-t border-white/10 px-3 py-4 space-y-1">
        <div className="px-3.5 py-2 text-xs text-slate-400">
          {wsConnected ? 'Sinkronisasi langsung aktif' : 'Menghubungkan sinkronisasi...'}
        </div>

        {canChangePassword && (
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              onOpenChangePassword();
            }}
            className="flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white whitespace-nowrap"
          >
            <KeyRound className="h-4 w-4 text-slate-400" />
            <span>Ubah Kata Sandi</span>
          </button>
        )}

        <button
          type="button"
          onClick={onLogout}
          className="flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white whitespace-nowrap"
        >
          <LogOut className="h-4 w-4 text-slate-400" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Fixed Sidebar (256px) */}
      <aside className="hidden lg:block lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw] h-full shadow-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
              aria-label="Tutup menu"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Viewport */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Contextual Top Bar */}
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-8 px-4 py-3.5 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
                aria-label="Buka menu navigasi"
              >
                <Menu className="h-5 w-5" />
              </button>
              <p className="text-sm font-medium text-slate-500 truncate">{breadcrumb}</p>
            </div>

            <div className="flex items-center gap-4 shrink-0">
              <span className="hidden sm:inline text-xs text-slate-500 whitespace-nowrap">
                {user.displayName} · {user.role.toUpperCase()}
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                Keluar
              </button>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-7 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
