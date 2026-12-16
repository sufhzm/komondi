/**
 * Sends one product ad to Telegram (used to verify the direct media upload).
 * Usage: npx tsx bots-worker/sendOneTelegram.ts <productId>
 */
import { loadConfig } from './config';
import { ProductSource } from './productSource';
import { buildAdContent } from './adBuilder';
import { telegramPublisher } from './platforms/telegram';
import { errorMessage, log } from './logger';

async function main(): Promise<void> {
  const productId = process.argv[2] || '';
  const config = loadConfig();
  config.dryRun = false;
  const products = await new ProductSource(config).getProducts(true);
  const product = products.find((p) => p.id === productId) || products[0];
  if (!product) throw new Error('لا توجد منتجات');
  const ad = buildAdContent(product, 'telegram', config);
  log('telegram', `إرسال: ${product.title} (${product.id})`);
  try {
    const result = await telegramPublisher.publish({ product, ad }, config);
    log('telegram', `النتيجة: ${result.ok ? '✅' : '⏭️'} ${result.externalId || ''} ${result.details || ''}`);
  } catch (error) {
    log('telegram', `خطأ: ${errorMessage(error)}`, 'error');
  }
}

main().catch((error) => {
  log('telegram', `فشل: ${errorMessage(error)}`, 'error');
  process.exitCode = 1;
});
