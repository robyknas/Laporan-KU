import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  ApiError,
  connectRealtimeSocket,
  fetchDesaDashboard,
  type DesaDashboardResponse,
} from '../lib/api';
import {
  DEFAULT_MONTH,
  DEFAULT_YEAR,
  MONTHS,
  YEARS,
  formatNominal,
  formatRupiah,
  type AuthUser,
  type MonthName,
} from '../shared/hierarchy';

interface DesaDashboardProps {
  token: string;
  user: AuthUser;
  onWsStatusChange: (connected: boolean) => void;
}

export function DesaDashboard({ token, user, onWsStatusChange }: DesaDashboardProps) {
  const [year, setYear] = useState<number>(DEFAULT_YEAR);
  const [month, setMonth] = useState<MonthName>(DEFAULT_MONTH);
  const [data, setData] = useState<DesaDashboardResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchDesaDashboard(token, year, month);
      setData(res);
      setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat rekapitulasi desa.');
    } finally {
      setLoading(false);
    }
  }, [token, year, month]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const disconnect = connectRealtimeSocket(
      token,
      (msg) => {
        if (msg.type === 'sync:desa' && msg.year === year && msg.month === month) {
          setData(msg.data);
          setLastSyncedAt(new Date().toLocaleTimeString('id-ID'));
        }
      },
      onWsStatusChange
    );
    return disconnect;
  }, [token, year, month, onWsStatusChange]);

  const completionPct = useMemo(() => {
    if (!data || data.desaSummary.totalKelompok === 0) return 0;
    return Math.round((data.desaSummary.filledCount / data.desaSummary.totalKelompok) * 100);
  }, [data]);

  const rankedKelompoks = useMemo(() => {
    if (!data) return [];
    return [...data.kelompokRows].sort((a, b) => (b.nominal ?? 0) - (a.nominal ?? 0));
  }, [data]);

  function handleExportCsv() {
    if (!data) return;
    const lines: string[] = [
      'TINGKAT,NO,NAMA,DESA,TAHUN,BULAN,NOMINAL',
      `DESA,${data.desaSummary.no},"${data.desaSummary.desaName}","${data.desaSummary.desaName}",${year},${month},${data.desaSummary.nominal}`,
      ...data.kelompokRows.map(
        (k) =>
          `KELOMPOK,${k.no},"${k.kelompokName}","${k.desaName}",${k.year},${k.month},${k.nominal ?? ''}`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `rekap-desa-${user.unitId}-${year}-${month.toLowerCase()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-7">
      {/* Header & Period Controls */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Rekapitulasi Desa {user.displayName}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Penjumlahan otomatis real-time dari seluruh kelompok di Desa {user.displayName}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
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
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Executive Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 rounded-xl border border-slate-200 bg-white">
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">
            Total Nominal Desa ({month} {year})
          </p>
          <p className="mt-2 font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-emerald-800">
            {loading ? '...' : formatRupiah(data?.desaSummary.nominal ?? 0)}
          </p>
        </div>
        <div className="p-6">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Kelompok Terisi</span>
            <span className="font-mono tabular-nums text-slate-700">{completionPct}%</span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {loading
              ? '...'
              : `${data?.desaSummary.filledCount ?? 0} / ${data?.desaSummary.totalKelompok ?? 0}`}
          </p>
          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-emerald-700 transition-all duration-300"
              style={{ width: `${completionPct}%` }}
            />
          </div>
        </div>
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">Pembaruan Terakhir</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {lastSyncedAt ?? '—'}
          </p>
          <p className="mt-2 text-xs text-slate-500">Tersinkronisasi otomatis</p>
        </div>
      </section>

      {/* 2-Column Analytical Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Contribution Breakdown */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Kontribusi Per Kelompok
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Peringkat nominal kelompok pada Desa {user.displayName}.
          </p>

          <div className="mt-5 space-y-4">
            {loading || !data ? (
              <div className="space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-8 rounded bg-slate-100" />
                ))}
              </div>
            ) : (
              rankedKelompoks.map((row) => {
                const total = data.desaSummary.nominal;
                const val = row.nominal ?? 0;
                const pct = total > 0 ? Math.round((val / total) * 1000) / 10 : 0;
                return (
                  <div key={row.kelompokId}>
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-900">{row.kelompokName}</span>
                      <span className="font-mono font-semibold tabular-nums text-slate-800">
                        {row.nominal !== null ? formatRupiah(row.nominal) : 'Belum diisi'}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full rounded-full bg-emerald-700 transition-all duration-300"
                        style={{ width: `${Math.min(100, pct)}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Right: Desa Summary + Kelompok Ledger */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Rekapitulasi &amp; Rincian Kelompok — Desa {user.displayName}
            </h2>
          </div>

          {/* Tier 2 Desa Row */}
          <div className="overflow-x-auto border-b border-slate-200">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                  <th className="px-5 py-2.5 w-14">NO</th>
                  <th className="px-5 py-2.5">DESA</th>
                  <th className="px-5 py-2.5">TAHUN</th>
                  <th className="px-5 py-2.5">BULAN</th>
                  <th className="px-5 py-2.5 text-right">NOMINAL</th>
                </tr>
              </thead>
              <tbody>
                {loading || !data ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-4 text-center text-slate-500">
                      Memuat data desa...
                    </td>
                  </tr>
                ) : (
                  <tr className="bg-emerald-50/60 font-semibold text-slate-900">
                    <td className="px-5 py-3 font-mono tabular-nums">1</td>
                    <td className="px-5 py-3">{data.desaSummary.desaName}</td>
                    <td className="px-5 py-3 font-mono tabular-nums">{data.desaSummary.year}</td>
                    <td className="px-5 py-3">{data.desaSummary.month}</td>
                    <td className="px-5 py-3 text-right font-mono text-base font-bold tabular-nums text-emerald-800">
                      {formatRupiah(data.desaSummary.nominal)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Tier 1 Kelompok Rows */}
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                  <th className="px-5 py-2.5 w-14">NO</th>
                  <th className="px-5 py-2.5">KELOMPOK</th>
                  <th className="px-5 py-2.5">TAHUN</th>
                  <th className="px-5 py-2.5">BULAN</th>
                  <th className="px-5 py-2.5 text-right">NOMINAL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {loading || !data ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-slate-500">
                      Memuat daftar kelompok...
                    </td>
                  </tr>
                ) : (
                  data.kelompokRows.map((row) => (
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
                      <td className="px-5 py-2.5 font-mono tabular-nums text-slate-700">
                        {row.year}
                      </td>
                      <td className="px-5 py-2.5 text-slate-700">{row.month}</td>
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
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
