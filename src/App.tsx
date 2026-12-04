import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileInput, History, LayoutDashboard, Users } from 'lucide-react';
import { AppShell, type SidebarNavItem } from './components/AppShell';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { DaerahDashboard } from './components/DaerahDashboard';
import { DesaDashboard } from './components/DesaDashboard';
import { KelompokWorkspace } from './components/KelompokWorkspace';
import { LoginView } from './components/LoginView';
import { fetchAuthStatus, fetchUnits, type AuthStatusResponse } from './lib/api';
import type { AuthUser, UnitAccountSummary } from './shared/hierarchy';

export default function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [units, setUnits] = useState<UnitAccountSummary[]>([]);
  const [bootLoading, setBootLoading] = useState<boolean>(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [wsConnected, setWsConnected] = useState<boolean>(false);

  const [kelompokSection, setKelompokSection] = useState<'input' | 'history'>('input');
  const [daerahTab, setDaerahTab] = useState<'hierarchy' | 'accounts'>('hierarchy');
  const [showChangePassword, setShowChangePassword] = useState<boolean>(false);

  const loadBootData = useCallback(async () => {
    setBootLoading(true);
    setBootError(null);
    try {
      const [statusRes, unitsRes] = await Promise.all([fetchAuthStatus(), fetchUnits()]);
      setAuthStatus(statusRes);
      setUnits(unitsRes.units);
    } catch {
      setBootError('Gagal terhubung ke server aplikasi.');
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBootData();
  }, [loadBootData]);

  const refreshUnits = useCallback(async () => {
    const [statusRes, unitsRes] = await Promise.all([fetchAuthStatus(), fetchUnits()]);
    setAuthStatus(statusRes);
    setUnits(unitsRes.units);
  }, []);

  function handleAuthenticated(newToken: string, newUser: AuthUser) {
    setToken(newToken);
    setUser(newUser);
    setKelompokSection('input');
    setDaerahTab('hierarchy');
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    setWsConnected(false);
    setShowChangePassword(false);
    void refreshUnits();
  }

  const navItems: SidebarNavItem[] = useMemo(() => {
    if (!user) return [];
    if (user.role === 'kelompok') {
      return [
        {
          id: 'input',
          label: 'Input Nominal',
          icon: <FileInput className="h-4 w-4" />,
          active: kelompokSection === 'input',
          onClick: () => setKelompokSection('input'),
        },
        {
          id: 'history',
          label: 'Riwayat Inputan',
          icon: <History className="h-4 w-4" />,
          active: kelompokSection === 'history',
          onClick: () => setKelompokSection('history'),
        },
      ];
    }
    if (user.role === 'desa') {
      return [
        {
          id: 'desa-summary',
          label: `Rekapitulasi ${user.displayName}`,
          icon: <LayoutDashboard className="h-4 w-4" />,
          active: true,
          onClick: () => {},
        },
      ];
    }
    return [
      {
        id: 'hierarchy',
        label: 'Rekapitulasi Hirarki',
        icon: <LayoutDashboard className="h-4 w-4" />,
        active: daerahTab === 'hierarchy',
        onClick: () => setDaerahTab('hierarchy'),
      },
      {
        id: 'accounts',
        label: 'Kelola Akun Wilayah',
        icon: <Users className="h-4 w-4" />,
        active: daerahTab === 'accounts',
        onClick: () => setDaerahTab('accounts'),
      },
    ];
  }, [user, kelompokSection, daerahTab]);

  const breadcrumb = useMemo(() => {
    if (!user) return '';
    if (user.role === 'kelompok') {
      return `Desa ${user.desaName} / Kelompok ${user.displayName} / ${
        kelompokSection === 'input' ? 'Input Nominal' : 'Riwayat Inputan'
      }`;
    }
    if (user.role === 'desa') {
      return `Daerah BJN TIMUR / Desa ${user.displayName} / Rekapitulasi`;
    }
    return `Daerah ${user.displayName} / ${
      daerahTab === 'hierarchy' ? 'Rekapitulasi Hirarki' : 'Kelola Akun Wilayah'
    }`;
  }, [user, kelompokSection, daerahTab]);

  if (bootLoading) {
    return (
      <div className="min-h-screen bg-slate-100/70 flex items-center justify-center px-4">
        <div className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-6 text-center">
          <p className="text-sm font-medium text-slate-900">Memuat Sistem Rekapitulasi...</p>
        </div>
      </div>
    );
  }

  if (bootError || !authStatus) {
    return (
      <div className="min-h-screen bg-slate-100/70 flex items-center justify-center px-4">
        <div className="w-full max-w-md rounded-xl border border-red-200 bg-white p-6 text-center space-y-3">
          <p className="text-sm font-semibold text-red-700">
            {bootError ?? 'Konfigurasi server tidak tersedia.'}
          </p>
          <button
            type="button"
            onClick={() => void loadBootData()}
            className="rounded-lg bg-[#0B1F17] px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
          >
            Muat Ulang
          </button>
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return (
      <LoginView
        authStatus={authStatus}
        units={units}
        onAuthenticated={handleAuthenticated}
        onRefreshUnits={refreshUnits}
      />
    );
  }

  const canChangeOwnPassword = !(user.role === 'daerah' && authStatus.hasEnvDaerahPasscode);

  return (
    <AppShell
      user={user}
      breadcrumb={breadcrumb}
      wsConnected={wsConnected}
      navItems={navItems}
      canChangePassword={canChangeOwnPassword}
      onOpenChangePassword={() => setShowChangePassword(true)}
      onLogout={handleLogout}
    >
      {user.role === 'kelompok' && (
        <KelompokWorkspace
          token={token}
          user={user}
          activeSection={kelompokSection}
          onSectionChange={setKelompokSection}
          onWsStatusChange={setWsConnected}
        />
      )}

      {user.role === 'desa' && (
        <DesaDashboard token={token} user={user} onWsStatusChange={setWsConnected} />
      )}

      {user.role === 'daerah' && (
        <DaerahDashboard
          token={token}
          user={user}
          activeTab={daerahTab}
          onTabChange={setDaerahTab}
          onWsStatusChange={setWsConnected}
        />
      )}

      {showChangePassword && (
        <ChangePasswordModal
          token={token}
          displayName={user.displayName}
          onClose={() => setShowChangePassword(false)}
        />
      )}
    </AppShell>
  );
}
