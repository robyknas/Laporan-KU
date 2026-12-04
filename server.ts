import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import dotenv from 'dotenv';
import { WebSocket, WebSocketServer } from 'ws';
import {
  DEFAULT_MONTH,
  DEFAULT_YEAR,
  DESA_LIST,
  KELOMPOK_LIST,
  type AuthUser,
  type MonthName,
  type UnitAccountSummary,
} from './src/shared/hierarchy.ts';
import { getDb } from './server/db.ts';
import {
  getAccountByUsername,
  getActivationPinHash,
  getEnvDaerahPasscode,
  hashSecret,
  isBootstrapRequired,
  signSessionToken,
  timingSafeStringMatch,
  toAuthUser,
  verifySecret,
  verifySessionToken,
} from './server/auth.ts';
import {
  getDaerahDashboardData,
  getDesaDashboardData,
  getKelompokOwnData,
  isValidMonth,
  isValidYear,
} from './server/queries.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const ALLOWED_ORIGINS = new Set(
  (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
);

interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

interface AuthedSocket {
  ws: WebSocket;
  user: AuthUser | null;
}

const activeSockets = new Set<AuthedSocket>();

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastUpdate(kelompokId: string, desaId: string, year: number, month: MonthName): void {
  let cachedDesaPayload: ReturnType<typeof getDesaDashboardData> | null = null;
  let cachedDaerahPayload: ReturnType<typeof getDaerahDashboardData> | null = null;
  let cachedKelompokPayload: ReturnType<typeof getKelompokOwnData> | null = null;

  for (const client of activeSockets) {
    if (!client.user || client.ws.readyState !== WebSocket.OPEN) {
      continue;
    }

    if (client.user.role === 'kelompok' && client.user.unitId === kelompokId) {
      if (!cachedKelompokPayload) {
        cachedKelompokPayload = getKelompokOwnData(kelompokId, year, month);
      }
      sendJson(client.ws, {
        type: 'sync:kelompok',
        year,
        month,
        data: cachedKelompokPayload,
      });
    } else if (client.user.role === 'desa' && client.user.unitId === desaId) {
      if (!cachedDesaPayload) {
        cachedDesaPayload = getDesaDashboardData(desaId, year, month);
      }
      sendJson(client.ws, {
        type: 'sync:desa',
        year,
        month,
        data: cachedDesaPayload,
      });
    } else if (client.user.role === 'daerah') {
      if (!cachedDaerahPayload) {
        cachedDaerahPayload = getDaerahDashboardData(year, month);
      }
      sendJson(client.ws, {
        type: 'sync:daerah',
        year,
        month,
        data: cachedDaerahPayload,
      });
    }
  }
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sesi tidak valid. Silakan masuk terlebih dahulu.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'Token sesi kedaluwarsa atau tidak valid.' });
    return;
  }
  req.user = user;
  next();
}

function parsePeriodQuery(req: Request): { year: number; month: MonthName } | null {
  const rawYear = req.query.year ? Number(req.query.year) : DEFAULT_YEAR;
  const rawMonth = typeof req.query.month === 'string' ? req.query.month.toUpperCase() : DEFAULT_MONTH;
  if (!isValidYear(rawYear) || !isValidMonth(rawMonth)) {
    return null;
  }
  return { year: rawYear, month: rawMonth };
}

async function startServer(): Promise<void> {
  getDb();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  if (ALLOWED_ORIGINS.size > 0) {
    app.use((req, res, next) => {
      const origin = req.headers.origin;
      if (origin && ALLOWED_ORIGINS.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        if (req.method === 'OPTIONS') {
          res.status(204).end();
          return;
        }
      }
      next();
    });
  }

  app.use(express.json({ limit: '64kb' }));

  app.get('/api/auth/status', (_req, res) => {
    res.json({
      needsBootstrap: isBootstrapRequired(),
      requiresActivationPin: Boolean(getActivationPinHash()),
      hasEnvDaerahPasscode: Boolean(getEnvDaerahPasscode()),
    });
  });

  app.get('/api/units', (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        'SELECT username, role, unit_id, display_name, desa_id, sort_order, password_hash FROM accounts ORDER BY sort_order ASC'
      )
      .all() as Array<{
      username: string;
      role: 'kelompok' | 'desa' | 'daerah';
      unit_id: string;
      display_name: string;
      desa_id: string | null;
      sort_order: number;
      password_hash: string | null;
    }>;

    const envPasscodeSet = Boolean(getEnvDaerahPasscode());
    const units: UnitAccountSummary[] = rows.map((r) => {
      const desa = r.desa_id ? DESA_LIST.find((d) => d.id === r.desa_id) : undefined;
      return {
        username: r.username,
        role: r.role,
        unitId: r.unit_id,
        displayName: r.display_name,
        desaId: r.desa_id,
        desaName: desa ? desa.name : null,
        isActivated: r.role === 'daerah' ? envPasscodeSet || Boolean(r.password_hash) : Boolean(r.password_hash),
        sortOrder: r.sort_order,
      };
    });

    res.json({ units });
  });

  app.post('/api/auth/bootstrap', (req, res) => {
    if (!isBootstrapRequired()) {
      res.status(409).json({ error: 'Akun Admin Daerah sudah diaktivasi sebelumnya.' });
      return;
    }

    const { password, activationPin } = req.body as {
      password?: unknown;
      activationPin?: unknown;
    };

    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Kata sandi Admin Daerah minimal 6 karakter (maksimal 128 karakter).' });
      return;
    }

    let pinHash: string | null = null;
    if (activationPin !== undefined && activationPin !== null && String(activationPin).trim().length > 0) {
      const cleanPin = String(activationPin).trim();
      if (cleanPin.length < 4 || cleanPin.length > 32) {
        res.status(400).json({ error: 'PIN Aktivasi awal harus 4–32 karakter jika diisi.' });
        return;
      }
      pinHash = hashSecret(cleanPin);
    }

    const db = getDb();
    const now = new Date().toISOString();
    const passHash = hashSecret(password);

    const result = db
      .prepare(
        "UPDATE accounts SET password_hash = ?, updated_at = ? WHERE username = 'bjntimur' AND password_hash IS NULL"
      )
      .run(passHash, now);

    if (result.changes !== 1) {
      res.status(409).json({ error: 'Akun Admin Daerah sudah diklaim.' });
      return;
    }

    if (pinHash) {
      db.prepare('INSERT OR REPLACE INTO app_config (key, value) VALUES (?, ?)').run(
        'activation_pin_hash',
        pinHash
      );
    }

    const account = getAccountByUsername('bjntimur');
    if (!account) {
      res.status(500).json({ error: 'Gagal memuat akun daerah.' });
      return;
    }

    const user = toAuthUser(account);
    const token = signSessionToken(user);
    res.status(201).json({ token, user });
  });

  app.post('/api/auth/activate', (req, res) => {
    const { username, password, activationPin } = req.body as {
      username?: unknown;
      password?: unknown;
      activationPin?: unknown;
    };

    if (typeof username !== 'string' || username.trim().length === 0 || username.length > 64) {
      res.status(400).json({ error: 'Username akun wajib dipilih.' });
      return;
    }
    if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter (maksimal 128 karakter).' });
      return;
    }

    const cleanUsername = username.trim().toLowerCase();
    const account = getAccountByUsername(cleanUsername);
    if (!account) {
      res.status(404).json({ error: 'Akun tidak ditemukan.' });
      return;
    }
    if (account.role === 'daerah') {
      res.status(403).json({ error: 'Akun Daerah diaktivasi melalui pengaturan awal admin.' });
      return;
    }
    if (account.password_hash !== null) {
      res.status(409).json({ error: 'Akun ini sudah memiliki kata sandi. Silakan langsung masuk.' });
      return;
    }

    const requiredPinHash = getActivationPinHash();
    if (requiredPinHash) {
      if (typeof activationPin !== 'string' || !verifySecret(activationPin.trim(), requiredPinHash)) {
        res.status(403).json({ error: 'PIN Aktivasi awal tidak sesuai.' });
        return;
      }
    }

    const db = getDb();
    const now = new Date().toISOString();
    const result = db
      .prepare('UPDATE accounts SET password_hash = ?, updated_at = ? WHERE username = ? AND password_hash IS NULL')
      .run(hashSecret(password), now, cleanUsername);

    if (result.changes !== 1) {
      res.status(409).json({ error: 'Akun ini baru saja diaktivasi. Silakan masuk.' });
      return;
    }

    const updated = getAccountByUsername(cleanUsername);
    if (!updated) {
      res.status(500).json({ error: 'Gagal memuat akun.' });
      return;
    }

    const user = toAuthUser(updated);
    const token = signSessionToken(user);
    res.status(201).json({ token, user });
  });

  app.post('/api/auth/login', (req, res) => {
    const { username, password } = req.body as {
      username?: unknown;
      password?: unknown;
    };

    if (typeof username !== 'string' || username.trim().length === 0 || username.length > 64) {
      res.status(400).json({ error: 'Username wajib diisi.' });
      return;
    }
    if (typeof password !== 'string' || password.length === 0 || password.length > 128) {
      res.status(400).json({ error: 'Kata sandi wajib diisi.' });
      return;
    }

    const cleanUsername = username.trim().toLowerCase();
    const account = getAccountByUsername(cleanUsername);
    if (!account) {
      res.status(401).json({ error: 'Username atau kata sandi salah.' });
      return;
    }

    if (account.role === 'daerah') {
      const envPasscode = getEnvDaerahPasscode();
      if (envPasscode) {
        if (!timingSafeStringMatch(password, envPasscode)) {
          res.status(401).json({ error: 'Username atau kata sandi salah.' });
          return;
        }
      } else if (!account.password_hash) {
        res.status(403).json({ code: 'NEEDS_BOOTSTRAP', error: 'Akun Admin Daerah belum diaktivasi.' });
        return;
      } else if (!verifySecret(password, account.password_hash)) {
        res.status(401).json({ error: 'Username atau kata sandi salah.' });
        return;
      }
    } else {
      if (!account.password_hash) {
        res.status(403).json({
          code: 'NOT_ACTIVATED',
          error: 'Akun ini belum diaktivasi. Silakan buat kata sandi baru terlebih dahulu.',
        });
        return;
      }
      if (!verifySecret(password, account.password_hash)) {
        res.status(401).json({ error: 'Username atau kata sandi salah.' });
        return;
      }
    }

    const user = toAuthUser(account);
    const token = signSessionToken(user);
    res.json({ token, user });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const { currentPassword, newPassword } = req.body as {
      currentPassword?: unknown;
      newPassword?: unknown;
    };

    if (user.role === 'daerah' && getEnvDaerahPasscode()) {
      res.status(403).json({
        error: 'Kata sandi Admin Daerah dikelola melalui variabel lingkungan DAERAH_ADMIN_PASSCODE.',
      });
      return;
    }

    if (typeof currentPassword !== 'string' || currentPassword.length === 0) {
      res.status(400).json({ error: 'Kata sandi saat ini wajib diisi.' });
      return;
    }
    if (typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter (maksimal 128 karakter).' });
      return;
    }

    const account = getAccountByUsername(user.username);
    if (!account || !account.password_hash || !verifySecret(currentPassword, account.password_hash)) {
      res.status(401).json({ error: 'Kata sandi saat ini tidak sesuai.' });
      return;
    }

    const db = getDb();
    db.prepare('UPDATE accounts SET password_hash = ?, updated_at = ? WHERE username = ?').run(
      hashSecret(newPassword),
      new Date().toISOString(),
      user.username
    );

    res.json({ ok: true });
  });

  // Kelompok-only endpoints: strictly isolated to req.user.unitId
  app.get('/api/kelompok/entries', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'kelompok') {
      res.status(403).json({ error: 'Akses khusus akun tingkat Kelompok.' });
      return;
    }

    const period = parsePeriodQuery(req);
    if (!period) {
      res.status(400).json({ error: 'Parameter tahun atau bulan tidak valid.' });
      return;
    }

    const data = getKelompokOwnData(user.unitId, period.year, period.month);
    res.json(data);
  });

  app.put('/api/kelompok/entries', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'kelompok') {
      res.status(403).json({ error: 'Hanya akun Kelompok yang dapat menginput data nominal kelompok.' });
      return;
    }

    const body = req.body as {
      kelompokId?: unknown;
      year?: unknown;
      month?: unknown;
      nominal?: unknown;
      note?: unknown;
    };

    if (body.kelompokId !== undefined && body.kelompokId !== user.unitId) {
      res.status(403).json({ error: 'Anda tidak memiliki izin untuk mengubah data kelompok lain.' });
      return;
    }

    const year = typeof body.year === 'number' ? body.year : Number(body.year);
    const month = typeof body.month === 'string' ? body.month.toUpperCase() : '';
    if (!isValidYear(year) || !isValidMonth(month)) {
      res.status(400).json({ error: 'Tahun atau bulan tidak valid.' });
      return;
    }

    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 200) : '';
    const unit = KELOMPOK_LIST.find((k) => k.id === user.unitId);
    if (!unit) {
      res.status(404).json({ error: 'Kelompok tidak ditemukan.' });
      return;
    }

    const db = getDb();
    const now = new Date().toISOString();

    if (body.nominal === null || body.nominal === '') {
      db.prepare('DELETE FROM entries WHERE kelompok_id = ? AND year = ? AND month = ?').run(
        user.unitId,
        year,
        month
      );
    } else {
      const parsedNominal = Number(body.nominal);
      if (
        !Number.isFinite(parsedNominal) ||
        !Number.isInteger(parsedNominal) ||
        parsedNominal < 0 ||
        parsedNominal > 999_999_999_999
      ) {
        res.status(400).json({ error: 'Nominal harus berupa bilangan bulat non-negatif yang valid.' });
        return;
      }

      db.prepare(
        `
        INSERT INTO entries (kelompok_id, year, month, nominal, note, updated_by, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (kelompok_id, year, month) DO UPDATE SET
          nominal = excluded.nominal,
          note = excluded.note,
          updated_by = excluded.updated_by,
          updated_at = excluded.updated_at
      `
      ).run(user.unitId, year, month, parsedNominal, note, user.username, now);
    }

    broadcastUpdate(unit.id, unit.desaId, year, month);
    const updatedData = getKelompokOwnData(user.unitId, year, month);
    res.json(updatedData);
  });

  // Desa-only endpoint: strictly isolated to req.user.unitId (sum of its own kelompoks)
  app.get('/api/desa/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'desa') {
      res.status(403).json({ error: 'Akses khusus akun tingkat Desa.' });
      return;
    }

    const period = parsePeriodQuery(req);
    if (!period) {
      res.status(400).json({ error: 'Parameter tahun atau bulan tidak valid.' });
      return;
    }

    const data = getDesaDashboardData(user.unitId, period.year, period.month);
    if (!data.desaSummary) {
      res.status(404).json({ error: 'Data desa tidak ditemukan.' });
      return;
    }
    res.json(data);
  });

  // Daerah-only endpoints: full 3-tier hierarchy + account management
  app.get('/api/daerah/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'daerah') {
      res.status(403).json({ error: 'Akses khusus akun tingkat Daerah.' });
      return;
    }

    const period = parsePeriodQuery(req);
    if (!period) {
      res.status(400).json({ error: 'Parameter tahun atau bulan tidak valid.' });
      return;
    }

    res.json(getDaerahDashboardData(period.year, period.month));
  });

  app.get('/api/daerah/accounts', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'daerah') {
      res.status(403).json({ error: 'Akses khusus akun tingkat Daerah.' });
      return;
    }

    const db = getDb();
    const rows = db
      .prepare(
        'SELECT username, role, unit_id, display_name, desa_id, sort_order, password_hash FROM accounts ORDER BY sort_order ASC'
      )
      .all() as Array<{
      username: string;
      role: 'kelompok' | 'desa' | 'daerah';
      unit_id: string;
      display_name: string;
      desa_id: string | null;
      sort_order: number;
      password_hash: string | null;
    }>;

    const envPasscodeSet = Boolean(getEnvDaerahPasscode());
    const accounts: UnitAccountSummary[] = rows.map((r) => {
      const desa = r.desa_id ? DESA_LIST.find((d) => d.id === r.desa_id) : undefined;
      return {
        username: r.username,
        role: r.role,
        unitId: r.unit_id,
        displayName: r.display_name,
        desaId: r.desa_id,
        desaName: desa ? desa.name : null,
        isActivated: r.role === 'daerah' ? envPasscodeSet || Boolean(r.password_hash) : Boolean(r.password_hash),
        sortOrder: r.sort_order,
      };
    });

    res.json({
      accounts,
      hasActivationPin: Boolean(getActivationPinHash()),
    });
  });

  app.post('/api/daerah/accounts/password', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'daerah') {
      res.status(403).json({ error: 'Akses khusus akun tingkat Daerah.' });
      return;
    }

    const { targetUsername, newPassword } = req.body as {
      targetUsername?: unknown;
      newPassword?: unknown;
    };

    if (typeof targetUsername !== 'string' || targetUsername.trim().length === 0) {
      res.status(400).json({ error: 'Akun target wajib dipilih.' });
      return;
    }

    const target = getAccountByUsername(targetUsername.trim().toLowerCase());
    if (!target) {
      res.status(404).json({ error: 'Akun tidak ditemukan.' });
      return;
    }
    if (target.role === 'daerah') {
      res.status(403).json({ error: 'Gunakan menu ubah kata sandi pribadi untuk akun Daerah.' });
      return;
    }

    const db = getDb();
    const now = new Date().toISOString();

    if (newPassword === null || newPassword === '') {
      db.prepare('UPDATE accounts SET password_hash = NULL, updated_at = ? WHERE username = ?').run(
        now,
        target.username
      );
      res.json({ ok: true, isActivated: false });
      return;
    }

    if (typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 128) {
      res.status(400).json({ error: 'Kata sandi baru minimal 6 karakter (maksimal 128 karakter).' });
      return;
    }

    db.prepare('UPDATE accounts SET password_hash = ?, updated_at = ? WHERE username = ?').run(
      hashSecret(newPassword),
      now,
      target.username
    );

    res.json({ ok: true, isActivated: true });
  });

  app.post('/api/daerah/activation-pin', requireAuth, (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'daerah') {
      res.status(403).json({ error: 'Akses khusus akun tingkat Daerah.' });
      return;
    }

    const { activationPin } = req.body as { activationPin?: unknown };
    const db = getDb();

    if (activationPin === null || activationPin === undefined || String(activationPin).trim() === '') {
      db.prepare('DELETE FROM app_config WHERE key = ?').run('activation_pin_hash');
      res.json({ ok: true, hasActivationPin: false });
      return;
    }

    const cleanPin = String(activationPin).trim();
    if (cleanPin.length < 4 || cleanPin.length > 32) {
      res.status(400).json({ error: 'PIN Aktivasi harus 4–32 karakter.' });
      return;
    }

    db.prepare('INSERT OR REPLACE INTO app_config (key, value) VALUES (?, ?)').run(
      'activation_pin_hash',
      hashSecret(cleanPin)
    );
    res.json({ ok: true, hasActivationPin: true });
  });

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const urlPath = (request.url || '').split('?')[0];
    if (urlPath !== '/ws') {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws) => {
    const client: AuthedSocket = { ws, user: null };
    activeSockets.add(client);

    const authTimeout = setTimeout(() => {
      if (!client.user && ws.readyState === WebSocket.OPEN) {
        sendJson(ws, { type: 'auth:error', error: 'Batas waktu autentikasi WebSocket habis.' });
        ws.close(4001, 'Auth timeout');
      }
    }, 10000);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; token?: string };
        if (msg.type === 'auth' && typeof msg.token === 'string') {
          const user = verifySessionToken(msg.token);
          if (!user) {
            sendJson(ws, { type: 'auth:error', error: 'Token tidak valid.' });
            ws.close(4003, 'Unauthorized');
            return;
          }
          clearTimeout(authTimeout);
          client.user = user;
          sendJson(ws, { type: 'auth:ok', role: user.role, unitId: user.unitId });
        }
      } catch {
        // Ignore malformed frames
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      activeSockets.delete(client);
    });

    ws.on('error', () => {
      clearTimeout(authTimeout);
      activeSockets.delete(client);
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
