import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import {
  activateUnitAccount,
  ApiError,
  bootstrapDaerah,
  loginAccount,
  type AuthStatusResponse,
} from '../lib/api';
import { DESA_LIST, type AuthUser, type UnitAccountSummary, type UserRole } from '../shared/hierarchy';

interface LoginViewProps {
  authStatus: AuthStatusResponse;
  units: UnitAccountSummary[];
  onAuthenticated: (token: string, user: AuthUser) => void;
  onRefreshUnits: () => Promise<void>;
}

export function LoginView({
  authStatus,
  units,
  onAuthenticated,
  onRefreshUnits,
}: LoginViewProps) {
  const [selectedRole, setSelectedRole] = useState<UserRole>('kelompok');
  const [desaFilter, setDesaFilter] = useState<string>('all');
  const [selectedUsername, setSelectedUsername] = useState<string>('pacing1');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [activationPin, setActivationPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [bootstrapPassword, setBootstrapPassword] = useState('');
  const [bootstrapConfirm, setBootstrapConfirm] = useState('');
  const [bootstrapPin, setBootstrapPin] = useState('');

  const filteredUnits = useMemo(() => {
    return units.filter((u) => {
      if (u.role !== selectedRole) return false;
      if (selectedRole === 'kelompok' && desaFilter !== 'all') {
        return u.desaId === desaFilter;
      }
      return true;
    });
  }, [units, selectedRole, desaFilter]);

  useEffect(() => {
    if (filteredUnits.length > 0 && !filteredUnits.some((u) => u.username === selectedUsername)) {
      setSelectedUsername(filteredUnits[0].username);
    }
  }, [filteredUnits, selectedUsername]);

  const activeUnit = useMemo(
    () => units.find((u) => u.username === selectedUsername) ?? null,
    [units, selectedUsername]
  );

  const isClaimMode = Boolean(activeUnit && !activeUnit.isActivated && activeUnit.role !== 'daerah');

  function handleRoleChange(role: UserRole) {
    setSelectedRole(role);
    setError(null);
    setPassword('');
    setConfirmPassword('');
    setActivationPin('');
    if (role === 'daerah') {
      setSelectedUsername('bjntimur');
    } else if (role === 'desa') {
      const firstDesa = units.find((u) => u.role === 'desa');
      if (firstDesa) setSelectedUsername(firstDesa.username);
    } else {
      const firstKelompok = units.find((u) => u.role === 'kelompok');
      if (firstKelompok) setSelectedUsername(firstKelompok.username);
    }
  }

  async function handleBootstrapSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (bootstrapPassword.length < 6) {
      setError('Kata sandi Admin Daerah minimal 6 karakter.');
      return;
    }
    if (bootstrapPassword !== bootstrapConfirm) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }
    if (bootstrapPin.trim().length > 0 && bootstrapPin.trim().length < 4) {
      setError('PIN Aktivasi awal minimal 4 karakter jika diisi.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await bootstrapDaerah(bootstrapPassword, bootstrapPin.trim() || undefined);
      await onRefreshUnits();
      onAuthenticated(result.token, result.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengaktifkan sistem.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLoginOrActivate(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!activeUnit) {
      setError('Silakan pilih unit wilayah terlebih dahulu.');
      return;
    }

    if (isClaimMode) {
      if (password.length < 6) {
        setError('Kata sandi baru minimal 6 karakter.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Konfirmasi kata sandi tidak cocok.');
        return;
      }
      setSubmitting(true);
      try {
        const result = await activateUnitAccount(
          activeUnit.username,
          password,
          activationPin.trim() || undefined
        );
        await onRefreshUnits();
        onAuthenticated(result.token, result.user);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Gagal mengaktivasi akun.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      const result = await loginAccount(activeUnit.username, password);
      onAuthenticated(result.token, result.user);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'NOT_ACTIVATED') {
        await onRefreshUnits();
      }
      setError(err instanceof ApiError ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100/70 flex flex-col justify-center px-4 py-10 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm items-stretch">
        {/* Left Deep Pine Showcase Panel */}
        <section className="lg:col-span-5 bg-[#0B1F17] text-slate-100 p-8 sm:p-10 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium tracking-wide text-emerald-300/90">
              Portal Pelaporan &amp; Rekapitulasi Nominal
            </p>
            <h1 className="mt-3 font-display text-2xl sm:text-3xl font-bold tracking-tight text-white text-balance">
              Dasbor Hirarki Wilayah BJN TIMUR
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300/90">
              Penginputan nominal terdesentralisasi per kelompok dengan penjumlahan otomatis dan
              pemantauan langsung di tingkat Desa hingga Daerah.
            </p>

            {/* Architectural 3-Tier Hierarchy Diagram */}
            <div className="mt-8 border-t border-white/10 pt-6 space-y-5">
              <div className="flex items-start gap-3.5">
                <span className="mt-0.5 font-mono text-xs font-semibold text-emerald-300">01</span>
                <div>
                  <h2 className="text-sm font-semibold text-white">Tingkat Kelompok (29 Akun)</h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-300/80">
                    Akses terisolasi per kelompok. Petugas hanya menginput dan melihat riwayat
                    nominal kelompoknya sendiri.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <span className="mt-0.5 font-mono text-xs font-semibold text-emerald-300">02</span>
                <div>
                  <h2 className="text-sm font-semibold text-white">Tingkat Desa (4 Akun)</h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-300/80">
                    Rekapitulasi otomatis hasil penjumlahan kelompok pada Desa SELATAN, TLOGOAGUNG,
                    BAURENO, dan DAMPET.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3.5">
                <span className="mt-0.5 font-mono text-xs font-semibold text-emerald-300">03</span>
                <div>
                  <h2 className="text-sm font-semibold text-white">Tingkat Daerah (BJN TIMUR)</h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-300/80">
                    Dasbor agregasi seluruh desa secara real-time beserta manajemen akses wilayah.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-10 border-t border-white/10 pt-5 space-y-2 text-xs text-slate-400">
            <div className="flex items-center justify-between">
              <span>Daerah BJN TIMUR · 4 Desa · 29 Kelompok</span>
            </div>
            {authStatus.isStandaloneMode && (
              <p className="text-[11px] leading-relaxed text-emerald-200/80">
                Mode GitHub Pages Statis: data tersimpan di browser ini dan sinkron antar-tab.
                Untuk sinkronisasi lintas perangkat, hubungkan URL server backend melalui{' '}
                <span className="font-mono">VITE_API_URL</span>.
              </p>
            )}
          </div>
        </section>

        {/* Right Authentication Form Panel */}
        <section className="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center bg-white">
          {authStatus.needsBootstrap ? (
            <div className="mx-auto w-full max-w-md">
              <div className="flex items-center gap-2 text-emerald-800">
                <ShieldCheck className="h-5 w-5" />
                <span className="text-xs font-semibold uppercase tracking-wide">
                  Pengaturan Awal Admin Daerah
                </span>
              </div>
              <h2 className="mt-2 font-display text-2xl font-bold text-slate-900">
                Aktivasi Akun Daerah BJN TIMUR
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Tetapkan kata sandi pertama untuk Admin Daerah agar seluruh dasbor dan pengelolaan
                akun Desa/Kelompok siap digunakan.
              </p>

              <form onSubmit={handleBootstrapSubmit} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="boot-pw" className="block text-sm font-medium text-slate-700">
                    Kata Sandi Admin Daerah
                  </label>
                  <input
                    id="boot-pw"
                    type="password"
                    required
                    minLength={6}
                    value={bootstrapPassword}
                    onChange={(e) => setBootstrapPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                </div>

                <div>
                  <label htmlFor="boot-cfm" className="block text-sm font-medium text-slate-700">
                    Konfirmasi Kata Sandi Admin Daerah
                  </label>
                  <input
                    id="boot-cfm"
                    type="password"
                    required
                    minLength={6}
                    value={bootstrapConfirm}
                    onChange={(e) => setBootstrapConfirm(e.target.value)}
                    placeholder="Ulangi kata sandi"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                </div>

                <div>
                  <label htmlFor="boot-pin" className="block text-sm font-medium text-slate-700">
                    PIN Aktivasi Awal Kelompok/Desa (Opsional)
                  </label>
                  <input
                    id="boot-pin"
                    type="text"
                    value={bootstrapPin}
                    onChange={(e) => setBootstrapPin(e.target.value)}
                    placeholder="Kosongkan jika petugas boleh klaim langsung"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  />
                </div>

                {error && (
                  <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-[#0B1F17] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:opacity-50"
                >
                  {submitting ? 'Mengaktifkan...' : 'Aktifkan Sistem & Masuk'}
                </button>
              </form>
            </div>
          ) : (
            <div className="mx-auto w-full max-w-md">
              <h2 className="font-display text-2xl font-bold text-slate-900">Masuk ke Dasbor</h2>
              <p className="mt-1 text-xs text-slate-600">
                Pilih tingkatan akses dan wilayah Anda untuk melanjutkan.
              </p>

              {/* Level Segmented Tabs */}
              <div className="mt-5 grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1">
                {(
                  [
                    { id: 'kelompok', label: 'Kelompok' },
                    { id: 'desa', label: 'Desa' },
                    { id: 'daerah', label: 'Daerah' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleRoleChange(tab.id)}
                    className={`rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      selectedRole === tab.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <form onSubmit={handleLoginOrActivate} className="mt-5 space-y-4">
                {selectedRole === 'kelompok' && (
                  <div>
                    <label
                      htmlFor="desa-filter"
                      className="block text-xs font-medium text-slate-600"
                    >
                      Saring Berdasarkan Desa
                    </label>
                    <select
                      id="desa-filter"
                      value={desaFilter}
                      onChange={(e) => setDesaFilter(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                    >
                      <option value="all">Semua Desa (29 Kelompok)</option>
                      {DESA_LIST.map((d) => (
                        <option key={d.id} value={d.id}>
                          Desa {d.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label htmlFor="unit-select" className="block text-sm font-medium text-slate-700">
                    {selectedRole === 'kelompok'
                      ? 'Nama Kelompok'
                      : selectedRole === 'desa'
                      ? 'Nama Desa'
                      : 'Daerah'}
                  </label>
                  <select
                    id="unit-select"
                    value={selectedUsername}
                    onChange={(e) => {
                      setSelectedUsername(e.target.value);
                      setError(null);
                      setPassword('');
                      setConfirmPassword('');
                    }}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                  >
                    {filteredUnits.map((u) => (
                      <option key={u.username} value={u.username}>
                        {u.role === 'kelompok'
                          ? `${u.displayName} — Desa ${u.desaName}`
                          : u.displayName}{' '}
                        ({u.isActivated ? 'Aktif' : 'Belum Aktivasi'})
                      </option>
                    ))}
                  </select>
                </div>

                {activeUnit && (
                  <div className="flex items-center justify-between border-y border-slate-100 py-2 text-xs text-slate-500">
                    <span>
                      Username: <span className="font-mono text-slate-800">{activeUnit.username}</span>
                    </span>
                    <span
                      className={
                        activeUnit.isActivated
                          ? 'font-medium text-emerald-800'
                          : 'font-medium text-amber-700'
                      }
                    >
                      {activeUnit.isActivated ? 'Akun aktif' : 'Perlu aktivasi sandi'}
                    </span>
                  </div>
                )}

                {isClaimMode ? (
                  <>
                    <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900">
                      Akun <span className="font-semibold">{activeUnit?.displayName}</span> belum
                      memiliki kata sandi. Buat kata sandi baru untuk mulai menginput data.
                    </div>

                    {authStatus.requiresActivationPin && (
                      <div>
                        <label
                          htmlFor="act-pin"
                          className="block text-sm font-medium text-slate-700"
                        >
                          PIN Aktivasi Awal
                        </label>
                        <div className="relative mt-1.5">
                          <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <input
                            id="act-pin"
                            type="password"
                            required
                            value={activationPin}
                            onChange={(e) => setActivationPin(e.target.value)}
                            placeholder="Masukkan PIN dari Admin Daerah"
                            className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2.5 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                          />
                        </div>
                      </div>
                    )}

                    <div>
                      <label htmlFor="claim-pw" className="block text-sm font-medium text-slate-700">
                        Buat Kata Sandi Baru
                      </label>
                      <div className="relative mt-1.5">
                        <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                        <input
                          id="claim-pw"
                          type={showPassword ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Minimal 6 karakter"
                          className="w-full rounded-lg border border-slate-300 pl-9 pr-10 py-2.5 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                          aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="claim-cfm"
                        className="block text-sm font-medium text-slate-700"
                      >
                        Konfirmasi Kata Sandi
                      </label>
                      <input
                        id="claim-cfm"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Ulangi kata sandi baru"
                        className="mt-1.5 w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                      />
                    </div>
                  </>
                ) : (
                  <div>
                    <label htmlFor="login-pw" className="block text-sm font-medium text-slate-700">
                      Kata Sandi
                    </label>
                    <div className="relative mt-1.5">
                      <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="login-pw"
                        type={showPassword ? 'text' : 'password'}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Masukkan kata sandi akun"
                        className="w-full rounded-lg border border-slate-300 pl-9 pr-10 py-2.5 text-sm text-slate-900 focus:border-emerald-800 focus:outline-none focus:ring-2 focus:ring-emerald-800/15"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                        aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                      >
                        {showPassword ? (
                          <EyeOff className="h-4 w-4" />
                        ) : (
                          <Eye className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {error && (
                  <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-[#0B1F17] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-900 disabled:opacity-50"
                >
                  {submitting
                    ? 'Memproses...'
                    : isClaimMode
                    ? `Aktifkan & Masuk sebagai ${activeUnit?.displayName}`
                    : `Masuk sebagai ${activeUnit?.displayName ?? 'Akun'}`}
                </button>
              </form>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
