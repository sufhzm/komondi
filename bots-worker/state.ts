import fs from 'node:fs';
import path from 'node:path';
import type { BotSettings } from './config';
import { errorMessage, log } from './logger';

export type BotStatus = 'idle' | 'published' | 'deferred' | 'skipped' | 'error';

export interface BotRuntimeState {
  key: string;
  label: string;
  enabled: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastProductId: string | null;
  recentProductIds: string[];
  publishedCount: number;
  deferredCount: number;
  skippedCount: number;
  errorCount: number;
  lastError: string | null;
  lastStatus: BotStatus;
  lastResult: string | null;
}

export interface HistoryEntry {
  at: string;
  bot: string;
  platform: string;
  productId?: string;
  productTitle?: string;
  status: 'published' | 'deferred' | 'skipped' | 'error';
  message: string;
  externalId?: string;
}

export interface PersistedState {
  version: number;
  updatedAt: string;
  bots: Record<string, BotRuntimeState>;
  history: HistoryEntry[];
}

const HISTORY_LIMIT = 200;

function numberOrZero(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function asStatus(value: unknown): BotStatus {
  return value === 'published' || value === 'deferred' || value === 'skipped' || value === 'error'
    ? value
    : 'idle';
}

/**
 * Atomic JSON state store. One file holds every bot's independent cursor,
 * recent product history and last error, so a restart never loses context.
 */
export class StateStore {
  readonly filePath: string;
  private state: PersistedState;
  private saveChain: Promise<void> = Promise.resolve();

  constructor(filePath: string, bots: BotSettings[]) {
    this.filePath = filePath;
    this.state = this.load(bots);
  }

  private load(bots: BotSettings[]): PersistedState {
    let loaded: PersistedState | null = null;

    if (fs.existsSync(this.filePath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as PersistedState;
        if (parsed && typeof parsed === 'object' && parsed.bots && typeof parsed.bots === 'object') {
          loaded = parsed;
        }
      } catch (error) {
        log('state', `تعذر قراءة ${this.filePath}: ${errorMessage(error)}`, 'warn');
        try {
          fs.copyFileSync(this.filePath, `${this.filePath}.corrupt-${Date.now()}`);
        } catch {
          // Best effort backup only.
        }
      }
    }

    const state: PersistedState = loaded ?? {
      version: 1,
      updatedAt: new Date().toISOString(),
      bots: {},
      history: [],
    };

    state.version = 1;
    state.bots = state.bots || {};
    state.history = Array.isArray(state.history) ? state.history.slice(0, HISTORY_LIMIT) : [];

    for (const settings of bots) {
      const previous = state.bots[settings.key];
      state.bots[settings.key] = {
        key: settings.key,
        label: settings.label,
        enabled: settings.enabled,
        lastRunAt: previous?.lastRunAt ?? null,
        nextRunAt: previous?.nextRunAt ?? null,
        lastProductId: previous?.lastProductId ?? null,
        recentProductIds: Array.isArray(previous?.recentProductIds)
          ? previous.recentProductIds.filter((id): id is string => typeof id === 'string').slice(0, 50)
          : [],
        publishedCount: numberOrZero(previous?.publishedCount),
        deferredCount: numberOrZero(previous?.deferredCount),
        skippedCount: numberOrZero(previous?.skippedCount),
        errorCount: numberOrZero(previous?.errorCount),
        lastError: typeof previous?.lastError === 'string' ? previous.lastError : null,
        lastStatus: asStatus(previous?.lastStatus),
        lastResult: typeof previous?.lastResult === 'string' ? previous.lastResult : null,
      };
    }

    return state;
  }

  get(key: string): BotRuntimeState {
    return this.state.bots[key];
  }

  all(): BotRuntimeState[] {
    return Object.values(this.state.bots);
  }

  history(): HistoryEntry[] {
    return this.state.history;
  }

  update(key: string, patch: Partial<BotRuntimeState>): void {
    const bot = this.state.bots[key];
    if (!bot) return;
    Object.assign(bot, patch);
    this.state.updatedAt = new Date().toISOString();
  }

  rememberProduct(key: string, productId: string, limit: number): void {
    const bot = this.state.bots[key];
    if (!bot) return;
    bot.lastProductId = productId;
    bot.recentProductIds = [productId, ...bot.recentProductIds.filter((id) => id !== productId)].slice(
      0,
      Math.max(1, limit)
    );
  }

  markPublished(
    key: string,
    info: {
      productId: string;
      productTitle: string;
      externalId?: string;
      dryRun?: boolean;
      details?: string;
    },
    recentLimit: number
  ): void {
    const bot = this.state.bots[key];
    if (!bot) return;
    const prefix = info.dryRun ? '[DRY_RUN] ' : '';
    bot.publishedCount += 1;
    bot.lastStatus = 'published';
    bot.lastError = null;
    bot.lastResult = `${prefix}${info.productTitle}${info.externalId ? ` (${info.externalId})` : ''}`;
    this.rememberProduct(key, info.productId, recentLimit);
    this.addHistory({
      at: new Date().toISOString(),
      bot: key,
      platform: bot.label,
      productId: info.productId,
      productTitle: info.productTitle,
      status: 'published',
      message: `${prefix}${info.details || 'تم النشر'}${info.externalId ? ` — ${info.externalId}` : ''}`,
      externalId: info.externalId,
    });
  }

  markDeferred(key: string, message: string): void {
    const bot = this.state.bots[key];
    if (!bot) return;
    bot.deferredCount += 1;
    bot.lastStatus = 'deferred';
    bot.lastError = null;
    bot.lastResult = message;
    this.addHistory({
      at: new Date().toISOString(),
      bot: key,
      platform: bot.label,
      status: 'deferred',
      message,
    });
  }

  markSkipped(key: string, message: string): void {
    const bot = this.state.bots[key];
    if (!bot) return;
    bot.skippedCount += 1;
    bot.lastStatus = 'skipped';
    bot.lastResult = message;
    this.addHistory({
      at: new Date().toISOString(),
      bot: key,
      platform: bot.label,
      status: 'skipped',
      message,
    });
  }

  markError(key: string, message: string): void {
    const bot = this.state.bots[key];
    if (!bot) return;
    bot.errorCount += 1;
    bot.lastStatus = 'error';
    bot.lastError = message;
    bot.lastResult = message;
    this.addHistory({
      at: new Date().toISOString(),
      bot: key,
      platform: bot.label,
      status: 'error',
      message,
    });
  }

  private addHistory(entry: HistoryEntry): void {
    this.state.history.unshift(entry);
    if (this.state.history.length > HISTORY_LIMIT) {
      this.state.history.length = HISTORY_LIMIT;
    }
    this.state.updatedAt = new Date().toISOString();
  }

  /** Serialized, atomic write. Errors never stop the bot scheduler. */
  save(): Promise<void> {
    const write = async () => {
      try {
        this.writeNow();
      } catch (error) {
        log('state', `تعذر حفظ الحالة في ${this.filePath}: ${errorMessage(error)}`, 'error');
      }
    };
    this.saveChain = this.saveChain.then(write, write);
    return this.saveChain;
  }

  private writeNow(): void {
    this.state.updatedAt = new Date().toISOString();
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const json = JSON.stringify(this.state, null, 2);
    const tmpPath = `${this.filePath}.tmp-${process.pid}`;
    fs.writeFileSync(tmpPath, json, 'utf-8');
    try {
      fs.renameSync(tmpPath, this.filePath);
    } catch {
      fs.writeFileSync(this.filePath, json, 'utf-8');
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // Ignore cleanup errors.
      }
    }
  }
}
