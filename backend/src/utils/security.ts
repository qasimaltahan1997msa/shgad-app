import crypto from 'crypto';
import { env } from '../config/env.js';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateBase32Secret(bytes = 20): string {
  const buf = crypto.randomBytes(bytes);
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function base32Decode(input: string): Buffer {
  const clean = input.replace(/=+$/g, '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** RFC 6238 TOTP code generator (SHA-1, 30s period, 6 digits) */
export function generateTotpCode(base32Secret: string, timestampMs = Date.now()): string {
  const counter = Math.floor(timestampMs / 1000 / 30);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);
  const key = base32Decode(base32Secret);
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binCode =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binCode % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(base32Secret: string, code: string, window = 1): boolean {
  const normalized = code.replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) return false;
  const now = Date.now();
  for (let delta = -window; delta <= window; delta++) {
    const expected = generateTotpCode(base32Secret, now + delta * 30_000);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(normalized))) {
      return true;
    }
  }
  return false;
}

function deriveAesKey(): Buffer {
  return crypto.createHash('sha256').update(env.totpEncryptionKey).digest();
}

export function encryptSecret(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', deriveAesKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(encoded: string): string {
  const [ivHex, tagHex, dataHex] = encoded.split(':');
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    deriveAesKey(),
    Buffer.from(ivHex, 'hex')
  );
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const dec = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return dec.toString('utf8');
}

export interface SignedEntitlementPayload {
  userId: string;
  tier: 'free' | 'plus';
  source: string;
  expiresAt: string | null;
  offlineValidUntil: string;
  issuedAt: string;
}

/**
 * Signs an offline entitlement token valid for at most 72 hours or the subscription expiry, whichever is sooner.
 */
export function signEntitlementToken(
  userId: string,
  tier: 'free' | 'plus',
  source: string,
  expiresAt: Date | null
): { payload: SignedEntitlementPayload; signature: string } {
  const now = new Date();
  const maxOffline = new Date(now.getTime() + 72 * 60 * 60 * 1000);
  const offlineUntil =
    tier === 'plus' && expiresAt
      ? new Date(Math.min(maxOffline.getTime(), expiresAt.getTime()))
      : maxOffline;

  const payload: SignedEntitlementPayload = {
    userId,
    tier,
    source,
    expiresAt: expiresAt ? expiresAt.toISOString() : null,
    offlineValidUntil: offlineUntil.toISOString(),
    issuedAt: now.toISOString(),
  };

  const canonical = JSON.stringify(payload);
  const signature = crypto
    .createHmac('sha256', env.entitlementSigningSecret)
    .update(canonical)
    .digest('hex');

  return { payload, signature };
}

export function verifyEntitlementToken(
  payload: SignedEntitlementPayload,
  signature: string
): boolean {
  const canonical = JSON.stringify(payload);
  const expected = crypto
    .createHmac('sha256', env.entitlementSigningSecret)
    .update(canonical)
    .digest('hex');
  if (expected.length !== signature.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}

/** Sanitizes user/CMS text against scripts, event handlers, and arbitrary javascript:/data: links */
export function sanitizePlainText(input: string): string {
  return input
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/javascript:/gi, '')
    .replace(/data:text\/html/gi, '')
    .trim();
}

/** Neutralizes Excel/CSV formula injection (=, +, -, @, tab, CR) */
export function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    str = `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const REDACT_KEYS = new Set([
  'password',
  'password_hash',
  'totp_secret',
  'totp_secret_enc',
  'token',
  'refresh_token',
  'access_token',
  'secret',
  'authorization',
]);

export function redactSecrets(obj: unknown): Record<string, unknown> {
  if (!obj || typeof obj !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (REDACT_KEYS.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = redactSecrets(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}
