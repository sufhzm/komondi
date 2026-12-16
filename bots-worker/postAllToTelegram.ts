/**
 * One-off helper: publishes every catalogue product to the Telegram channel,
 * skipping products that are already visible on the public channel page, so a
 * rerun never posts the same product twice.
 *
 * Usage:
 *   npx tsx bots-worker/postAllToTelegram.ts            # real posts
 *   npx tsx bots-worker/postAllToTelegram.ts --dry-run  # simulation only
 */
import fs from 'node:fs';
import path from 'node:path';
import { CLI, loadConfig } from './config';
import { ProductSource } from './productSource';
import { buildAdContent } from './adBuilder';
import { telegramPublisher } from './platforms/telegram';
import { errorMessage, log } from './logger';
import type { StoreProduct } from './types';

const CHANNEL_URL = 'https://t.me/s/komondi';
const POSTED_FILE = path.resolve(process.cwd(), 'bots-worker', 'telegram-posted.json');

function readPostedIds(): Set<string> {
  try {
    const parsed = JSON.parse(fs.readFileSync(POSTED_FILE, 'utf-8'));
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

function savePostedIds(ids: Set<string>): void {
  try {
    fs.writeFileSync(POSTED_FILE, JSON.stringify(Array.from(ids), null, 2));
  } catch (error) {
    log('telegram', `تعذر حفظ سجل المنشورات: ${errorMessage(error)}`, 'warn');
  }
}

/** Reads the public channel page and returns the posted message texts. */
async function fetchChannelTexts(): Promise<string[]> {
  const response = await fetch(CHANNEL_URL, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${CHANNEL_URL}`);
  const html = await response.text();
  const texts: string[] = [];
  const re = /<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(html))) {
    const raw = match[1]
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'");
    texts.push(raw);
  }
  return texts;
}

function alreadyPosted(product: StoreProduct, channelTexts: string[], postedIds: Set<string>): boolean {
  if (postedIds.has(product.id)) return true;
  const title = String(product.title || '').trim();
  if (!title) return false;
  return channelTexts.some((text) => text.includes(title.slice(0, Math.min(30, title.length))));
}

async function main(): Promise<void> {
  const config = loadConfig();
  if (CLI.dryRun !== undefined) config.dryRun = CLI.dryRun;
  config.bots.telegram.enabled = true;

  const source = new ProductSource(config);
  const products = await source.getProducts(true);

  let channelTexts: string[] = [];
  try {
    channelTexts = await fetchChannelTexts();
    log('telegram', `تم قراءة ${channelTexts.length} منشور من صفحة القناة العامة`);
  } catch (error) {
    log('telegram', `تعذر قراءة القناة العامة: ${errorMessage(error)}`, 'warn');
  }

  const postedIds = readPostedIds();
  const pending = products.filter((product) => !alreadyPosted(product, channelTexts, postedIds));
  log('telegram', `${products.length} منتج، ${products.length - pending.length} منشور من قبل، ${pending.length} باقي`);

  let published = 0;
  let failed = 0;
  for (const [index, product] of pending.entries()) {
    const ad = buildAdContent(product, 'telegram', config);
    try {
      const result = await telegramPublisher.publish({ product, ad }, config);
      if (result.ok) {
        published++;
        postedIds.add(product.id);
        savePostedIds(postedIds);
        log('telegram', `✅ ${index + 1}/${pending.length} ${product.title} — ${result.externalId || result.details || ''}`);
      } else {
        failed++;
        log('telegram', `⏭️ ${index + 1}/${pending.length} ${product.title} — ${result.details || 'skipped'}`, 'warn');
      }
    } catch (error) {
      failed++;
      log('telegram', `❌ ${index + 1}/${pending.length} ${product.title} — ${errorMessage(error)}`, 'error');
    }
    if (index < pending.length - 1) await new Promise((resolve) => setTimeout(resolve, 4000));
  }

  log('telegram', `انتهى: ${published} منشور، ${failed} فاشل`);
}

main().catch((error) => {
  log('telegram', `فشل: ${errorMessage(error)}`, 'error');
  process.exitCode = 1;
});
