import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Small helper shared by the config loader, the publishers and the local OAuth
 * callback server. Tokens are written by the OAuth server after a successful
 * authorization (or refresh) and are never committed to Git.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));

export function tokenFilePath(file: string): string {
  return path.resolve(HERE, file);
}

export function readTokenFile(file: string): Record<string, unknown> | null {
  try {
    const filePath = tokenFilePath(file);
    if (!fs.existsSync(filePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * Read one string field from a token file. When `expiryField` is provided the
 * value is ignored once `savedAt + expires_in` has passed.
 */
export function readTokenField(file: string, field: string, expiryField = 'expires_in'): string {
  const parsed = readTokenFile(file);
  if (!parsed) return '';
  const token = typeof parsed[field] === 'string' ? String(parsed[field]).trim() : '';
  if (!token) return '';

  if (expiryField) {
    const expiresIn = Number(parsed[expiryField] || 0);
    const savedAt = Date.parse(String(parsed.savedAt || ''));
    if (expiresIn > 0 && Number.isFinite(savedAt) && Date.now() > savedAt + expiresIn * 1000) {
      return '';
    }
  }

  return token;
}

/** Atomic write so a crash never leaves a half-written token file. */
export function saveTokenFile(file: string, data: Record<string, unknown>): void {
  const filePath = tokenFilePath(file);
  const payload = { ...data, savedAt: new Date().toISOString() };
  const json = JSON.stringify(payload, null, 2);
  const tmpPath = `${filePath}.tmp-${process.pid}`;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(tmpPath, json, 'utf-8');
  try {
    fs.renameSync(tmpPath, filePath);
  } catch {
    fs.writeFileSync(filePath, json, 'utf-8');
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup errors.
    }
  }
}
