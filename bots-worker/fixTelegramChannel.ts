/**
 * Repairs the Telegram channel: removes duplicated / media-less posts and
 * republishes each product exactly once (using the direct media upload).
 *
 * Usage:
 *   npx tsx bots-worker/fixTelegramChannel.ts            # dedupe + repost missing media
 *   npx tsx bots-worker/fixTelegramChannel.ts --reset    # delete ALL posts then repost everything
 *   npx tsx bots-worker/fixTelegramChannel.ts --dry-run  # only print the plan
 */
import { loadConfig, CLI } from './config';
import { ProductSource } from './productSource';
import { buildAdContent } from './adBuilder';
import { telegramPublisher } from './platforms/telegram';
import { errorMessage, log } from './logger';
import { postJson } from './http';
import type { StoreProduct } from './types';

const CHANNEL_URL = 'https://t.me/s/komondi';

interface ChannelPost {
  messageId: number;
  media: 'video' | 'photo' | 'text';
  text: string;
}

function decodeHtml(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

async function fetchChannelPosts(): Promise<ChannelPost[]> {
  const response = await fetch(CHANNEL_URL, { headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (!response.ok) throw new Error(`HTTP ${response.status} من صفحة القناة`);
  const html = await response.text();
  const posts: ChannelPost[] = [];
  for (const block of html.split('tgme_widget_message_wrap').slice(1)) {
    const idMatch = block.match(/data-post="komondi\/(\d+)"/);
    if (!idMatch) continue;
    const textMatch = block.match(/tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    posts.push({
      messageId: Number(idMatch[1]),
      media: /tgme_widget_message_video/.test(block)
        ? 'video'
        : /tgme_widget_message_photo/.test(block)
          ? 'photo'
          : 'text',
      text: textMatch ? decodeHtml(textMatch[1]) : '',
    });
  }
  return posts;
}

function postTitle(text: string): string {
  return (text.split('\n').map((l) => l.trim()).find(Boolean) || '').replace(/^🔥\s*/, '').trim();
}

function matchesProduct(post: ChannelPost, product: StoreProduct): boolean {
  const title = String(product.title || '').trim();
  if (!title) return false;
  const needle = title.slice(0, Math.min(20, title.length));
  return postTitle(post.text).includes(needle);
}

async function deleteMessage(config: ReturnType<typeof loadConfig>, messageId: number): Promise<void> {
  await postJson(
    `https://api.telegram.org/bot${config.credentials.telegram.botToken}/deleteMessage`,
    { chat_id: config.credentials.telegram.chatId, message_id: messageId },
    {},
    config.requestTimeoutMs,
    `Telegram deleteMessage ${messageId}`
  );
}

async function main(): Promise<void> {
  const config = loadConfig();
  const reset = process.argv.includes('--reset');
  const dryRun = CLI.dryRun === true;

  const products = await new ProductSource(config).getProducts(true);
  const posts = await fetchChannelPosts();
  log('telegram', `القناة: ${posts.length} منشور، الكتالوج: ${products.length} منتج`);

  // Choose posts to delete: duplicates (same product more than once), media-less
  // posts for products that have media, or everything with --reset.
  const toDelete = new Set<number>();
  const keep = new Map<string, ChannelPost>();
  const rank = { video: 3, photo: 2, text: 1 } as const;

  for (const post of posts) {
    if (reset) {
      toDelete.add(post.messageId);
      continue;
    }
    const product = products.find((p) => matchesProduct(post, p));
    if (!product) continue;
    const current = keep.get(product.id);
    if (!current) {
      keep.set(product.id, post);
    } else if (rank[post.media] > rank[current.media]) {
      toDelete.add(current.messageId);
      keep.set(product.id, post);
    } else {
      toDelete.add(post.messageId);
    }
  }

  for (const post of posts) {
    if (toDelete.has(post.messageId)) continue;
    const product = products.find((p) => matchesProduct(post, p));
    if (!product) continue;
    // Text-only posts are always replaced: every product now has either real
    // media or a locally generated branded card.
    if (post.media === 'text') {
      toDelete.add(post.messageId);
      keep.delete(product.id);
    }
  }

  log('telegram', `سيتم حذف ${toDelete.size} منشور${dryRun ? ' (تجربة فقط)' : ''}`);
  if (!dryRun) {
    for (const id of Array.from(toDelete)) {
      try {
        await deleteMessage(config, id);
        log('telegram', `🗑️ حذف ${id}`);
      } catch (error) {
        log('telegram', `تعذر حذف ${id}: ${errorMessage(error)}`, 'warn');
      }
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
  }

  const pending = products.filter((product) => !keep.has(product.id));
  log('telegram', `إعادة نشر ${pending.length} منتج${dryRun ? ' (تجربة فقط)' : ''}`);
  config.dryRun = dryRun;
  for (const [index, product] of pending.entries()) {
    const ad = buildAdContent(product, 'telegram', config);
    try {
      const result = await telegramPublisher.publish({ product, ad }, config);
      log('telegram', `${result.ok ? '✅' : '⏭️'} ${index + 1}/${pending.length} ${product.title} — ${result.externalId || result.details || ''}`);
    } catch (error) {
      log('telegram', `❌ ${index + 1}/${pending.length} ${product.title} — ${errorMessage(error)}`, 'error');
    }
    if (index < pending.length - 1) await new Promise((resolve) => setTimeout(resolve, 4000));
  }
}

main().catch((error) => {
  log('telegram', `فشل: ${errorMessage(error)}`, 'error');
  process.exitCode = 1;
});
