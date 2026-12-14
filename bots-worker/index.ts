import fs from 'node:fs';
import path from 'node:path';
import {
  CLI,
  PLATFORM_KEYS,
  loadConfig,
  platformHasCredentials,
  type WorkerConfig,
} from './config';
import { configureLogger, log } from './logger';
import { PUBLISHERS } from './platforms';
import { ProductSource } from './productSource';
import { BotRunner } from './runner';
import { applyBotsSettings, readBotsSettings } from './settings';
import { StateStore } from './state';
import { formatHourRange, randomInt } from './timing';

function printHelp(): void {
  console.log(`
KOMONDI — Social Bots Worker (خلفية مستقلة عن واجهة المتجر)

الاستعمال:
  npm run bots           تشغيل البوتات باستمرار (توقيت عشوائي لكل منصة)
  npm run bots:dry       محاكاة كاملة بدون نشر حقيقي
  npm run bots:once      دورة واحدة لكل بوت ثم الخروج (مفيد للاختبار)
  npm run bots:test      دورة واحدة + محاكاة (بدون أي نشر)

خيارات مباشرة:
  tsx bots-worker/index.ts --once
  tsx bots-worker/index.ts --dry-run
  tsx bots-worker/index.ts --live

الإعدادات تُقرأ من .env في جذر المشروع ثم من bots-worker/.env.
راجع bots-worker/.env.example و bots-worker/README.md.
`);
}

function printBanner(config: WorkerConfig): void {
  const mode = config.dryRun ? 'DRY_RUN (محاكاة فقط — لا نشر حقيقي)' : 'LIVE (نشر حقيقي)';
  const lines = [
    '==============================================================',
    '  KOMONDI — Social Bots Worker (1 Bot = 1 Platform)',
    '==============================================================',
    `  Mode      : ${mode}`,
    `  Store     : ${config.storeBaseUrl}`,
    `  Products  : ${config.productsApiUrl}`,
    `  Fallback  : ${config.productsFile}`,
    `  State     : ${config.stateFile}`,
    `  Settings  : ${config.settingsFile}`,
    `  Timezone  : ${config.timeZone}`,
    '',
    '  Bots:',
  ];

  for (const key of PLATFORM_KEYS) {
    const bot = config.bots[key];
    const credentials = platformHasCredentials(key, config.credentials);
    lines.push(
      `   - ${key.padEnd(9)} | ${bot.enabled ? 'ENABLED ' : 'disabled'} | كل ${
        bot.minMinutes
      }-${bot.maxMinutes} دقيقة | نشاط ${formatHourRange(bot.activeHours)} | ${
        credentials ? 'credentials OK' : 'no credentials'
      }`
    );
  }

  lines.push('==============================================================');
  console.log(lines.join('\n'));
}

function printSummary(state: StateStore): void {
  const lines = ['', '— ملخص حالة البوتات —'];
  for (const bot of state.all()) {
    lines.push(
      `${bot.key.padEnd(9)} | منشور: ${bot.publishedCount} | مؤجل: ${bot.deferredCount} | متخطى: ${
        bot.skippedCount
      } | أخطاء: ${bot.errorCount} | آخر حالة: ${bot.lastStatus}`
    );
  }
  console.log(lines.join('\n'));
}

function uniqueInitialJitter(maxSeconds: number, used: Set<number>): number {
  if (maxSeconds <= 0) return 0;
  let seconds = 0;
  let guard = 0;
  do {
    seconds = randomInt(0, maxSeconds);
    guard += 1;
  } while (used.has(seconds) && used.size <= maxSeconds && guard < 100);
  used.add(seconds);
  return seconds;
}

/**
 * The admin panel writes bots-worker/settings.json. Poll its mtime so a running
 * worker applies toggles, intervals and active hours within a few seconds.
 */
function startSettingsWatcher(config: WorkerConfig, runners: BotRunner[]): NodeJS.Timeout {
  let lastMtime = 0;
  try {
    lastMtime = fs.statSync(config.settingsFile).mtimeMs;
  } catch {
    // File does not exist yet: the first save will be detected.
  }

  let applying = false;

  const applyLatest = async () => {
    if (applying) return;
    applying = true;
    try {
      const settings = readBotsSettings(config.settingsFile);
      if (!settings) return;

      const previousMode = config.dryRun;
      applyBotsSettings(config, settings, { lockMode: CLI.dryRun !== undefined });

      if (previousMode !== config.dryRun) {
        log(
          'settings',
          `تم تغيير الوضع من لوحة التحكم إلى ${
            config.dryRun ? 'DRY_RUN (محاكاة)' : 'LIVE (نشر حقيقي)'
          }.`,
          config.dryRun ? 'warn' : 'success'
        );
      }

      log('settings', 'تم تحميل إعدادات جديدة من لوحة التحكم.', 'info');
      for (const runner of runners) {
        await runner.applyRuntimeSettings();
      }
    } finally {
      applying = false;
    }
  };

  return setInterval(() => {
    let mtime = 0;
    try {
      mtime = fs.statSync(config.settingsFile).mtimeMs;
    } catch {
      // Keep the previous settings when the file is temporarily missing.
    }
    if (mtime === lastMtime) return;
    lastMtime = mtime;
    void applyLatest();
  }, 3000);
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Register the long-running worker so the admin panel sees it even when it was
 * started from a terminal. Returns a cleanup callback.
 */
function registerWorkerPid(config: WorkerConfig): () => void {
  try {
    const existing = Number.parseInt(fs.readFileSync(config.workerPidFile, 'utf-8').trim(), 10);
    if (Number.isFinite(existing) && existing !== process.pid && isProcessAlive(existing)) {
      log(
        'worker',
        `يوجد عامل آخر يعمل بالفعل (PID ${existing}). لن يتم تشغيل نسخة مكررة.`,
        'error'
      );
      process.exit(1);
    }
  } catch {
    // No previous pid file.
  }

  fs.mkdirSync(path.dirname(config.workerPidFile), { recursive: true });
  fs.writeFileSync(config.workerPidFile, String(process.pid), 'utf-8');

  return () => {
    try {
      const current = Number.parseInt(fs.readFileSync(config.workerPidFile, 'utf-8').trim(), 10);
      if (current === process.pid) fs.unlinkSync(config.workerPidFile);
    } catch {
      // Best effort cleanup.
    }
  };
}


async function main(): Promise<void> {
  const config = loadConfig();
  configureLogger(config.timeZone);

  if (CLI.help) {
    printHelp();
    return;
  }

  if (
    applyBotsSettings(config, readBotsSettings(config.settingsFile), {
      lockMode: CLI.dryRun !== undefined,
    })
  ) {
    log('settings', `تم تطبيق إعدادات لوحة التحكم من ${config.settingsFile}`, 'info');
  }

  printBanner(config);

  const state = new StateStore(
    config.stateFile,
    PLATFORM_KEYS.map((key) => config.bots[key])
  );
  const productSource = new ProductSource(config);
  const runners = PLATFORM_KEYS.map(
    (key) =>
      new BotRunner(
        config.bots[key],
        config,
        productSource,
        state,
        PUBLISHERS[key]
      )
  );

  if (config.once) {
    const enabled = runners.filter((runner) => runner.settings.enabled);
    if (enabled.length === 0) {
      log('worker', 'لا يوجد أي بوت مفعّل. لن يتم تشغيل أي دورة.', 'warn');
      await state.save();
      printSummary(state);
      return;
    }

    log('worker', `وضع الدورة الواحدة (--once) — ${enabled.length} بوت.`, 'info');
    await Promise.allSettled(enabled.map((runner) => runner.runOnce()));
    await state.save();
    printSummary(state);
    // Firestore keeps a WebChannel open; force a clean exit in one-shot mode.
    setTimeout(() => process.exit(0), 150).unref();
    return;
  }

  const enabled = runners.filter((runner) => runner.settings.enabled);
  if (enabled.length === 0) {
    log(
      'worker',
      'لا يوجد أي بوت مفعّل حالياً. العامل ينتظر التفعيل من لوحة التحكم (أو أضف بيانات الاعتماد في .env).',
      'warn'
    );
    await state.save();
    registerWorkerPid(config);
    startSettingsWatcher(config, runners);
    return;
  }

  const unregisterWorkerPid = registerWorkerPid(config);

  const usedJitters = new Set<number>();
  for (const runner of enabled) {
    const initialJitter = uniqueInitialJitter(config.initialJitterMaxSeconds, usedJitters);
    await runner.start(initialJitter);
  }

  const watcher = startSettingsWatcher(config, runners);

  log(
    'worker',
    `يعمل الآن ${enabled.length} بوت. اضغط Ctrl+C للإيقاف الآمن.`,
    'success'
  );

  const shutdown = async (signal: string) => {
    log('worker', `تم استلام ${signal}. إيقاف البوتات وحفظ الحالة...`, 'warn');
    clearInterval(watcher);
    runners.forEach((runner) => runner.stop());
    unregisterWorkerPid();
    await state.save();
    log('worker', 'تم الإيقاف بأمان.', 'success');
    process.exit(0);
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

main().catch((error) => {
  console.error('فشل تشغيل bots-worker:', error);
  process.exitCode = 1;
});
