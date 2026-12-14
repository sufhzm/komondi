import fs from 'node:fs';
import path from 'node:path';
import { PLATFORM_KEYS, type BotSettings, type WorkerConfig } from './config';
import type { ActiveHours, PlatformKey } from './types';

/**
 * Shared runtime settings between the admin panel (server.ts) and the worker.
 * The panel writes this file; the running worker watches it and applies changes
 * without a restart. No secrets are ever stored here.
 */

export const BOTS_SETTINGS_VERSION = 1;

export interface BotSettingsOverride {
  enabled: boolean;
  minMinutes: number;
  maxMinutes: number;
  activeHours: ActiveHours;
  recentProductLimit: number;
}

export interface BotsSettingsFile {
  version: number;
  updatedAt: string;
  /** Optional override of the DRY_RUN env. CLI --dry-run/--live always wins. */
  dryRun?: boolean;
  bots: Partial<Record<PlatformKey, BotSettingsOverride>>;
}

export interface ApplySettingsOptions {
  /** When true (CLI --dry-run / --live), the file cannot change the mode. */
  lockMode?: boolean;
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const parsed =
    typeof value === 'number' ? Math.trunc(value) : Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function asBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (['1', 'true', 'yes', 'on', 'enabled', 'oui'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'off', 'disabled', 'non'].includes(normalized)) return false;
  }
  return fallback;
}

/** Clamp an untrusted payload into a complete per-bot override. */
export function normalizeBotOverride(input: unknown, fallback: BotSettings): BotSettingsOverride {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const rawHours = (raw.activeHours && typeof raw.activeHours === 'object'
    ? raw.activeHours
    : {}) as Record<string, unknown>;

  const minMinutes = clampInt(raw.minMinutes, fallback.minMinutes, 1, 10080);
  return {
    enabled: asBoolean(raw.enabled, fallback.enabled),
    minMinutes,
    maxMinutes: Math.max(minMinutes, clampInt(raw.maxMinutes, fallback.maxMinutes, 1, 10080)),
    activeHours: {
      start: clampInt(rawHours.start, fallback.activeHours.start, 0, 23),
      end: clampInt(rawHours.end, fallback.activeHours.end, 0, 23),
    },
    recentProductLimit: clampInt(raw.recentProductLimit, fallback.recentProductLimit, 1, 50),
  };
}

/** Read the panel settings file. Returns null when the file is absent or broken. */
export function readBotsSettings(filePath: string): BotsSettingsFile | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as BotsSettingsFile;
    if (!parsed || typeof parsed !== 'object' || !parsed.bots || typeof parsed.bots !== 'object') {
      return null;
    }
    return {
      version: BOTS_SETTINGS_VERSION,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      dryRun: typeof parsed.dryRun === 'boolean' ? parsed.dryRun : undefined,
      bots: parsed.bots,
    };
  } catch {
    return null;
  }
}

/** Build a complete settings payload from the currently effective configuration. */
export function toBotsSettingsFile(
  config: WorkerConfig,
  updatedAt = new Date().toISOString()
): BotsSettingsFile {
  const bots = {} as Record<PlatformKey, BotSettingsOverride>;
  for (const key of PLATFORM_KEYS) {
    const bot = config.bots[key];
    bots[key] = {
      enabled: bot.enabled,
      minMinutes: bot.minMinutes,
      maxMinutes: bot.maxMinutes,
      activeHours: { ...bot.activeHours },
      recentProductLimit: bot.recentProductLimit,
    };
  }
  return {
    version: BOTS_SETTINGS_VERSION,
    updatedAt,
    dryRun: config.dryRun,
    bots,
  };
}

/**
 * Apply the saved settings onto the in-memory config. The BotRunner instances
 * hold references to `config.bots[key]`, so mutating those objects updates a
 * running worker instantly.
 */
export function applyBotsSettings(
  config: WorkerConfig,
  settings: BotsSettingsFile | null,
  options: ApplySettingsOptions = {}
): boolean {
  if (!settings) return false;

  if (!options.lockMode && typeof settings.dryRun === 'boolean') {
    config.dryRun = settings.dryRun;
  }

  for (const key of PLATFORM_KEYS) {
    const bot = config.bots[key];
    if (!bot) continue;

    if (!config.allowedPlatforms.includes(key)) {
      bot.enabled = false;
      continue;
    }

    const override = settings.bots?.[key];
    if (!override) continue;

    const normalized = normalizeBotOverride(override, bot);
    bot.enabled = normalized.enabled;
    bot.minMinutes = normalized.minMinutes;
    bot.maxMinutes = normalized.maxMinutes;
    bot.activeHours = normalized.activeHours;
    bot.recentProductLimit = normalized.recentProductLimit;
  }

  return true;
}

/** Atomic write used by the admin API. */
export function writeBotsSettings(filePath: string, settings: BotsSettingsFile): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const json = JSON.stringify(settings, null, 2);
  const tmpPath = `${filePath}.tmp-${process.pid}`;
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
