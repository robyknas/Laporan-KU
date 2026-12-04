import type {
  AuthUser,
  DaerahSummaryRow,
  DesaSummaryRow,
  KelompokHistoryItem,
  KelompokNominalRow,
  MonthName,
  UnitAccountSummary,
} from '../shared/hierarchy';
import {
  standaloneActivate,
  standaloneAdminSetPassword,
  standaloneAdminUpdatePin,
  standaloneBootstrap,
  standaloneChangeOwnPassword,
  standaloneGetAuthStatus,
  standaloneGetDaerahAccounts,
  standaloneGetDaerahDashboard,
  standaloneGetDesaDashboard,
  standaloneGetKelompokEntries,
  standaloneGetUnits,
  standaloneLogin,
  standaloneSaveKelompokEntry,
  subscribeStandaloneSync,
} from './standaloneStore';

export interface AuthStatusResponse {
  needsBootstrap: boolean;
  requiresActivationPin: boolean;
  hasEnvDaerahPasscode: boolean;
  isStandaloneMode?: boolean;
}

export interface AuthSuccessResponse {
  token: string;
  user: AuthUser;
}

export interface KelompokEntriesResponse {
  current: KelompokNominalRow | null;
  history: KelompokHistoryItem[];
}

export interface DesaDashboardResponse {
  desaSummary: DesaSummaryRow;
  kelompokRows: KelompokNominalRow[];
}

export interface DaerahDashboardResponse {
  daerahSummary: DaerahSummaryRow;
  desaSummaries: DesaSummaryRow[];
  kelompokRows: KelompokNominalRow[];
}

export interface DaerahAccountsResponse {
  accounts: UnitAccountSummary[];
  hasActivationPin: boolean;
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const RAW_API_URL =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL
    ? String(import.meta.env.VITE_API_URL).trim().replace(/\/+$/, '')
    : '';

let standaloneActive = false;

export function isStandaloneModeActive(): boolean {
  return standaloneActive;
}

function buildApiUrl(path: string): string {
  return RAW_API_URL ? `${RAW_API_URL}${path}` : path;
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(buildApiUrl(path), { ...options, headers });
  const text = await response.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = {};
    }
  }

  if (!response.ok) {
    const message =
      typeof data.error === 'string'
        ? data.error
        : `Permintaan gagal (${response.status})`;
    const code = typeof data.code === 'string' ? data.code : undefined;
    throw new ApiError(message, response.status, code);
  }

  return data as T;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  if (RAW_API_URL) {
    standaloneActive = false;
    const status = await requestJson<AuthStatusResponse>('/api/auth/status');
    return { ...status, isStandaloneMode: false };
  }

  try {
    const response = await fetch('/api/auth/status');
    const contentType = response.headers.get('content-type') || '';
    if (response.ok && contentType.includes('application/json')) {
      standaloneActive = false;
      const data = (await response.json()) as AuthStatusResponse;
      return { ...data, isStandaloneMode: false };
    }
  } catch {
    // No backend available on static host
  }

  // Only activate browser-local standalone mode when hosted statically without VITE_API_URL
  standaloneActive = true;
  const localStatus = await standaloneGetAuthStatus();
  return { ...localStatus, isStandaloneMode: true };
}

export async function fetchUnits(): Promise<{ units: UnitAccountSummary[] }> {
  if (standaloneActive) {
    return standaloneGetUnits();
  }
  return requestJson<{ units: UnitAccountSummary[] }>('/api/units');
}

export async function bootstrapDaerah(
  password: string,
  activationPin?: string
): Promise<AuthSuccessResponse> {
  if (standaloneActive) {
    return standaloneBootstrap(password, activationPin);
  }
  return requestJson<AuthSuccessResponse>('/api/auth/bootstrap', {
    method: 'POST',
    body: JSON.stringify({ password, activationPin }),
  });
}

export async function activateUnitAccount(
  username: string,
  password: string,
  activationPin?: string
): Promise<AuthSuccessResponse> {
  if (standaloneActive) {
    try {
      return await standaloneActivate(username, password, activationPin);
    } catch (err) {
      throw new ApiError(err instanceof Error ? err.message : 'Gagal aktivasi', 400);
    }
  }
  return requestJson<AuthSuccessResponse>('/api/auth/activate', {
    method: 'POST',
    body: JSON.stringify({ username, password, activationPin }),
  });
}

export async function loginAccount(
  username: string,
  password: string
): Promise<AuthSuccessResponse> {
  if (standaloneActive) {
    try {
      return await standaloneLogin(username, password);
    } catch (err) {
      throw new ApiError(err instanceof Error ? err.message : 'Login gagal', 401);
    }
  }
  return requestJson<AuthSuccessResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export async function changeOwnPassword(
  token: string,
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean }> {
  if (standaloneActive) {
    try {
      return await standaloneChangeOwnPassword(token, currentPassword, newPassword);
    } catch (err) {
      throw new ApiError(err instanceof Error ? err.message : 'Gagal mengubah kata sandi', 400);
    }
  }
  return requestJson<{ ok: boolean }>(
    '/api/auth/change-password',
    {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    },
    token
  );
}

export async function fetchKelompokEntries(
  token: string,
  year: number,
  month: MonthName
): Promise<KelompokEntriesResponse> {
  if (standaloneActive) {
    return standaloneGetKelompokEntries(token, year, month);
  }
  const params = new URLSearchParams({ year: String(year), month });
  return requestJson<KelompokEntriesResponse>(
    `/api/kelompok/entries?${params.toString()}`,
    {},
    token
  );
}

export async function saveKelompokEntry(
  token: string,
  payload: { year: number; month: MonthName; nominal: number | null; note: string }
): Promise<KelompokEntriesResponse> {
  if (standaloneActive) {
    return standaloneSaveKelompokEntry(token, payload);
  }
  return requestJson<KelompokEntriesResponse>(
    '/api/kelompok/entries',
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    token
  );
}

export async function fetchDesaDashboard(
  token: string,
  year: number,
  month: MonthName
): Promise<DesaDashboardResponse> {
  if (standaloneActive) {
    return standaloneGetDesaDashboard(token, year, month);
  }
  const params = new URLSearchParams({ year: String(year), month });
  return requestJson<DesaDashboardResponse>(
    `/api/desa/dashboard?${params.toString()}`,
    {},
    token
  );
}

export async function fetchDaerahDashboard(
  token: string,
  year: number,
  month: MonthName
): Promise<DaerahDashboardResponse> {
  if (standaloneActive) {
    return standaloneGetDaerahDashboard(token, year, month);
  }
  const params = new URLSearchParams({ year: String(year), month });
  return requestJson<DaerahDashboardResponse>(
    `/api/daerah/dashboard?${params.toString()}`,
    {},
    token
  );
}

export async function fetchDaerahAccounts(token: string): Promise<DaerahAccountsResponse> {
  if (standaloneActive) {
    return standaloneGetDaerahAccounts(token);
  }
  return requestJson<DaerahAccountsResponse>('/api/daerah/accounts', {}, token);
}

export async function adminSetAccountPassword(
  token: string,
  targetUsername: string,
  newPassword: string | null
): Promise<{ ok: boolean; isActivated: boolean }> {
  if (standaloneActive) {
    return standaloneAdminSetPassword(token, targetUsername, newPassword);
  }
  return requestJson<{ ok: boolean; isActivated: boolean }>(
    '/api/daerah/accounts/password',
    {
      method: 'POST',
      body: JSON.stringify({ targetUsername, newPassword }),
    },
    token
  );
}

export async function adminUpdateActivationPin(
  token: string,
  activationPin: string | null
): Promise<{ ok: boolean; hasActivationPin: boolean }> {
  if (standaloneActive) {
    return standaloneAdminUpdatePin(token, activationPin);
  }
  return requestJson<{ ok: boolean; hasActivationPin: boolean }>(
    '/api/daerah/activation-pin',
    {
      method: 'POST',
      body: JSON.stringify({ activationPin }),
    },
    token
  );
}

export type RealtimeMessage =
  | { type: 'auth:ok'; role: string; unitId: string }
  | { type: 'sync:kelompok'; year: number; month: MonthName; data: KelompokEntriesResponse }
  | { type: 'sync:desa'; year: number; month: MonthName; data: DesaDashboardResponse }
  | { type: 'sync:daerah'; year: number; month: MonthName; data: DaerahDashboardResponse };

export function connectRealtimeSocket(
  token: string,
  onMessage: (msg: RealtimeMessage) => void,
  onStatusChange?: (connected: boolean) => void
): () => void {
  if (standaloneActive) {
    onStatusChange?.(true);
    return subscribeStandaloneSync(token, async (year, month) => {
      try {
        if (token) {
          // Determine role from token store via targeted fetch
          try {
            const data = await standaloneGetDaerahDashboard(token, year, month);
            onMessage({ type: 'sync:daerah', year, month, data });
            return;
          } catch {
            // Not daerah
          }
          try {
            const data = await standaloneGetDesaDashboard(token, year, month);
            onMessage({ type: 'sync:desa', year, month, data });
            return;
          } catch {
            // Not desa
          }
          const data = await standaloneGetKelompokEntries(token, year, month);
          onMessage({ type: 'sync:kelompok', year, month, data });
        }
      } catch {
        // Ignore
      }
    });
  }

  let ws: WebSocket | null = null;
  let closedByClient = false;
  let reconnectTimer: number | null = null;
  let retryAttempt = 0;

  const connect = () => {
    if (closedByClient) return;
    let url: string;
    if (RAW_API_URL) {
      url = `${RAW_API_URL.replace(/^http/, 'ws')}/ws`;
    } else {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      url = `${protocol}//${window.location.host}/ws`;
    }
    ws = new WebSocket(url);

    ws.addEventListener('open', () => {
      retryAttempt = 0;
      ws?.send(JSON.stringify({ type: 'auth', token }));
    });

    ws.addEventListener('message', (event) => {
      try {
        const parsed = JSON.parse(String(event.data)) as RealtimeMessage;
        if (parsed.type === 'auth:ok') {
          onStatusChange?.(true);
        }
        onMessage(parsed);
      } catch {
        // Ignore malformed messages
      }
    });

    ws.addEventListener('close', () => {
      onStatusChange?.(false);
      if (!closedByClient) {
        const delay = Math.min(1000 * 2 ** retryAttempt, 15000);
        retryAttempt += 1;
        reconnectTimer = window.setTimeout(connect, delay);
      }
    });

    ws.addEventListener('error', () => {
      ws?.close();
    });
  };

  connect();

  return () => {
    closedByClient = true;
    onStatusChange?.(false);
    if (reconnectTimer !== null) {
      window.clearTimeout(reconnectTimer);
    }
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      ws.close();
    }
  };
}
