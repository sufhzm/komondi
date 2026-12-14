import { formatDateTime } from './timing';

export type LogLevel = 'info' | 'success' | 'warn' | 'error' | 'debug';

const ICONS: Record<LogLevel, string> = {
  info: 'ℹ️',
  success: '✅',
  warn: '⚠️',
  error: '❌',
  debug: '·',
};

let logTimeZone = 'Africa/Casablanca';

export function configureLogger(timeZone: string): void {
  if (timeZone) logTimeZone = timeZone;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export function log(scope: string, message: string, level: LogLevel = 'info'): void {
  const line = `[${formatDateTime(new Date(), logTimeZone)}] ${ICONS[level]} [${scope}] ${message}`;
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

/** Logs a multi-line ad preview without breaking the terminal layout. */
export function logBlock(scope: string, title: string, body: string): void {
  log(scope, title, 'debug');
  const lines = String(body).split(/\r?\n/);
  for (const line of lines) {
    console.log(`    │ ${line}`);
  }
}
