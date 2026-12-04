import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import {
  ApiError,
  connectRealtimeSocket,
  fetchKelompokEntries,
  saveKelompokEntry,
  type KelompokEntriesResponse,
} from '../lib/api';
import {
  DEFAULT_MONTH,
  DEFAULT_YEAR,
  MONTHS,
  YEARS,
  formatNominal,
  formatRupiah,
  parseNominalInput,
  type AuthUser,
  type MonthName,
} from '../shared/hierarchy';

interface KelompokWorkspaceProps {
  token: string;
  user: AuthUser;
  activeSection: 'input' | 'history';
  onSectionChange: (section: 'input' | 'history') => void;
  onWsStatusChange: (connected: boolean) => void;
}

export function KelompokWorkspace({
  token,
  user,
  activeSection,
  onSectionChange,
  onWsStatusChange,
}: KelompokWorkspaceProps) {
  const [year, setYear] = useState<number>(DEFAULT_YEAR);
  const [month, setMonth] = useState<MonthName>(DEFAULT_MONTH);
  const [data, setData] = useState<KelompokEntriesResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [nominalDigits, setNominalDigits] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const syncFormFromData = useCallback((res: KelompokEntriesResponse) => {
    if (res.current && res.current.nominal !== null) {
      setNominalDigits(String(res.current.nominal));
      setNote(res.current.note || '');
    } else {
      setNominalDigits('');
      setNote('');
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchKelompokEntries(token, year, month);
      setData(res);
      syncFormFromData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat data kelompok.');
    } finally {
      setLoading(false);
    }
  }, [token, year, month, syncFormFromData]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const disconnect = connectRealtimeSocket(
      token,
      (msg) => {
        if (msg.type === 'sync:kelompok' && msg.year === year && msg.month === month) {
          setData(msg.data);
          syncFormFromData(msg.data);
        }
      },
      onWsStatusChange
    );
    return disconnect;
  }, [token, year, month, syncFormFromData, onWsStatusChange]);

  const parsedPreview = parseNominalInput(nominalDigits);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const parsed = parseNominalInput(nominalDigits);
    if (parsed === null) {
      setFeedback({
        type: 'error',
        message: 'Masukkan nilai nominal yang valid (bilangan bulat non-negatif).',
      });
      return;
    }

    setSaving(true);
    try {
      const updated = await saveKelompokEntry(token, {
        year,
        month,
        nominal: parsed,
        note: note.trim(),
      });
      setData(updated);
      syncFormFromData(updated);
      setFeedback({
        type: 'success',
        message: `Nominal ${formatRupiah(parsed)} untuk ${month} ${year} berhasil disimpan dan disinkronkan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Gagal menyimpan nominal.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleClearEntry() {
    setFeedback(null);
    setSaving(true);
    try {
      const updated = await saveKelompokEntry(token, {
        year,
        month,
        nominal: null,
        note: '',
      });
      setData(updated);
      syncFormFromData(updated);
      setFeedback({
        type: 'success',
        message: `Nominal periode ${month} ${year} dikosongkan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof ApiError ? err.message : 'Gagal menghapus nominal.',
      });
    } finally {
      setSaving(false);
    }
  }

  const totalRecordedSum = data?.history.reduce((acc, item) => acc + item.nominal, 0) ?? 0;

  return (
    <div className="space-y-7">
      {/* Header & Period Selectors */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Kelompok {user.displayName}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Desa {user.desaName} · Anda hanya dapat menginput dan melihat data milik kelompok ini.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Pilih Tahun"
            value={year}
            onChange={(e) => {
              setFeedback(null);
              setYear(Number(e.target.value));
            }}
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
            onChange={(e) => {
              setFeedback(null);
              setMonth(e.target.value as MonthName);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-emerald-800 focus:outline-none"
          >
            {MONTHS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Summary Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 rounded-xl border border-slate-200 bg-white">
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">
            Nominal Periode ({month} {year})
          </p>
          <p className="mt-2 font-mono text-2xl sm:text-3xl font-semibold tabular-nums text-emerald-800">
            {loading
              ? '...'
              : data?.current?.nominal !== null && data?.current?.nominal !== undefined
              ? formatRupiah(data.current.nominal)
              : 'Belum diisi'}
          </p>
        </div>
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">Akumulasi Inputan Saya</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {loading ? '...' : formatRupiah(totalRecordedSum)}
          </p>
        </div>
        <div className="p-6">
          <p className="text-xs font-medium text-slate-500">Total Periode Tercatat</p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {loading ? '...' : `${data?.history.length ?? 0} Bulan`}
          </p>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {activeSection === 'input' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Input Form */}
          <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 flex flex-col justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Form Input Nominal
              </h2>
              <p className="mt-1 text-xs text-slate-500">
                Perubahan otomatis terjumlahkan pada rekapitulasi Desa {user.desaName}.
              </p>

              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs">
                  <div>
                    <span className="text-slate-500">Kelompok</span>
                    <p className="mt-0.5 font-semibold text-slate-900">{user.displayName}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">Desa</span>
                    <p className="mt-0.5 font-semibold text-slate-900">{user.desaName}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">Tahun</span>
                    <p className="mt-0.5 font-mono font-semibold tabular-nums text-slate-900">
                      {year}
                    </p>
                  </div>
                  <div>
                    <span className="text-slate-500">Bulan</span>
                    <p className="mt-0.5 font-semibold text-slate-900">{month}</p>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="nominal-input"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Nominal (Rupiah)
                  </label>
                  <div className="relative mt-1.5">
                    <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-mono text-sm text-slate-500">
                      Rp
                    </span>
                    <input
                      id="nominal-input"
                      type="text"
                      inputMode="numeric"
                      value={nominalDigits ? formatNominal(Number(nominalDigits)) : ''}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/[^\d]/g, '').slice(0, 12);
                        setNominalDigits(digits);
                      }}
                      placeholder="Contoh: 1.764.000"
                      className="w-full rounded-lg border border-slate-300 pl-11 pr-3.5 py-2.5 font-mono text-base font-medium tabular-nums text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
                    Pratinjau: {parsedPreview !== null ? formatRupiah(parsedPreview) : 'Kosong'}
                  </p>
                </div>

                <div>
                  <label htmlFor="note-input" className="block text-sm font-medium text-slate-700">
                    Catatan (Opsional)
                  </label>
                  <input
                    id="note-input"
                    type="text"
                    maxLength={200}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Keterangan tambahan jika diperlukan"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                </div>

                {feedback && (
                  <p
                    className={`rounded-lg border px-3 py-2 text-xs ${
                      feedback.type === 'success'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-red-200 bg-red-50 text-red-700'
                    }`}
                  >
                    {feedback.message}
                  </p>
                )}

                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={saving || loading}
                    className="flex-1 rounded-lg bg-[#0B1F17] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    {saving ? 'Menyimpan...' : 'Simpan Nominal'}
                  </button>
                  {data?.current?.nominal !== null && data?.current?.nominal !== undefined && (
                    <button
                      type="button"
                      disabled={saving || loading}
                      onClick={handleClearEntry}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-red-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                      Kosongkan
                    </button>
                  )}
                </div>
              </form>
            </div>
          </section>

          {/* Own Recorded Entries Table */}
          <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white overflow-hidden flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Hasil Inputan Kelompok {user.displayName}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Data privat yang hanya terlihat oleh akun kelompok Anda.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSectionChange('history')}
                className="text-xs font-semibold text-emerald-800 hover:text-emerald-950 whitespace-nowrap shrink-0"
              >
                Lihat Semua
              </button>
            </div>

            {loading ? (
              <div className="p-6 space-y-3">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-10 rounded bg-slate-100" />
                ))}
              </div>
            ) : !data || data.history.length === 0 ? (
              <div className="p-10 text-center flex-1 flex flex-col justify-center">
                <p className="text-sm font-medium text-slate-900">
                  Belum ada nominal tersimpan untuk kelompok ini.
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Gunakan form di sebelah kiri untuk mencatat nominal pertama Anda.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto flex-1">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                      <th className="px-5 py-3 w-12">NO</th>
                      <th className="px-5 py-3">TAHUN</th>
                      <th className="px-5 py-3">BULAN</th>
                      <th className="px-5 py-3 text-right">NOMINAL</th>
                      <th className="px-5 py-3 text-right">AKSI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {data.history.map((item, idx) => {
                      const isCurrent = item.year === year && item.month === month;
                      return (
                        <tr
                          key={`${item.year}-${item.month}`}
                          className={`transition-colors ${
                            isCurrent ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="px-5 py-3 font-mono text-xs tabular-nums text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-5 py-3 font-mono tabular-nums text-slate-700">
                            {item.year}
                          </td>
                          <td className="px-5 py-3 font-medium text-slate-900">{item.month}</td>
                          <td className="px-5 py-3 text-right font-mono font-semibold tabular-nums text-slate-900">
                            {formatNominal(item.nominal)}
                          </td>
                          <td className="px-5 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setYear(item.year);
                                setMonth(item.month);
                                setFeedback(null);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Ubah
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Riwayat Lengkap Kelompok {user.displayName}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Seluruh catatan nominal yang pernah Anda input untuk Desa {user.desaName}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSectionChange('input')}
              className="rounded-lg bg-[#0B1F17] px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-900 whitespace-nowrap shrink-0"
            >
              Input Periode
            </button>
          </div>

          {loading ? (
            <div className="p-6 space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-10 rounded bg-slate-100" />
              ))}
            </div>
          ) : !data || data.history.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-900">Belum ada data tercatat.</p>
              <button
                type="button"
                onClick={() => onSectionChange('input')}
                className="mt-3 rounded-lg bg-[#0B1F17] px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
              >
                Catat Nominal Pertama
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                    <th className="px-5 py-3 w-14">NO</th>
                    <th className="px-5 py-3">KELOMPOK</th>
                    <th className="px-5 py-3">DESA</th>
                    <th className="px-5 py-3">TAHUN</th>
                    <th className="px-5 py-3">BULAN</th>
                    <th className="px-5 py-3 text-right">NOMINAL</th>
                    <th className="px-5 py-3">CATATAN</th>
                    <th className="px-5 py-3">DIPERBARUI</th>
                    <th className="px-5 py-3 text-right">AKSI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.history.map((item, idx) => (
                    <tr key={`${item.year}-${item.month}`} className="hover:bg-slate-50">
                      <td className="px-5 py-2.5 font-mono text-xs tabular-nums text-slate-500">
                        {idx + 1}
                      </td>
                      <td className="px-5 py-2.5 font-medium text-slate-900">{user.displayName}</td>
                      <td className="px-5 py-2.5 text-slate-600">{user.desaName}</td>
                      <td className="px-5 py-2.5 font-mono tabular-nums text-slate-700">
                        {item.year}
                      </td>
                      <td className="px-5 py-2.5 text-slate-700">{item.month}</td>
                      <td className="px-5 py-2.5 text-right font-mono font-semibold tabular-nums text-slate-900">
                        {formatRupiah(item.nominal)}
                      </td>
                      <td className="px-5 py-2.5 text-xs text-slate-600 max-w-xs truncate">
                        {item.note || '—'}
                      </td>
                      <td className="px-5 py-2.5 font-mono text-xs tabular-nums text-slate-500">
                        {new Date(item.updatedAt).toLocaleString('id-ID')}
                      </td>
                      <td className="px-5 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setYear(item.year);
                            setMonth(item.month);
                            onSectionChange('input');
                          }}
                          className="text-xs font-semibold text-emerald-800 hover:text-emerald-950"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
