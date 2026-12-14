import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import {
  PLATFORM_KEYS,
  PROJECT_ROOT,
  loadConfig,
  platformHasCredentials,
  type WorkerConfig,
} from './config';
import {
  applyBotsSettings,
  normalizeBotOverride,
  readBotsSettings,
  toBotsSettingsFile,
  writeBotsSettings,
  type BotsSettingsFile,
} from './settings';
import type { PersistedState } from './state';
import type { PlatformKey } from './types';

/**
 * Server-side control surface for the admin panel.
 * It reads effective settings + worker state, and can start/stop the worker or
 * launch a single dry-run cycle for one platform. Secrets are never returned.
 */

const TSX_CLI = path.resolve(PROJECT_ROOT, 'node_modules/tsx/dist/cli.mjs');
const TEST_STATE_FILE = 'bots-worker/state.test.json';
const TEST_TIMEOUT_MS = 120_000;
const MAX_OUTPUT_CHARS = 20_000;

export interface BotsPanelBot {
  key: PlatformKey;
  label: string;
  enabled: boolean;
  minMinutes: number;
  maxMinutes: number;
  activeHours: { start: number; end: number };
  recentProductLimit: number;
  credentials: boolean;
  allowed: boolean;
  status: Record<string, unknown> | null;
}

export interface BotsPanelWorker {
  running: boolean;
  pid: number | null;
  lastStateUpdate: string | null;
  logFile: string;
}

export interface BotsPanelHistoryEntry {
  at: string;
  bot: string;
  platform: string;
  productId?: string;
  productTitle?: string;
  status: 'published' | 'deferred' | 'skipped' | 'error';
  message: string;
  externalId?: string;
}

export interface BotsPanelSnapshot {
  ok: true;
  mode: 'dry' | 'live';
  dryRun: boolean;
  timeZone: string;
  settingsFile: string;
  stateFile: string;
  settingsUpdatedAt: string | null;
  bots: BotsPanelBot[];
  worker: BotsPanelWorker;
  history: BotsPanelHistoryEntry[];
}

export interface ControlResult<T = undefined> {
  ok: boolean;
  status: number;
  error?: string;
  data?: T;
}

function currentConfig(): { config: WorkerConfig; settings: BotsSettingsFile | null } {
  const config = loadConfig();
  const settings = readBotsSettings(config.settingsFile);
  applyBotsSettings(config, settings, { lockMode: false });
  return { config, settings };
}

function readState(config: WorkerConfig): PersistedState | null {
  try {
    if (!fs.existsSync(config.stateFile)) return null;
    const parsed = JSON.parse(fs.readFileSync(config.stateFile, 'utf-8')) as PersistedState;
    if (!parsed || typeof parsed !== 'object' || !parsed.bots) return null;
    return parsed;
  } catch {
    return null;
  }
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function readPidFile(config: WorkerConfig): number | null {
  try {
    const parsed = Number.parseInt(fs.readFileSync(config.workerPidFile, 'utf-8').trim(), 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function clearStalePidFile(config: WorkerConfig, pid: number | null): void {
  if (!pid) return;
  try {
    if (!isProcessAlive(pid)) fs.unlinkSync(config.workerPidFile);
  } catch {
    // Best effort.
  }
}

export function getBotsPanelSnapshot(): BotsPanelSnapshot {
  const { config, settings } = currentConfig();
  const state = readState(config);
  const pid = readPidFile(config);
  const running = Boolean(pid && isProcessAlive(pid));
  if (!running) clearStalePidFile(config, pid);

  return {
    ok: true,
    mode: config.dryRun ? 'dry' : 'live',
    dryRun: config.dryRun,
    timeZone: config.timeZone,
    settingsFile: config.settingsFile,
    stateFile: config.stateFile,
    settingsUpdatedAt: settings?.updatedAt ?? null,
    bots: PLATFORM_KEYS.map((key) => {
      const bot = config.bots[key];
      const runtime = (state?.bots?.[key] as unknown as Record<string, unknown> | undefined) ?? null;
      return {
        key,
        label: bot.label,
        enabled: bot.enabled,
        minMinutes: bot.minMinutes,
        maxMinutes: bot.maxMinutes,
        activeHours: { ...bot.activeHours },
        recentProductLimit: bot.recentProductLimit,
        credentials: platformHasCredentials(key, config.credentials),
        allowed: config.allowedPlatforms.includes(key),
        status: runtime,
      };
    }),
    worker: {
      running,
      pid: running ? pid : null,
      lastStateUpdate: state?.updatedAt ?? null,
      logFile: config.workerLogFile,
    },
    history: Array.isArray(state?.history) ? state.history.slice(0, 25) : [],
  };
}

export function saveBotsPanelSettings(
  body: unknown
): ControlResult<BotsPanelSnapshot> {  const { config, settings } = currentConfig();
  const payload = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const next = toBotsSettingsFile(config);

  if (typeof payload.dryRun === 'boolean') {
    next.dryRun = payload.dryRun;
  } else if (typeof settings?.dryRun === 'boolean') {
    next.dryRun = settings.dryRun;
  } else {
    delete next.dryRun;
  }

  const botsBody =
    payload.bots && typeof payload.bots === 'object'
      ? (payload.bots as Record<string, unknown>)
      : {};

  for (const key of PLATFORM_KEYS) {
    const input = botsBody[key];
    if (input === undefined) continue;
    next.bots[key] = normalizeBotOverride(input, config.bots[key]);
  }

  try {
    writeBotsSettings(config.settingsFile, next);
  } catch (error: any) {
    return {
      ok: false,
      status: 500,
      error: `تعذر حفظ الإعدادات: ${error?.message || error}`,
    };
  }

  return { ok: true, status: 200, data: getBotsPanelSnapshot() };
}

function tailFile(filePath: string, maxChars = 4000): string {
  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    return content.length > maxChars ? `…${content.slice(-maxChars)}` : content;
  } catch {
    return '';
  }
}

export function startBotsWorker(): ControlResult<{ pid: number | null; already: boolean }> {
  const { config } = currentConfig();
  const existingPid = readPidFile(config);
  if (existingPid && isProcessAlive(existingPid)) {
    return { ok: true, status: 200, data: { pid: existingPid, already: true } };
  }
  clearStalePidFile(config, existingPid);

  if (!fs.existsSync(TSX_CLI)) {
    return {
      ok: false,
      status: 500,
      error: 'لم يتم العثور على tsx. شغّل npm install أولاً.',
    };
  }

  try {
    fs.mkdirSync(path.dirname(config.workerLogFile), { recursive: true });
    const logFd = fs.openSync(config.workerLogFile, 'a');
    const child = spawn(process.execPath, [TSX_CLI, 'bots-worker/index.ts'], {
      cwd: PROJECT_ROOT,
      detached: true,
      windowsHide: true,
      stdio: ['ignore', logFd, logFd],
      env: { ...process.env },
    });
    child.on('error', () => {
      // Reported through the pid check below / log file.
    });
    child.unref();
    fs.closeSync(logFd);

    // The tsx CLI spawns the real worker process, so the worker itself writes
    // its own pid file during startup. We only track the launcher here.
    return { ok: true, status: 200, data: { pid: child.pid ?? null, already: false } };
  } catch (error: any) {
    return {
      ok: false,
      status: 500,
      error: `تعذر تشغيل العامل: ${error?.message || error}`,
    };
  }
}

/**
 * Verify a just-spawned worker stayed alive. The tsx CLI boots the real worker
 * as a child process, so poll briefly for the pid file it writes on startup.
 */
export async function confirmBotsWorkerStarted(): Promise<
  ControlResult<{ running: boolean; pid?: number; output?: string }>
> {
  const { config } = currentConfig();

  for (let attempt = 0; attempt < 12; attempt += 1) {
    const pid = readPidFile(config);
    if (pid && isProcessAlive(pid)) {
      return { ok: true, status: 200, data: { running: true, pid } };
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }

  const pid = readPidFile(config);
  clearStalePidFile(config, pid);
  return {
    ok: false,
    status: 500,
    error: 'توقف العامل مباشرة بعد التشغيل. راجع سجل worker.log.',
    data: { running: false, output: tailFile(config.workerLogFile) },
  };
}

export function stopBotsWorker(): ControlResult<{ stopped: boolean }> {
  const { config } = currentConfig();
  const pid = readPidFile(config);

  if (!pid || !isProcessAlive(pid)) {
    clearStalePidFile(config, pid);
    return { ok: true, status: 200, data: { stopped: true } };
  }

  try {
    if (process.platform === 'win32') {
      const result = spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], {
        windowsHide: true,
        encoding: 'utf-8',
      });
      if (result.error) throw result.error;
    } else {
      process.kill(pid, 'SIGTERM');
    }
  } catch (error: any) {
    return {
      ok: false,
      status: 500,
      error: `تعذر إيقاف العامل (PID ${pid}): ${error?.message || error}`,
    };
  }

  try {
    fs.unlinkSync(config.workerPidFile);
  } catch {
    // Best effort.
  }

  return { ok: true, status: 200, data: { stopped: true } };
}

const activeTestRuns = new Set<string>();

export interface BotTestResult {
  ok: boolean;
  code: number | null;
  timedOut: boolean;
  output: string;
  durationMs: number;
}

/** One isolated dry-run cycle for a single platform (never publishes). */
export function runBotTest(key: PlatformKey): Promise<BotTestResult> {
  if (activeTestRuns.has(key)) {
    return Promise.resolve({
      ok: false,
      code: null,
      timedOut: false,
      output: 'هناك تجربة جارية بالفعل لهذا البوت. انتظر انتهاءها.',
      durationMs: 0,
    });
  }

  if (!fs.existsSync(TSX_CLI)) {
    return Promise.resolve({
      ok: false,
      code: null,
      timedOut: false,
      output: 'لم يتم العثور على tsx. شغّل npm install أولاً.',
      durationMs: 0,
    });
  }

  activeTestRuns.add(key);
  const startedAt = Date.now();

  return new Promise((resolve) => {
    const chunks: string[] = [];
    let size = 0;
    let finished = false;
    let timedOut = false;

    const push = (chunk: Buffer | string) => {
      if (size >= MAX_OUTPUT_CHARS) return;
      const text = chunk.toString();
      const remaining = MAX_OUTPUT_CHARS - size;
      chunks.push(text.slice(0, remaining));
      size += Math.min(text.length, remaining);
    };

    const child = spawn(
      process.execPath,
      [TSX_CLI, 'bots-worker/index.ts', '--once', '--dry-run'],
      {
        cwd: PROJECT_ROOT,
        windowsHide: true,
        env: {
          ...process.env,
          BOTS_PLATFORMS: key,
          BOTS_STATE_FILE: TEST_STATE_FILE,
          BOTS_LOG_AD_TEXT: 'true',
        },
      }
    );

    const finish = (code: number | null) => {
      if (finished) return;
      finished = true;
      activeTestRuns.delete(key);
      clearTimeout(timer);
      resolve({
        ok: code === 0 && !timedOut,
        code,
        timedOut,
        output: chunks.join(''),
        durationMs: Date.now() - startedAt,
      });
    };

    const timer = setTimeout(() => {
      timedOut = true;
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true });
      } else {
        child.kill('SIGKILL');
      }
      finish(null);
    }, TEST_TIMEOUT_MS);

    child.stdout.on('data', push);
    child.stderr.on('data', push);
    child.on('error', (error) => {
      push(`\n${error.message}`);
      finish(null);
    });
    child.on('close', (code) => finish(code));
  });
}
