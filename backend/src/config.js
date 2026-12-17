import path from 'node:path';
import { isIP } from 'node:net';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { passwordHashPattern } from './password.js';

export const backendDirectory = fileURLToPath(new URL('../', import.meta.url));

export function loadConfig(env = process.env) {
  const portText = env.PORT ?? '3000';
  const port = Number(portText);
  if (!/^\d+$/.test(portText) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer from 1 to 65535.');
  }

  const corsOrigin = env.CORS_ORIGIN ?? 'http://localhost:5173';
  let originUrl;
  try {
    originUrl = new URL(corsOrigin);
  } catch {
    throw new Error('CORS_ORIGIN must be an HTTP(S) origin, such as http://localhost:5173.');
  }
  if (!['http:', 'https:'].includes(originUrl.protocol) || originUrl.origin !== corsOrigin) {
    throw new Error('CORS_ORIGIN must contain only scheme, host and optional port (no trailing slash).');
  }

  const databasePath = env.DB_PATH ?? '../database/facilimap.db';
  if (!databasePath.trim()) throw new Error('DB_PATH must not be empty.');
  const photoPath = env.PHOTO_DIR ?? '../private-uploads';
  if (!photoPath.trim()) throw new Error('PHOTO_DIR must not be empty.');
  const photoDirectory = path.resolve(backendDirectory, photoPath);
  const frontendDirectory = path.resolve(backendDirectory, '../frontend');
  const photoRelativeToFrontend = path.relative(frontendDirectory, photoDirectory);
  if (!photoRelativeToFrontend || (!photoRelativeToFrontend.startsWith('..') && !path.isAbsolute(photoRelativeToFrontend))) {
    throw new Error('PHOTO_DIR must be outside frontend/.');
  }

  // Trust only explicitly named reverse-proxy addresses/subnets, never all
  // forwarded headers or an arbitrary number of proxy hops.
  const trustedProxyIps = (env.TRUSTED_PROXY_IPS ?? '').split(',').map(value => value.trim()).filter(Boolean);
  for (const address of trustedProxyIps) {
    const [ip, prefix, extra] = address.split('/');
    const version = isIP(ip);
    if (!version || extra !== undefined || (prefix !== undefined &&
      (!/^\d+$/.test(prefix) || Number(prefix) < 1 || Number(prefix) > (version === 4 ? 32 : 128)))) {
      throw new Error('TRUSTED_PROXY_IPS must be comma-separated proxy IP addresses or CIDRs (never /0).');
    }
  }

  const email = (env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = env.ADMIN_PASSWORD ?? '';
  const passwordHash = env.ADMIN_PASSWORD_HASH ?? '';
  const jwtSecret = env.JWT_SECRET ?? '';
  const userId = (env.ADMIN_USER_ID ?? '').trim();
  let auth = null;
  if (email || password || passwordHash || jwtSecret || userId || env.NODE_ENV === 'production') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      throw new Error('ADMIN_EMAIL must be a valid email address.');
    }
    if (Boolean(password) === Boolean(passwordHash)) {
      throw new Error('Set exactly one of ADMIN_PASSWORD or ADMIN_PASSWORD_HASH.');
    }
    if (password && (password.length < 12 || Buffer.byteLength(password) > 1024)) {
      throw new Error('ADMIN_PASSWORD must be at least 12 characters and at most 1024 bytes.');
    }
    if (passwordHash && !passwordHashPattern.test(passwordHash)) {
      throw new Error('ADMIN_PASSWORD_HASH must use the supported scrypt-v1 format.');
    }
    if (Buffer.byteLength(jwtSecret) < 32 || jwtSecret.trim() !== jwtSecret) {
      throw new Error('JWT_SECRET must contain at least 32 bytes without surrounding whitespace.');
    }
    if (!userId) throw new Error('ADMIN_USER_ID must identify an existing admin USER.');
    auth = Object.freeze({ email, password, passwordHash, jwtSecret, userId });
  }

  return Object.freeze({
    port,
    corsOrigin,
    databasePath: path.resolve(backendDirectory, databasePath),
    photoDirectory,
    trustedProxyIps,
    auth,
  });
}

export function loadEnvironment() {
  // Existing environment variables take precedence over the local file.
  dotenv.config({ path: path.join(backendDirectory, '.env'), quiet: true });
  return loadConfig();
}
