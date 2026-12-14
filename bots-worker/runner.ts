import type { BotSettings, WorkerConfig } from './config';
import { buildAdContent } from './adBuilder';
import { errorMessage, log, logBlock } from './logger';
import type { Publisher } from './platforms/types';
import { ProductSource } from './productSource';
import { StateStore } from './state';
import {
  formatDateTime,
  formatHourRange,
  isWithinActiveHours,
  minutesLabel,
  randomDelayMs,
} from './timing';
import type { StoreProduct } from './types';

function delayLabel(ms: number): string {
  if (ms < 60_000) return `${Math.max(0, Math.round(ms / 1000))} ثانية`;
  return `${minutesLabel(ms)} دقيقة`;
}

/**
 * One autonomous loop per platform. Each runner owns its own timer, its own
 * recent-product history and its own active-hours window.
 */
export class BotRunner {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private stopped = false;

  constructor(
    readonly settings: BotSettings,
    private readonly config: WorkerConfig,
    private readonly products: ProductSource,
    private readonly state: StateStore,
    private readonly publisher: Publisher
  ) {}

  private get scope(): string {
    return this.settings.key;
  }

  /** Starts the loop after a random initial delay so all bots never fire together. */
  async start(initialDelaySeconds: number): Promise<void> {
    if (!this.settings.enabled) {
      log(this.scope, 'معطّل — لن يبدأ هذا البوت.', 'warn');
      return;
    }

    this.stopped = false;
    const delayMs = Math.max(0, initialDelaySeconds) * 1000;
    const next = new Date(Date.now() + delayMs);
    this.state.update(this.settings.key, { enabled: true, nextRunAt: next.toISOString() });
    await this.state.save();

    log(
      this.scope,
      `تم تشغيل البوت. أول تشغيل بعد ${delayLabel(delayMs)} (${formatDateTime(
        next,
        this.config.timeZone
      )})`
    );

    this.timer = setTimeout(() => {
      void this.tick();
    }, delayMs);
  }

  /** `npm run bots:once` / `--once` mode: one cycle without scheduling. */
  async runOnce(): Promise<void> {
    if (!this.settings.enabled) {
      log(this.scope, 'معطّل — تم تخطي التشغيل التجريبي.', 'warn');
      return;
    }

    this.running = true;
    try {
      await this.executeOnce();
    } catch (error) {
      await this.recordError(error);
    } finally {
      this.running = false;
    }
  }

  stop(): void {
    this.stopped = true;
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /**
   * Reconcile this runner with settings changed from the admin panel.
   * Called by the worker's settings watcher; safe to call at any time.
   */
  async applyRuntimeSettings(): Promise<void> {
    if (!this.settings.enabled) {
      const hadTimer = Boolean(this.timer);
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      this.state.update(this.settings.key, { enabled: false, nextRunAt: null });
      await this.state.save();
      if (hadTimer) {
        log(this.scope, '⏸️ تم تعطيل البوت من لوحة التحكم. تم إلغاء التشغيل القادم.', 'warn');
      }
      return;
    }

    this.state.update(this.settings.key, { enabled: true });

    if (this.timer || this.running || this.stopped) {
      await this.state.save();
      log(this.scope, '⚙️ تم تحديث الإعدادات. ستُطبق على التشغيل القادم.', 'debug');
      return;
    }

    const delayMs = 5_000 + Math.floor(Math.random() * 10_000);
    const next = new Date(Date.now() + delayMs);
    this.state.update(this.settings.key, { nextRunAt: next.toISOString() });
    await this.state.save();

    log(
      this.scope,
      `▶️ تم تفعيل البوت من لوحة التحكم. أول تشغيل ${formatDateTime(
        next,
        this.config.timeZone
      )} (بعد ${delayLabel(delayMs)})`
    );

    this.timer = setTimeout(() => {
      void this.tick();
    }, delayMs);
  }

  private async tick(): Promise<void> {
    if (this.running || this.stopped) return;

    if (!this.settings.enabled) {
      this.timer = null;
      log(this.scope, 'معطّل — تم تخطي هذه الدورة.', 'debug');
      return;
    }

    this.running = true;

    try {
      await this.executeOnce();
    } catch (error) {
      // A single platform failure must never stop the other bots.
      await this.recordError(error);
    } finally {
      this.running = false;
      if (!this.stopped && this.settings.enabled) {
        await this.scheduleNext('توقيت عشوائي جديد');
      }
    }
  }

  private async executeOnce(): Promise<void> {
    const now = new Date();
    this.state.update(this.settings.key, {
      lastRunAt: now.toISOString(),
      enabled: this.settings.enabled,
    });
    await this.state.save();

    if (!isWithinActiveHours(this.settings.activeHours, now, this.config.timeZone)) {
      const message = `خارج ساعات النشاط (${formatHourRange(
        this.settings.activeHours
      )}). تم التأجيل.`;
      this.state.markDeferred(this.settings.key, message);
      await this.state.save();
      log(this.scope, `⏸️ ${message}`, 'warn');
      return;
    }

    const products = await this.products.getProducts();
    const candidates = products.filter(
      (product) => !this.publisher.filterProduct || this.publisher.filterProduct(product, this.config)
    );

    if (candidates.length === 0) {
      const message =
        'لا توجد منتجات مناسبة للنشر (تحقق من وجود فيديو للمنصات التي تتطلبه).';
      this.state.markSkipped(this.settings.key, message);
      await this.state.save();
      log(this.scope, `⏭️ ${message}`, 'warn');
      return;
    }

    const runtime = this.state.get(this.settings.key);
    const product = pickProduct(candidates, runtime.recentProductIds);
    const ad = buildAdContent(product, this.settings.key, this.config);

    log(this.scope, `🚀 محاولة نشر: ${product.title} (${product.id})`);
    if (this.config.logAdText) {
      const preview = this.settings.key === 'x' ? ad.xText : ad.text;
      logBlock(this.scope, 'نص الإعلان:', preview);
    }

    const result = await this.publisher.publish({ product, ad }, this.config);

    if (result.ok) {
      this.state.markPublished(
        this.settings.key,
        {
          productId: product.id,
          productTitle: product.title,
          externalId: result.externalId,
          dryRun: result.dryRun,
          details: result.details,
        },
        this.settings.recentProductLimit
      );
      await this.state.save();

      const prefix = result.dryRun ? '[DRY_RUN] ' : '';
      log(
        this.scope,
        `✅ ${prefix}تم النشر: ${product.title}${
          result.externalId ? ` — ${result.externalId}` : ''
        }`,
        'success'
      );
      if (result.details) log(this.scope, result.details, 'debug');
      return;
    }

    if (result.skipped) {
      const message = result.reason || 'تم التخطي بدون سبب محدد';
      this.state.markSkipped(this.settings.key, message);
      await this.state.save();
      log(this.scope, `⏭️ ${message}`, 'warn');
      return;
    }

    throw new Error(result.reason || 'فشل النشر بدون رسالة خطأ');
  }

  private async recordError(error: unknown): Promise<void> {
    const message = errorMessage(error);
    this.state.markError(this.settings.key, message);
    await this.state.save();
    log(this.scope, `❌ ${message}`, 'error');
  }

  private async scheduleNext(reason: string): Promise<void> {
    const delayMs = randomDelayMs(this.settings.minMinutes, this.settings.maxMinutes);
    const next = new Date(Date.now() + delayMs);

    this.state.update(this.settings.key, { nextRunAt: next.toISOString() });
    await this.state.save();

    log(
      this.scope,
      `⏳ ${reason}: التشغيل القادم ${formatDateTime(
        next,
        this.config.timeZone
      )} (بعد ${minutesLabel(delayMs)} دقيقة، النطاق ${this.settings.minMinutes}-${
        this.settings.maxMinutes
      } دقيقة)`
    );

    if (!this.stopped) {
      this.timer = setTimeout(() => {
        void this.tick();
      }, delayMs);
    }
  }
}

/**
 * Prefer products this bot has not used recently. If every product is in the
 * recent list, fall back to anything except the immediately previous product.
 */
export function pickProduct(products: StoreProduct[], recentIds: string[]): StoreProduct {
  if (products.length === 0) throw new Error('لا توجد منتجات للاختيار منها');

  const recent = recentIds.filter(Boolean);
  let pool = products.filter((product) => !recent.includes(product.id));
  if (pool.length === 0) pool = products.filter((product) => product.id !== recent[0]);
  if (pool.length === 0) pool = products;

  return pool[Math.floor(Math.random() * pool.length)];
}
