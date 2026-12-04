import crypto from 'node:crypto';
import { getDb } from './db.ts';
import { DESA_LIST, type AuthUser, type UserRole } from '../src/shared/hierarchy.ts';

const RUNTIME_SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export interface AccountRow {
  username: string;
  role: UserRole;
  unit_id: string;
  display_name: string;
  desa_id: string | null;
  sort_order: number;
  password_hash: string | null;
  updated_at: string;
}

export function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifySecret(secret: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, hashHex] = parts;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(secret, salt, 64);
  if (expected.length !== actual.length) {
    return false;
  }
  return crypto.timingSafeEqual(expected, actual);
}

export function timingSafeStringMatch(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export function getEnvDaerahPasscode(): string | null {
  const val = process.env.DAERAH_ADMIN_PASSCODE?.trim();
  return val && val.length > 0 ? val : null;
}

export function getAccountByUsername(username: string): AccountRow | null {
  const db = getDb();
  const row = db
    .prepare(
      'SELECT username, role, unit_id, display_name, desa_id, sort_order, password_hash, updated_at FROM accounts WHERE username = ?'
    )
    .get(username) as AccountRow | undefined;
  return row ?? null;
}

export function toAuthUser(account: AccountRow): AuthUser {
  const desa = account.desa_id ? DESA_LIST.find((d) => d.id === account.desa_id) : undefined;
  return {
    username: account.username,
    role: account.role,
    unitId: account.unit_id,
    displayName: account.display_name,
    desaId: account.desa_id,
    desaName: desa ? desa.name : null,
  };
}

export function getActivationPinHash(): string | null {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM app_config WHERE key = ?')
    .get('activation_pin_hash') as { value: string } | undefined;
  return row?.value ?? null;
}

export function isBootstrapRequired(): boolean {
  if (getEnvDaerahPasscode()) {
    return false;
  }
  const daerahAccount = getAccountByUsername('bjntimur');
  return !daerahAccount || !daerahAccount.password_hash;
}

interface SessionPayload {
  sub: string;
  role: UserRole;
  unitId: string;
  exp: number;
}

export function signSessionToken(user: AuthUser): string {
  const payload: SessionPayload = {
    sub: user.username,
    role: user.role,
    unitId: user.unitId,
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string): AuthUser | null {
  if (!token || typeof token !== 'string') {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) {
    return null;
  }

  const expectedSig = crypto
    .createHmac('sha256', RUNTIME_SESSION_SECRET)
    .update(encodedPayload)
    .digest();

  let actualSig: Buffer;
  try {
    actualSig = Buffer.from(signature, 'base64url');
  } catch {
    return null;
  }

  if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
    return null;
  }

  let parsed: SessionPayload;
  try {
    parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as SessionPayload;
  } catch {
    return null;
  }

  if (!parsed || typeof parsed.sub !== 'string' || typeof parsed.exp !== 'number') {
    return null;
  }
  if (parsed.exp < Date.now()) {
    return null;
  }

  const account = getAccountByUsername(parsed.sub);
  if (!account || account.role !== parsed.role || account.unit_id !== parsed.unitId) {
    return null;
  }

  return toAuthUser(account);
}
