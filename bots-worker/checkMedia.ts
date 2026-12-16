/**
 * Checks availability of every product media URL (video/image).
 * Usage: npx tsx bots-worker/checkMedia.ts
 */
import { loadConfig } from './config';
import { ProductSource } from './productSource';

async function check(url: string): Promise<string> {
  if (!url) return 'none';
  try {
    const res = await fetch(url, { method: 'GET', headers: { Range: 'bytes=0-1023' }, signal: AbortSignal.timeout(30000) });
    const len = res.headers.get('content-length') || '';
    const type = res.headers.get('content-type') || '';
    return `${res.status} ${type} ${len}`;
  } catch (error: any) {
    return `ERR ${error?.message || error}`;
  }
}

async function main(): Promise<void> {
  const config = loadConfig();
  const products = await new ProductSource(config).getProducts(true);
  for (const p of products) {
    const video = (p.videoUrls && p.videoUrls[0]) || p.videoUrl || '';
    const image = p.image || (p.images && p.images[0]) || '';
    console.log(`${p.id} | ${p.title.slice(0, 30)}`);
    console.log(`  video: ${video ? video.slice(0, 90) : '-'} -> ${await check(video)}`);
    console.log(`  image: ${image ? image.slice(0, 90) : '-'} -> ${await check(image)}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
