import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Download, KeyRound, Search } from 'lucide-react';
import {
  ApiError,
  adminSetAccountPassword,
  adminUpdateActivationPin,
  connectRealtimeSocket,
  fetchDaerahAccounts,
  fetchDaerahDashboard,
  type DaerahAccountsResponse,
  type DaerahDashboardResponse,
} from '../lib/api';
import {
  DEFAULT_MONTH,
  DEFAULT_YEAR,
  DESA_LIST,
  MONTHS,
  YEARS,
  formatNominal,
  formatRupiah,
  type AuthUser,
  type MonthName,
  type UnitAccountSummary,
} from '../shared/hierarchy';

interface DaerahDashboardProps {
  token: string;
  user: AuthUser;
  activeTab: 'hierarchy' | 'accounts';
  onTabChange: (tab: 'hierarchy' | 'accounts') => void;
  onWsStatusChange: (connected: boolean) => void;
}

export function DaerahDashboard({
  token,
  user,
  activeTab,
  onTabChange,
  onWsStatusChange,
}: DaerahDashboardProps) {
  const [year, setYear] = useState<number>(DEFAULT_YEAR);
  const [month, setMonth] = useState<MonthName>(DEFAULT_MONTH);
  const [desaFilter, setDesaFilter] = useState<string>('all');
  const [fillFilter, setFillFilter] = useState<'all' | 'filled' | 'empty'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [data, setData] = useState<DaerahDashboardResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const [accountsData, setAccountsData] = useState<DaerahAccountsResponse | null>(null);
  const [accountsLoading, setAccountsLoading] = useState<boolean>(false);
  const [accountFilter, setAccountFilter] = useState<'all' | 'desa' | 'kelompok'>('all');
  const [editingAccount, setEditingAccount] = useState<UnitAccountSummary | null>(null);
  const [newAccountPassword, setNewAccountPassword] = useState<string>('');
  const [pinInput, setPinInput] = useState<string>('');
  const [adminMessage, setAdminMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchDaerahDashboard(token, year, month);
      setData(res);
      setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat rekapitulasi daerah.');
    } finally {
      setLoading(false);
    }
  }, [token, year, month]);

  const loadAccounts = useCallback(async () => {
    setAccountsLoading(true);
    try {
      const res = await fetchDaerahAccounts(token);
      setAccountsData(res);
    } catch (err) {
      setAdminMessage({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Gagal memuat daftar akun.',
      });
    } finally {
      setAccountsLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (activeTab === 'accounts') {
      void loadAccounts();
    }
  }, [activeTab, loadAccounts]);

  useEffect(() => {
    const disconnect = connectRealtimeSocket(
      token,
      (msg) => {
        if (msg.type === 'sync:daerah' && msg.year === year && msg.month === month) {
          setData(msg.data);
          setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
        }
      },
      onWsStatusChange
    );
    return disconnect;
  }, [token, year, month, onWsStatusChange]);

  const filteredKelompokRows = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.kelompokRows.filter((row) => {
      if (desaFilter !== 'all' && row.desaId !== desaFilter) {
        return false;
      }
      if (fillFilter === 'filled' && row.nominal === null) {
        return false;
      }
      if (fillFilter === 'empty' && row.nominal !== null) {
        return false;
      }
      if (
        q &&
        !row.kelompokName.toLowerCase().includes(q) &&
        !row.desaName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data, desaFilter, fillFilter, searchQuery]);

  const filteredKelompokSum = useMemo(() => {
    return filteredKelompokRows.reduce((sum, r) => sum + (r.nominal ?? 0), 0);
  }, [filteredKelompokRows]);

  const rankedDesas = useMemo(() => {
    if (!data) return [];
    return [...data.desaSummaries].sort((a, b) => b.nominal - a.nominal);
  }, [data]);

  const completionPct = useMemo(() => {
    if (!data || data.daerahSummary.totalKelompok === 0) return 0;
    return Math.round(
      (data.daerahSummary.filledKelompok / data.daerahSummary.totalKelompok) * 100
    );
  }, [data]);

  function handleExportCsv() {
    if (!data) return;
    const lines: string[] = [
      'TINGKAT,NO,NAMA,DESA,TAHUN,BULAN,NOMINAL',
      `DAERAH,${data.daerahSummary.no},"${data.daerahSummary.daerahName}",-,${year},${month},${data.daerahSummary.nominal}`,
      ...data.desaSummaries.map(
        (d) => `DESA,${d.no},"${d.desaName}","${d.desaName}",${d.year},${d.month},${d.nominal}`
      ),
      ...data.kelompokRows.map(
        (k) =>
          `KELOMPOK,${k.no},"${k.kelompokName}","${k.desaName}",${k.year},${k.month},${k.nominal ?? ''}`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rekapitulasi-bjn-timur-${year}-${month.toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleSetAccountPassword(e: FormEvent) {
    e.preventDefault();
    if (!editingAccount) return;
    setAdminMessage(null);
    try {
      await adminSetAccountPassword(token, editingAccount.username, newAccountPassword);
      setAdminMessage({
        type: 'success',
        text: `Kata sandi untuk ${editingAccount.displayName} berhasil diperbarui.`,
      });
      setEditingAccount(null);
      setNewAccountPassword('');
      await loadAccounts();
    } catch (err) {
      setAdminMessage({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Gagal memperbarui kata sandi.',
      });
    }
  }

  async function handleResetAccountToUnclaimed(account: UnitAccountSummary) {
    setAdminMessage(null);
    try {
      await adminSetAccountPassword(token, account.username, null);
      setAdminMessage({
        type: 'success',
        text: `Akses ${account.displayName} direset ke status Belum Aktivasi.`,
      });
      await loadAccounts();
    } catch (err) {
      setAdminMessage({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Gagal mereset akun.',
      });
    }
  }

  async function handleSavePin(clearPin: boolean) {
    setAdminMessage(null);
    try {
      const res = await adminUpdateActivationPin(token, clearPin ? null : pinInput.trim());
      setPinInput('');
      setAdminMessage({
        type: 'success',
        text: res.hasActivationPin
          ? 'PIN Aktivasi awal berhasil diperbarui.'
          : 'PIN Aktivasi awal dihapus (aktivasi akun terbuka).',
      });
      await loadAccounts();
    } catch (err) {
      setAdminMessage({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Gagal menyimpan PIN aktivasi.',
      });
    }
  }

  const visibleAccounts = useMemo(() => {
    if (!accountsData) return [];
    return accountsData.accounts.filter((a) => {
      if (a.role === 'daerah') return false;
      if (accountFilter !== 'all' && a.role !== accountFilter) return false;
      return true;
    });
  }, [accountsData, accountFilter]);

  return (
    <div className="space-y-7">
      {/* Page Title & Toolbar */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 text-balance">
            {activeTab === 'hierarchy'
              ? `Rekapitulasi Daerah ${user.displayName}`
              : 'Manajemen Akun Wilayah'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {activeTab === 'hierarchy'
              ? 'Agregasi real-time dari 29 kelompok dan 4 desa dalam lingkup Daerah BJN TIMUR.'
              : 'Kelola status aktivasi dan kata sandi untuk 4 akun Desa dan 29 akun Kelompok.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {activeTab === 'hierarchy' ? (
            <>
              <select
                aria-label="Pilih Tahun"
                value={year}
                onChange={(e) => setYear(Number(e.target.value))}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-emerald-800 focus:outline-none"
              >
                {YEARS.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>

              <select
                aria-label="Pilih Bulan"
                value={month}
                onChange={(e) => setMonth(e.target.value as MonthName)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-emerald-800 focus:outline-none"
              >
                {MONTHS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={!data}
                className="inline-flex items-center gap-2 rounded-lg bg-[#0B1F17] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Download className="h-4 w-4" />
                Unduh CSV
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onTabChange('hierarchy')}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              Kembali ke Rekapitulasi
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {activeTab === 'hierarchy' ? (
        <div className="space-y-7">
          {/* Executive KPI Strip */}
          <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 rounded-xl border border-slate-200 bg-white">
            <div className="p-6">
              <p className="text-xs font-medium text-slate-500">
                Total Nominal Daerah ({month} {year})
              </p>
              <p className="mt-2 font-mono text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums text-emerald-800">
                {loading ? '...' : formatRupiah(data?.daerahSummary.nominal ?? 0)}
              </p>
            </div>

            <div className="p-6">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                <span>Kelengkapan Kelompok</span>
                <span className="font-mono tabular-nums text-slate-700">{completionPct}%</span>
              </div>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {loading
                  ? '...'
                  : `${data?.daerahSummary.filledKelompok ?? 0} / ${data?.daerahSummary.totalKelompok ?? 29}`}
              </p>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-700 transition-all duration-300"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </div>

            <div className="p-6">
              <p className="text-xs font-medium text-slate-500">Desa Berkontribusi</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {loading
                  ? '...'
                  : `${data?.daerahSummary.filledDesa ?? 0} / ${data?.daerahSummary.totalDesa ?? 4}`}
              </p>
              <p className="mt-2 text-xs text-slate-500">SELATAN, TLOGOAGUNG, BAURENO, DAMPET</p>
            </div>

            <div className="p-6">
              <p className="text-xs font-medium text-slate-500">Pembaruan Terakhir</p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
                {lastSyncedAt ?? '—'}
              </p>
              <p className="mt-2 text-xs text-slate-500">Otomatis saat ada input masuk</p>
            </div>
          </section>

          {/* 2-Column Analytical Split: Contribution Chart + Tier 3 & Tier 2 Ledger */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Contribution Visual Breakdown */}
            <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Kontribusi Nominal Per Desa
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Proporsi akumulasi masing-masing desa terhadap total Daerah {user.displayName}.
                </p>

                <div className="mt-6 space-y-5">
                  {loading || !data ? (
                    <div className="space-y-4">
                      {[1, 2, 3, 4].map((i) => (
                        <div key={i} className="h-10 rounded bg-slate-100" />
                      ))}
                    </div>
                  ) : (
                    rankedDesas.map((desa) => {
                      const total = data.daerahSummary.nominal;
                      const pct = total > 0 ? Math.round((desa.nominal / total) * 1000) / 10 : 0;
                      const isSelected = desaFilter === desa.desaId;
                      return (
                        <button
                          key={desa.desaId}
                          type="button"
                          onClick={() =>
                            setDesaFilter((prev) => (prev === desa.desaId ? 'all' : desa.desaId))
                          }
                          className={`w-full text-left rounded-lg p-2.5 -mx-2.5 transition-colors ${
                            isSelected ? 'bg-emerald-50/80' : 'hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-baseline justify-between gap-3">
                            <span className="text-sm font-semibold text-slate-900">
                              {desa.desaName}
                            </span>
                            <span className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                              {formatRupiah(desa.nominal)}
                            </span>
                          </div>
                          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                isSelected ? 'bg-emerald-800' : 'bg-emerald-600'
                              }`}
                              style={{ width: `${Math.min(100, pct)}%` }}
                            />
                          </div>
                          <div className="mt-1.5 flex items-center justify-between text-xs text-slate-500">
                            <span>
                              {desa.filledCount} dari {desa.totalKelompok} kelompok terisi
                            </span>
                            <span className="font-mono tabular-nums">{pct.toFixed(1)}%</span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="mt-6 border-t border-slate-100 pt-4 text-xs text-slate-500">
                Klik salah satu desa di atas untuk menyaring tabel kelompok di bawah.
              </div>
            </section>

            {/* Tier 3 (Daerah) & Tier 2 (Desa) Summary Tables */}
            <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col">
              <div className="border-b border-slate-200 px-6 py-4 flex items-center justify-between">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Rekapitulasi Tingkat Daerah &amp; Desa
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Struktur penjumlahan berjenjang periode {month} {year}.
                  </p>
                </div>
                {desaFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setDesaFilter('all')}
                    className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap shrink-0"
                  >
                    Reset Filter Desa
                  </button>
                )}
              </div>

              {/* Tier 3: Daerah Table */}
              <div className="overflow-x-auto border-b border-slate-200">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                      <th className="px-5 py-2.5 w-14">NO</th>
                      <th className="px-5 py-2.5">DAERAH</th>
                      <th className="px-5 py-2.5">TAHUN</th>
                      <th className="px-5 py-2.5">BULAN</th>
                      <th className="px-5 py-2.5 text-right">NOMINAL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading || !data ? (
                      <tr>
                        <td colSpan={5} className="px-5 py-5 text-center text-slate-500">
                          Memuat data daerah...
                        </td>
                      </tr>
                    ) : (
                      <tr className="bg-emerald-50/60 font-semibold text-slate-900">
                        <td className="px-5 py-3.5 font-mono tabular-nums">
                          {data.daerahSummary.no}
                        </td>
                        <td className="px-5 py-3.5">{data.daerahSummary.daerahName}</td>
                        <td className="px-5 py-3.5 font-mono tabular-nums">
                          {data.daerahSummary.year}
                        </td>
                        <td className="px-5 py-3.5">{data.daerahSummary.month}</td>
                        <td className="px-5 py-3.5 text-right font-mono text-base font-bold tabular-nums text-emerald-800">
                          {formatRupiah(data.daerahSummary.nominal)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Tier 2: Desa Table */}
              <div className="overflow-x-auto flex-1">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                      <th className="px-5 py-2.5 w-14">NO</th>
                      <th className="px-5 py-2.5">DESA</th>
                      <th className="px-5 py-2.5">TAHUN</th>
                      <th className="px-5 py-2.5">BULAN</th>
                      <th className="px-5 py-2.5">TERISI</th>
                      <th className="px-5 py-2.5 text-right">NOMINAL</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {loading || !data ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-6 text-center text-slate-500">
                          Memuat data desa...
                        </td>
                      </tr>
                    ) : (
                      data.desaSummaries.map((desa) => {
                        const isSelected = desaFilter === desa.desaId;
                        return (
                          <tr
                            key={desa.desaId}
                            onClick={() =>
                              setDesaFilter((prev) => (prev === desa.desaId ? 'all' : desa.desaId))
                            }
                            className={`cursor-pointer transition-colors ${
                              isSelected ? 'bg-emerald-50' : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-500">
                              {desa.no}
                            </td>
                            <td className="px-5 py-3 font-semibold text-slate-900">
                              {desa.desaName}
                            </td>
                            <td className="px-5 py-3 font-mono tabular-nums text-slate-700">
                              {desa.year}
                            </td>
                            <td className="px-5 py-3 text-slate-700">{desa.month}</td>
                            <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-600">
                              {desa.filledCount}/{desa.totalKelompok}
                            </td>
                            <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                              {formatRupiah(desa.nominal)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Tier 1: Full 29 Kelompok Ledger */}
          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-6 py-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Rincian Data Tingkat Kelompok ({filteredKelompokRows.length})
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Seluruh nominal yang diinput langsung oleh masing-masing petugas kelompok.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {/* Status Segmented Filter */}
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
                  {(
                    [
                      { id: 'all', label: 'Semua' },
                      { id: 'filled', label: 'Terisi' },
                      { id: 'empty', label: 'Kosong' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFillFilter(opt.id)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        fillFilter === opt.id
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <select
                  aria-label="Filter Desa"
                  value={desaFilter}
                  onChange={(e) => setDesaFilter(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 focus:border-emerald-800 focus:outline-none"
                >
                  <option value="all">Semua Desa</option>
                  {DESA_LIST.map((d) => (
                    <option key={d.id} value={d.id}>
                      Desa {d.name}
                    </option>
                  ))}
                </select>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari kelompok..."
                    className="w-44 rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-emerald-800 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    <th className="px-5 py-3 w-14">NO</th>
                    <th className="px-5 py-3">KELOMPOK</th>
                    <th className="px-5 py-3">DESA</th>
                    <th className="px-5 py-3">TAHUN</th>
                    <th className="px-5 py-3">BULAN</th>
                    <th className="px-5 py-3">STATUS</th>
                    <th className="px-5 py-3 text-right">NOMINAL</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {loading || !data ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                        Memuat rincian kelompok...
                      </td>
                    </tr>
                  ) : filteredKelompokRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-slate-500">
                        Tidak ada data kelompok yang sesuai dengan filter.
                      </td>
                    </tr>
                  ) : (
                    filteredKelompokRows.map((row) => (
                      <tr
                        key={row.kelompokId}
                        className={`transition-colors ${
                          row.nominal !== null ? 'bg-emerald-50/25' : 'bg-white'
                        } hover:bg-slate-50`}
                      >
                        <td className="px-5 py-2.5 font-mono text-xs tabular-nums text-slate-500">
                          {row.no}
                        </td>
                        <td className="px-5 py-2.5 font-medium text-slate-900">
                          {row.kelompokName}
                        </td>
                        <td className="px-5 py-2.5 text-slate-600">{row.desaName}</td>
                        <td className="px-5 py-2.5 font-mono tabular-nums text-slate-700">
                          {row.year}
                        </td>
                        <td className="px-5 py-2.5 text-slate-700">{row.month}</td>
                        <td className="px-5 py-2.5 text-xs">
                          <span
                            className={
                              row.nominal !== null
                                ? 'font-medium text-emerald-800'
                                : 'text-slate-400'
                            }
                          >
                            {row.nominal !== null ? 'Terisi' : 'Belum diisi'}
                          </span>
                        </td>
                        <td className="px-5 py-2.5 text-right font-mono tabular-nums text-slate-900">
                          {row.nominal !== null ? (
                            <span className="font-semibold">{formatNominal(row.nominal)}</span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                {data && filteredKelompokRows.length > 0 && (
                  <tfoot>
                    <tr className="border-t border-slate-300 bg-slate-50 font-semibold text-slate-900">
                      <td
                        colSpan={6}
                        className="px-5 py-3 text-right text-xs uppercase tracking-wider text-slate-600"
                      >
                        Subtotal Tampilan ({filteredKelompokRows.length} Kelompok)
                      </td>
                      <td className="px-5 py-3 text-right font-mono tabular-nums text-emerald-800">
                        {formatRupiah(filteredKelompokSum)}
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </section>
        </div>
      ) : (
        /* Admin Account Management Tab */
        <div className="space-y-6">
          {adminMessage && (
            <div
              className={`rounded-xl border px-4 py-3 text-sm ${
                adminMessage.type === 'success'
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-red-200 bg-red-50 text-red-700'
              }`}
            >
              {adminMessage.text}
            </div>
          )}

          <section className="rounded-xl border border-slate-200 bg-white p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  PIN Aktivasi Awal Akun Kelompok &amp; Desa
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Status saat ini:{' '}
                  <span className="font-semibold text-slate-900">
                    {accountsData?.hasActivationPin
                      ? 'Aktif (Wajib memasukkan PIN saat klaim akun baru)'
                      : 'Tidak disetel (Petugas dapat langsung membuat kata sandi saat klaim pertama)'}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={pinInput}
                  onChange={(e) => setPinInput(e.target.value)}
                  placeholder="PIN baru (4–32 karakter)"
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleSavePin(false)}
                  disabled={pinInput.trim().length < 4}
                  className="rounded-lg bg-[#0B1F17] px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  Simpan PIN
                </button>
                {accountsData?.hasActivationPin && (
                  <button
                    type="button"
                    onClick={() => void handleSavePin(true)}
                    className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
                  >
                    Hapus PIN
                  </button>
                )}
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="border-b border-slate-200 px-6 py-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Daftar Akun Wilayah (4 Desa &amp; 29 Kelompok)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Tetapkan kata sandi langsung atau reset akses jika petugas lupa kata sandi.
                </p>
              </div>

              <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
                {(
                  [
                    { id: 'all', label: 'Semua (33)' },
                    { id: 'desa', label: 'Desa (4)' },
                    { id: 'kelompok', label: 'Kelompok (29)' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setAccountFilter(t.id)}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      accountFilter === t.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    <th className="px-5 py-3">TINGKAT</th>
                    <th className="px-5 py-3">NAMA WILAYAH</th>
                    <th className="px-5 py-3">DESA</th>
                    <th className="px-5 py-3">USERNAME</th>
                    <th className="px-5 py-3">STATUS</th>
                    <th className="px-5 py-3 text-right">KELOLA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {accountsLoading ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                        Memuat daftar akun...
                      </td>
                    </tr>
                  ) : (
                    visibleAccounts.map((acc) => (
                      <tr key={acc.username} className="hover:bg-slate-50">
                        <td className="px-5 py-2.5 text-xs font-semibold uppercase text-slate-600">
                          {acc.role}
                        </td>
                        <td className="px-5 py-2.5 font-medium text-slate-900">
                          {acc.displayName}
                        </td>
                        <td className="px-5 py-2.5 text-slate-600">{acc.desaName ?? '—'}</td>
                        <td className="px-5 py-2.5 font-mono text-xs text-slate-700">
                          {acc.username}
                        </td>
                        <td className="px-5 py-2.5 text-xs">
                          <span
                            className={
                              acc.isActivated
                                ? 'font-medium text-emerald-800'
                                : 'font-medium text-amber-700'
                            }
                          >
                            {acc.isActivated ? 'Aktif' : 'Belum Aktivasi'}
                          </span>
                        </td>
                        <td className="px-5 py-2.5 text-right space-x-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingAccount(acc);
                              setNewAccountPassword('');
                              setAdminMessage(null);
                            }}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Atur Sandi
                          </button>
                          {acc.isActivated && (
                            <button
                              type="button"
                              onClick={() => void handleResetAccountToUnclaimed(acc)}
                              className="text-xs font-medium text-slate-500 hover:text-red-700"
                            >
                              Reset
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {editingAccount && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
              role="dialog"
              aria-modal="true"
            >
              <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  Atur Kata Sandi — {editingAccount.displayName}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Username: <span className="font-mono">{editingAccount.username}</span> (
                  {editingAccount.role.toUpperCase()})
                </p>

                <form onSubmit={handleSetAccountPassword} className="mt-4 space-y-4">
                  <div>
                    <label
                      htmlFor="admin-set-pw"
                      className="block text-sm font-medium text-slate-700"
                    >
                      Kata Sandi Baru
                    </label>
                    <input
                      id="admin-set-pw"
                      type="password"
                      required
                      minLength={6}
                      value={newAccountPassword}
                      onChange={(e) => setNewAccountPassword(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setEditingAccount(null)}
                      className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      className="rounded-lg bg-[#0B1F17] px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-900"
                    >
                      Simpan Sandi
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
