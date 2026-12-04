import type {
  AuthUser,
  DaerahSummaryRow,
  DesaSummaryRow,
  KelompokHistoryItem,
  KelompokNominalRow,
  MonthName,
  UnitAccountSummary,
} from '../shared/hierarchy';

export interface AuthStatusResponse {
  needsBootstrap: boolean;
  requiresActivationPin: boolean;
  hasEnvDaerahPasscode: boolean;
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

async function requestJson<T>(
  url: string,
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

  const response = await fetch(url, { ...options, headers });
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

export function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return requestJson<AuthStatusResponse>('/api/auth/status');
}

export function fetchUnits(): Promise<{ units: UnitAccountSummary[] }> {
  return requestJson<{ units: UnitAccountSummary[] }>('/api/units');
}

export function bootstrapDaerah(
  password: string,
  activationPin?: string
): Promise<AuthSuccessResponse> {
  return requestJson<AuthSuccessResponse>('/api/auth/bootstrap', {
    method: 'POST',
    body: JSON.stringify({ password, activationPin }),
  });
}

export function activateUnitAccount(
  username: string,
  password: string,
  activationPin?: string
): Promise<AuthSuccessResponse> {
  return requestJson<AuthSuccessResponse>('/api/auth/activate', {
    method: 'POST',
    body: JSON.stringify({ username, password, activationPin }),
  });
}

export function loginAccount(
  username: string,
  password: string
): Promise<AuthSuccessResponse> {
  return requestJson<AuthSuccessResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export function changeOwnPassword(
  token: string,
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean }> {
  return requestJson<{ ok: boolean }>(
    '/api/auth/change-password',
    {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    },
    token
  );
}

export function fetchKelompokEntries(
  token: string,
  year: number,
  month: MonthName
): Promise<KelompokEntriesResponse> {
  const params = new URLSearchParams({ year: String(year), month });
  return requestJson<KelompokEntriesResponse>(
    `/api/kelompok/entries?${params.toString()}`,
    {},
    token
  );
}

export function saveKelompokEntry(
  token: string,
  payload: { year: number; month: MonthName; nominal: number | null; note: string }
): Promise<KelompokEntriesResponse> {
  return requestJson<KelompokEntriesResponse>(
    '/api/kelompok/entries',
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    token
  );
}

export function fetchDesaDashboard(
  token: string,
  year: number,
  month: MonthName
): Promise<DesaDashboardResponse> {
  const params = new URLSearchParams({ year: String(year), month });
  return requestJson<DesaDashboardResponse>(
    `/api/desa/dashboard?${params.toString()}`,
    {},
    token
  );
}

export function fetchDaerahDashboard(
  token: string,
  year: number,
  month: MonthName
): Promise<DaerahDashboardResponse> {
  const params = new URLSearchParams({ year: String(year), month });
  return requestJson<DaerahDashboardResponse>(
    `/api/daerah/dashboard?${params.toString()}`,
    {},
    token
  );
}

export function fetchDaerahAccounts(token: string): Promise<DaerahAccountsResponse> {
  return requestJson<DaerahAccountsResponse>('/api/daerah/accounts', {}, token);
}

export function adminSetAccountPassword(
  token: string,
  targetUsername: string,
  newPassword: string | null
): Promise<{ ok: boolean; isActivated: boolean }> {
  return requestJson<{ ok: boolean; isActivated: boolean }>(
    '/api/daerah/accounts/password',
    {
      method: 'POST',
      body: JSON.stringify({ targetUsername, newPassword }),
    },
    token
  );
}

export function adminUpdateActivationPin(
  token: string,
  activationPin: string | null
): Promise<{ ok: boolean; hasActivationPin: boolean }> {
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
  let ws: WebSocket | null = null;
  let closedByClient = false;
  let reconnectTimer: number | null = null;
  let retryAttempt = 0;

  const connect = () => {
    if (closedByClient) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws`;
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
