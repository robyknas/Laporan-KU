import {
  DAERAH_UNIT,
  DEFAULT_MONTH,
  DEFAULT_YEAR,
  DESA_LIST,
  KELOMPOK_LIST,
  MONTHS,
  type AuthUser,
  type DaerahSummaryRow,
  type DesaSummaryRow,
  type KelompokHistoryItem,
  type KelompokNominalRow,
  type MonthName,
  type UnitAccountSummary,
  type UserRole,
} from '../shared/hierarchy';

interface StoredAccount {
  username: string;
  role: UserRole;
  unitId: string;
  displayName: string;
  desaId: string | null;
  sortOrder: number;
  passwordHash: string | null;
}

interface StoredEntry {
  key: string; // `${kelompokId}::${year}::${month}`
  kelompokId: string;
  year: number;
  month: MonthName;
  nominal: number;
  note: string;
  updatedAt: string;
}

interface StoredState {
  accounts: StoredAccount[];
  entries: StoredEntry[];
  activationPinHash: string | null;
}

const DB_NAME = 'bjn_timur_rekapitulasi_v1';
const STORE_NAME = 'state';
const STATE_KEY = 'singleton';
const CHANNEL_NAME = 'bjn_timur_realtime_v1';

const INITIAL_DEC_2026_NOMINALS: Record<string, number> = {
  pacing2: 1764000,
  pacing3: 5628000,
  geger: 3185000,
  bomo1: 2487000,
  bomo2: 1103000,
  kunci1: 3050000,
  kunci2: 5743000,
  tlagung_tengah: 1330000,
  tlagung_barat: 2815000,
  tlagung_kalipan: 515000,
  tlagung_5: 2450000,
  jaticilik: 1362000,
  sraturejo: 21375000,
  sumberrejo: 5020000,
  sumberagung: 1127000,
  dampet1: 5541000,
  dampet2: 2130000,
  dampet3: 2145000,
  ngujung: 1623500,
  balongrejo: 2537000,
  kalicilik: 1199000,
};

const MONTH_INDEX = new Map<string, number>(MONTHS.map((m, i) => [m, i]));
const memorySessions = new Map<string, AuthUser>();

function createInitialState(): StoredState {
  const now = new Date().toISOString();
  const accounts: StoredAccount[] = [
    {
      username: DAERAH_UNIT.id,
      role: 'daerah',
      unitId: DAERAH_UNIT.id,
      displayName: DAERAH_UNIT.name,
      desaId: null,
      sortOrder: 0,
      passwordHash: null,
    },
    ...DESA_LIST.map((d) => ({
      username: `desa_${d.id}`,
      role: 'desa' as const,
      unitId: d.id,
      displayName: d.name,
      desaId: d.id,
      sortOrder: d.sortOrder,
      passwordHash: null,
    })),
    ...KELOMPOK_LIST.map((k) => ({
      username: k.id,
      role: 'kelompok' as const,
      unitId: k.id,
      displayName: k.name,
      desaId: k.desaId,
      sortOrder: k.sortOrder,
      passwordHash: null,
    })),
  ];

  const entries: StoredEntry[] = Object.entries(INITIAL_DEC_2026_NOMINALS).map(
    ([kelompokId, nominal]) => ({
      key: `${kelompokId}::${DEFAULT_YEAR}::${DEFAULT_MONTH}`,
      kelompokId,
      year: DEFAULT_YEAR,
      month: DEFAULT_MONTH,
      nominal,
      note: '',
      updatedAt: now,
    })
  );

  return { accounts, entries, activationPinHash: null };
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readState(): Promise<StoredState> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(STATE_KEY);
    getReq.onsuccess = () => {
      if (getReq.result) {
        resolve(getReq.result as StoredState);
      } else {
        const initial = createInitialState();
        store.put(initial, STATE_KEY);
        resolve(initial);
      }
    };
    getReq.onerror = () => reject(getReq.error);
  });
}

async function writeState(state: StoredState): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(state, STATE_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

async function hashSecretBrowser(secret: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return `pbkdf2$${toHex(salt)}$${toHex(new Uint8Array(bits))}`;
}

async function verifySecretBrowser(secret: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const salt = fromHex(parts[1]);
  const expected = fromHex(parts[2]);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt.buffer as ArrayBuffer, iterations: 100_000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  const actual = new Uint8Array(bits);
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) {
    diff |= actual[i] ^ expected[i];
  }
  return diff === 0;
}

function createMemoryToken(user: AuthUser): string {
  const token = `static_${toHex(crypto.getRandomValues(new Uint8Array(24)))}`;
  memorySessions.set(token, user);
  return token;
}

function getSessionUser(token: string): AuthUser {
  const user = memorySessions.get(token);
  if (!user) {
    throw new Error('Sesi tidak valid. Silakan masuk kembali.');
  }
  return user;
}

function toAuthUser(account: StoredAccount): AuthUser {
  const desa = account.desaId ? DESA_LIST.find((d) => d.id === account.desaId) : undefined;
  return {
    username: account.username,
    role: account.role,
    unitId: account.unitId,
    displayName: account.displayName,
    desaId: account.desaId,
    desaName: desa ? desa.name : null,
  };
}

function notifyBroadcast(year: number, month: MonthName, kelompokId: string, desaId: string): void {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(CHANNEL_NAME);
  channel.postMessage({ type: 'period_changed', year, month, kelompokId, desaId });
  channel.close();
}

export async function standaloneGetAuthStatus() {
  const state = await readState();
  const daerah = state.accounts.find((a) => a.username === 'bjntimur');
  return {
    needsBootstrap: !daerah || !daerah.passwordHash,
    requiresActivationPin: Boolean(state.activationPinHash),
    hasEnvDaerahPasscode: false,
  };
}

export async function standaloneGetUnits(): Promise<{ units: UnitAccountSummary[] }> {
  const state = await readState();
  const units: UnitAccountSummary[] = state.accounts
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((a) => {
      const desa = a.desaId ? DESA_LIST.find((d) => d.id === a.desaId) : undefined;
      return {
        username: a.username,
        role: a.role,
        unitId: a.unitId,
        displayName: a.displayName,
        desaId: a.desaId,
        desaName: desa ? desa.name : null,
        isActivated: Boolean(a.passwordHash),
        sortOrder: a.sortOrder,
      };
    });
  return { units };
}

export async function standaloneBootstrap(password: string, activationPin?: string) {
  const state = await readState();
  const daerah = state.accounts.find((a) => a.username === 'bjntimur');
  if (!daerah || daerah.passwordHash) {
    throw new Error('Akun Admin Daerah sudah diaktivasi sebelumnya.');
  }
  daerah.passwordHash = await hashSecretBrowser(password);
  if (activationPin && activationPin.trim().length >= 4) {
    state.activationPinHash = await hashSecretBrowser(activationPin.trim());
  }
  await writeState(state);
  const user = toAuthUser(daerah);
  return { token: createMemoryToken(user), user };
}

export async function standaloneActivate(
  username: string,
  password: string,
  activationPin?: string
) {
  const state = await readState();
  const account = state.accounts.find((a) => a.username === username.trim().toLowerCase());
  if (!account) throw new Error('Akun tidak ditemukan.');
  if (account.role === 'daerah') {
    throw new Error('Akun Daerah diaktivasi melalui pengaturan awal admin.');
  }
  if (account.passwordHash) {
    throw new Error('Akun ini sudah memiliki kata sandi. Silakan langsung masuk.');
  }
  if (state.activationPinHash) {
    if (!activationPin || !(await verifySecretBrowser(activationPin.trim(), state.activationPinHash))) {
      throw new Error('PIN Aktivasi awal tidak sesuai.');
    }
  }
  account.passwordHash = await hashSecretBrowser(password);
  await writeState(state);
  const user = toAuthUser(account);
  return { token: createMemoryToken(user), user };
}

export async function standaloneLogin(username: string, password: string) {
  const state = await readState();
  const account = state.accounts.find((a) => a.username === username.trim().toLowerCase());
  if (!account || !account.passwordHash) {
    throw new Error('Akun belum diaktivasi atau tidak ditemukan.');
  }
  const ok = await verifySecretBrowser(password, account.passwordHash);
  if (!ok) {
    throw new Error('Username atau kata sandi salah.');
  }
  const user = toAuthUser(account);
  return { token: createMemoryToken(user), user };
}

export async function standaloneChangeOwnPassword(
  token: string,
  currentPassword: string,
  newPassword: string
) {
  const user = getSessionUser(token);
  const state = await readState();
  const account = state.accounts.find((a) => a.username === user.username);
  if (!account || !account.passwordHash) {
    throw new Error('Akun tidak ditemukan.');
  }
  const ok = await verifySecretBrowser(currentPassword, account.passwordHash);
  if (!ok) {
    throw new Error('Kata sandi saat ini tidak sesuai.');
  }
  account.passwordHash = await hashSecretBrowser(newPassword);
  await writeState(state);
  return { ok: true };
}

export async function standaloneGetKelompokEntries(
  token: string,
  year: number,
  month: MonthName
) {
  const user = getSessionUser(token);
  if (user.role !== 'kelompok') throw new Error('Akses khusus akun tingkat Kelompok.');
  const unit = KELOMPOK_LIST.find((k) => k.id === user.unitId);
  if (!unit) throw new Error('Kelompok tidak ditemukan.');

  const state = await readState();
  const ownEntries = state.entries.filter((e) => e.kelompokId === user.unitId);
  const currentEntry = ownEntries.find((e) => e.year === year && e.month === month);

  const history: KelompokHistoryItem[] = ownEntries
    .map((e) => ({
      year: e.year,
      month: e.month,
      nominal: e.nominal,
      note: e.note,
      updatedAt: e.updatedAt,
    }))
    .sort((a, b) => {
      if (a.year !== b.year) return b.year - a.year;
      return (MONTH_INDEX.get(b.month) ?? 0) - (MONTH_INDEX.get(a.month) ?? 0);
    });

  const current: KelompokNominalRow = {
    no: unit.sortOrder,
    kelompokId: unit.id,
    kelompokName: unit.name,
    desaId: unit.desaId,
    desaName: unit.desaName,
    year,
    month,
    nominal: currentEntry ? currentEntry.nominal : null,
    note: currentEntry ? currentEntry.note : '',
    updatedAt: currentEntry ? currentEntry.updatedAt : null,
  };

  return { current, history };
}

export async function standaloneSaveKelompokEntry(
  token: string,
  payload: { year: number; month: MonthName; nominal: number | null; note: string }
) {
  const user = getSessionUser(token);
  if (user.role !== 'kelompok') throw new Error('Hanya akun Kelompok yang dapat menginput data.');
  const unit = KELOMPOK_LIST.find((k) => k.id === user.unitId);
  if (!unit) throw new Error('Kelompok tidak ditemukan.');

  const state = await readState();
  const key = `${user.unitId}::${payload.year}::${payload.month}`;
  const idx = state.entries.findIndex((e) => e.key === key);

  if (payload.nominal === null) {
    if (idx !== -1) state.entries.splice(idx, 1);
  } else {
    const entry: StoredEntry = {
      key,
      kelompokId: user.unitId,
      year: payload.year,
      month: payload.month,
      nominal: payload.nominal,
      note: payload.note.trim().slice(0, 200),
      updatedAt: new Date().toISOString(),
    };
    if (idx !== -1) state.entries[idx] = entry;
    else state.entries.push(entry);
  }

  await writeState(state);
  notifyBroadcast(payload.year, payload.month, unit.id, unit.desaId);
  return standaloneGetKelompokEntries(token, payload.year, payload.month);
}

export async function standaloneGetDesaDashboard(
  token: string,
  year: number,
  month: MonthName
) {
  const user = getSessionUser(token);
  if (user.role !== 'desa') throw new Error('Akses khusus akun tingkat Desa.');
  const desa = DESA_LIST.find((d) => d.id === user.unitId);
  if (!desa) throw new Error('Desa tidak ditemukan.');

  const state = await readState();
  const entryMap = new Map(
    state.entries.filter((e) => e.year === year && e.month === month).map((e) => [e.kelompokId, e])
  );
  const desaKelompoks = KELOMPOK_LIST.filter((k) => k.desaId === desa.id);

  let totalNominal = 0;
  let filledCount = 0;
  const kelompokRows: KelompokNominalRow[] = desaKelompoks.map((k, idx) => {
    const entry = entryMap.get(k.id);
    if (entry) {
      totalNominal += entry.nominal;
      filledCount += 1;
    }
    return {
      no: idx + 1,
      kelompokId: k.id,
      kelompokName: k.name,
      desaId: k.desaId,
      desaName: k.desaName,
      year,
      month,
      nominal: entry ? entry.nominal : null,
      note: entry ? entry.note : '',
      updatedAt: entry ? entry.updatedAt : null,
    };
  });

  const desaSummary: DesaSummaryRow = {
    no: desa.sortOrder,
    desaId: desa.id,
    desaName: desa.name,
    year,
    month,
    nominal: totalNominal,
    filledCount,
    totalKelompok: desaKelompoks.length,
  };

  return { desaSummary, kelompokRows };
}

export async function standaloneGetDaerahDashboard(
  token: string,
  year: number,
  month: MonthName
) {
  const user = getSessionUser(token);
  if (user.role !== 'daerah') throw new Error('Akses khusus akun tingkat Daerah.');

  const state = await readState();
  const entryMap = new Map(
    state.entries.filter((e) => e.year === year && e.month === month).map((e) => [e.kelompokId, e])
  );

  const kelompokRows: KelompokNominalRow[] = KELOMPOK_LIST.map((k) => {
    const entry = entryMap.get(k.id);
    return {
      no: k.sortOrder,
      kelompokId: k.id,
      kelompokName: k.name,
      desaId: k.desaId,
      desaName: k.desaName,
      year,
      month,
      nominal: entry ? entry.nominal : null,
      note: entry ? entry.note : '',
      updatedAt: entry ? entry.updatedAt : null,
    };
  });

  const desaSummaries: DesaSummaryRow[] = DESA_LIST.map((desa) => {
    const list = kelompokRows.filter((k) => k.desaId === desa.id);
    let nominal = 0;
    let filledCount = 0;
    for (const k of list) {
      if (k.nominal !== null) {
        nominal += k.nominal;
        filledCount += 1;
      }
    }
    return {
      no: desa.sortOrder,
      desaId: desa.id,
      desaName: desa.name,
      year,
      month,
      nominal,
      filledCount,
      totalKelompok: list.length,
    };
  });

  const daerahSummary: DaerahSummaryRow = {
    no: 1,
    daerahId: DAERAH_UNIT.id,
    daerahName: DAERAH_UNIT.name,
    year,
    month,
    nominal: desaSummaries.reduce((acc, d) => acc + d.nominal, 0),
    filledDesa: desaSummaries.filter((d) => d.filledCount > 0).length,
    totalDesa: desaSummaries.length,
    filledKelompok: desaSummaries.reduce((acc, d) => acc + d.filledCount, 0),
    totalKelompok: KELOMPOK_LIST.length,
  };

  return { daerahSummary, desaSummaries, kelompokRows };
}

export async function standaloneGetDaerahAccounts(token: string) {
  const user = getSessionUser(token);
  if (user.role !== 'daerah') throw new Error('Akses khusus akun tingkat Daerah.');
  const state = await readState();
  const { units } = await standaloneGetUnits();
  return {
    accounts: units,
    hasActivationPin: Boolean(state.activationPinHash),
  };
}

export async function standaloneAdminSetPassword(
  token: string,
  targetUsername: string,
  newPassword: string | null
) {
  const user = getSessionUser(token);
  if (user.role !== 'daerah') throw new Error('Akses khusus akun tingkat Daerah.');
  const state = await readState();
  const target = state.accounts.find((a) => a.username === targetUsername.trim().toLowerCase());
  if (!target) throw new Error('Akun tidak ditemukan.');
  if (target.role === 'daerah') throw new Error('Gunakan menu ubah kata sandi pribadi.');
  target.passwordHash = newPassword ? await hashSecretBrowser(newPassword) : null;
  await writeState(state);
  return { ok: true, isActivated: Boolean(target.passwordHash) };
}

export async function standaloneAdminUpdatePin(token: string, activationPin: string | null) {
  const user = getSessionUser(token);
  if (user.role !== 'daerah') throw new Error('Akses khusus akun tingkat Daerah.');
  const state = await readState();
  state.activationPinHash =
    activationPin && activationPin.trim().length >= 4
      ? await hashSecretBrowser(activationPin.trim())
      : null;
  await writeState(state);
  return { ok: true, hasActivationPin: Boolean(state.activationPinHash) };
}

export function subscribeStandaloneSync(
  token: string,
  onSync: (year: number, month: MonthName, kelompokId: string, desaId: string) => void
): () => void {
  if (typeof BroadcastChannel === 'undefined') {
    return () => {};
  }
  const user = memorySessions.get(token);
  if (!user) return () => {};

  const channel = new BroadcastChannel(CHANNEL_NAME);
  channel.onmessage = (event) => {
    const msg = event.data as {
      type?: string;
      year?: number;
      month?: MonthName;
      kelompokId?: string;
      desaId?: string;
    };
    if (msg.type === 'period_changed' && msg.year && msg.month && msg.kelompokId && msg.desaId) {
      if (user.role === 'kelompok' && user.unitId !== msg.kelompokId) return;
      if (user.role === 'desa' && user.unitId !== msg.desaId) return;
      onSync(msg.year, msg.month, msg.kelompokId, msg.desaId);
    }
  };

  return () => {
    channel.close();
  };
}
