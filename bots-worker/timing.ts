import type { ActiveHours } from './types';

/**
 * Returns an integer in [min, max] (both inclusive).
 */
export function randomInt(min: number, max: number): number {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  if (hi <= lo) return lo;
  return Math.floor(Math.random() * (hi - lo + 1)) + lo;
}

/**
 * Random delay inside [minMinutes, maxMinutes], returned in milliseconds.
 * Every bot has its own min/max range, so every platform gets its own rhythm.
 */
export function randomDelayMs(minMinutes: number, maxMinutes: number): number {
  const lo = Math.max(1, Number(minMinutes) || 1);
  const hi = Math.max(lo, Number(maxMinutes) || lo);
  const minutes = lo + Math.random() * (hi - lo);
  return Math.round(minutes * 60_000);
}

/** Human-friendly number of minutes, e.g. "12.4" or "95". */
export function minutesLabel(ms: number): string {
  const minutes = Math.max(0, ms) / 60_000;
  return minutes >= 10 ? String(Math.round(minutes)) : minutes.toFixed(1);
}

export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

/** Current hour (0-23) in the configured timezone. */
export function getHourInTimeZone(date: Date, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: '2-digit',
      hour12: false,
    }).formatToParts(date);
    const hourPart = parts.find((part) => part.type === 'hour');
    const hour = Number(hourPart?.value);
    if (!Number.isFinite(hour)) return date.getHours();
    return hour === 24 ? 0 : hour;
  } catch {
    return date.getHours();
  }
}

/**
 * Active hours support normal ranges (09 -> 23) and overnight ranges (22 -> 06).
 * start === end means "active all day".
 */
export function isWithinActiveHours(hours: ActiveHours, date: Date, timeZone: string): boolean {
  const start = ((Math.floor(hours.start) % 24) + 24) % 24;
  const end = ((Math.floor(hours.end) % 24) + 24) % 24;
  if (start === end) return true;

  const hour = getHourInTimeZone(date, timeZone);
  if (start < end) return hour >= start && hour < end;
  return hour >= start || hour < end;
}

export function formatDateTime(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('sv-SE', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return date.toISOString().replace('T', ' ').slice(0, 19);
  }
}

export function formatClock(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }
}

export function formatHourRange(hours: ActiveHours): string {
  const pad = (value: number) => String(((Math.floor(value) % 24) + 24) % 24).padStart(2, '0');
  return `${pad(hours.start)}:00 → ${pad(hours.end)}:00`;
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}
