/**
 * Exports the normalized catalogue (id, title, price, media) to a JSON file so
 * local tools (e.g. the Telegram card generator) can reuse it.
 * Usage: npx tsx bots-worker/exportProducts.ts [outFile]
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from './config';
import { ProductSource } from './productSource';

async function main(): Promise<void> {
  const config = loadConfig();
  const products = await new ProductSource(config).getProducts(true);
  const outFile = process.argv[2] || path.resolve(process.cwd(), 'bots-worker', 'products-export.json');
  const rows = products.map((p) => ({
    id: p.id,
    title: p.title,
    price: p.price,
    oldPrice: p.oldPrice || 0,
    currency: config.currency,
    videoUrl: (p.videoUrls && p.videoUrls[0]) || p.videoUrl || '',
    imageUrl: p.image || (p.images && p.images[0]) || '',
  }));
  fs.writeFileSync(outFile, JSON.stringify(rows, null, 2), 'utf-8');
  console.log(`exported ${rows.length} products to ${outFile}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
