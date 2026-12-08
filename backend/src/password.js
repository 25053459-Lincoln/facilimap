import { randomBytes, scrypt, scryptSync, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
export const passwordHashPattern = /^scrypt-v1:[0-9a-f]{32}:[0-9a-f]{64}$/;

// One-time startup/offline hashing. Never store a plaintext password in SQLite.
export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 32, options).toString('hex');
  return `scrypt-v1:${salt}:${hash}`;
}

export async function verifyPassword(password, encoded) {
  if (!passwordHashPattern.test(encoded)) throw new Error('Invalid password hash configuration');
  const [, salt, hash] = encoded.split(':');
  const actual = await derive(password, salt, 32, options);
  return timingSafeEqual(actual, Buffer.from(hash, 'hex'));
}
